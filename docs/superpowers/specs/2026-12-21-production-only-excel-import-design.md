# Production-only Excel import design

**Date:** 2026-12-21  
**Project:** DATA Event

## Intent
Add a controlled Excel import workflow to DATA Event for the production data in exactly four sheets of `Daily_Report_2026`. The goal is to keep the production facts in Supabase for later operational reporting without importing motor-hour, fuel, or maintenance measurements.

## Goals
- Import only production facts from `Бүтээл бүртгэл`, `Өрөм бүтээл бүртгэл`, `Өрөм цагийн`, and `Экс Цагийн бүтээл`.
- Preserve date, shift, equipment, operators, material, block/location, hourly production, and the relevant totals.
- Resolve equipment names through the equipment registry and explicit aliases (including `Komatsu 830E-4 → 830-320`, `Sany-1 → Sany-01`, `Sany-2 → Sany-02`).
- Preview, validate, and confirm before writing. Upload in bounded batches with retry-safe row keys.
- Store import history, original sheet name and Excel row number, and quality flags.
- Keep existing operational tables and existing report flows unchanged.

## Non-goals
- Do not import SMU/motor-hour start/end/working-hour values, fuel quantities or fuel-per-SMU, maintenance/repair statuses, or non-production sheets.
- Do not write into `production_logs` or overwrite legacy actual-shift data. This importer writes only to the dedicated production-source archive.
- Do not automatically create equipment records when a name is unmatched.
- Do not aggregate different measures (trips, BCM, tonnes, drilled metres, restored metres) into one total.

## Production fields by sheet
1. **Бүтээл бүртгэл:** date, shift, shift master, loading equipment/operator, truck/equipment/operator, material-wise trips and quantities, total ore trips/tonnes, soil trips/BCM, and total mining volume.
2. **Өрөм бүтээл бүртгэл:** date, shift, drill/operator, drilled holes/metres and block, restored holes/metres and restoration block. Exclude SMU columns F:H, fuel columns O:P, and external report link Q.
3. **Өрөм цагийн:** date, shift, shift master, drill, driller, location, activity type, 12 hourly hole/metre pairs, and total holes/metres. Hourly production is retained; it is not an hourmeter reading.
4. **Экс Цагийн бүтээл:** date, shift, shift master, loading equipment/operator, dump truck/operator, route/material, hourly trips, total trips, BCM, soil/ore breakdown. Unlabelled helper columns are excluded.

## Approaches considered
- **Write all imported records into `production_logs`:** rejected because the four sheets have different grains and units; it would mix daily summaries and hourly details with existing live entries and could double-count output.
- **Keep the original XLSX only in Storage:** rejected because reports cannot query production facts without another parsing pipeline.
- **Dedicated source archive with a preview/validation UI and authenticated batch RPC:** selected. It preserves source provenance, keeps units and sheet grains separate, is retry-safe, and avoids changing live production workflows.

## Design
- Add a nav item and page in the existing single-file DATA Event UI. Keep its current plain JavaScript, Supabase client, SheetJS, styling, and auth conventions.
- Parse the workbook in the browser with SheetJS. Use fixed, reviewed sheet/header maps and extract only the production fields listed above.
- Build a preview showing record counts by sheet, date coverage, unmatched equipment, and data-quality warnings. Block commit when equipment cannot be mapped; do not invent a mapping.
- Upload rows in batches of at most 200 through authenticated Postgres RPCs. RPCs verify an authenticated manager/editor role; client-side code never uses service-role credentials.
- Use file SHA-256 as import identity and unique `(import_id, source_sheet, source_row)` keys for idempotency. Repeated upload of a completed file is detected rather than duplicated.
- Preserve production rows including meaningful zero-output rows when the sheet's required identifying fields are present. The two known hourly-drill rows without date, shift, and production type contain derived totals only; exclude them from import and report them as incomplete in the preview.
- Keep `raw_data` limited to production values. Resolve primary and related equipment IDs separately (truck/drill and loading equipment) and retain original names.
- Report success only after Supabase confirms the final imported row count equals the preview count. If interrupted, leave a resumable partial import; never show false success.

## Constraints and implementation calls
- Sheet names and header rows: `Бүтээл бүртгэл` row 5; `Өрөм бүтээл бүртгэл` row 4; `Өрөм цагийн` row 2; `Экс Цагийн бүтээл` row 4.
- Screenshot-verified preview rows in the current workbook: 2,766; 815; 323; and 3,072 respectively (6,976 total). Two additional drill-hour rows with totals but no date, shift, or activity type are excluded and shown as incomplete. Preview counts are authoritative for the exact file being uploaded.
- Equipment alias matching is canonicalized, but unresolved names are shown and prevent importing until corrected in the registry/alias data.
- Only `event_editor`, `master`, `dispatcher`, `management`, and `admin` may import. `viewer`/ETTS remains read-only.
- No destructive changes to current production/event tables.

## Acceptance checks
- All four sheets parse and produce expected normalized production records; incomplete drill rows are visibly counted as skipped.
- Motor-hour and fuel columns never appear in stored `raw_data`.
- Hourly drill meter production remains distinct from SMU.
- Known aliases resolve to intended canonical equipment IDs, including `Sandvik 41IE-03 165мм → DR410-03 (ID 23)`.
- Unknown equipment names block commit and are listed.
- Same file and same source row can be retried without duplication.
- A failed batch is not reported as successful; finalized count must equal preview count.
- Existing page navigation, production entry, operator registry, and reports remain unchanged.
