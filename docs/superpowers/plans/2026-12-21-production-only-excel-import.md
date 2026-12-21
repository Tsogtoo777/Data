# Production-only Excel import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a safe, production-only Excel import page to DATA Event and persist four selected production sheets in a dedicated Supabase archive.

**Architecture:** Parse the workbook in the browser with the existing SheetJS dependency, normalize only the approved production columns, preview equipment resolution and row counts, then write through authenticated, idempotent Supabase RPC batches. Keep the existing live production tables untouched.

**Tech Stack:** Existing single-file HTML/vanilla JavaScript app, SheetJS 0.20.3, Supabase PostgREST RPC, PostgreSQL, Node.js built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-21-production-only-excel-import-design.md`

## Global Constraints
- Import exactly the four approved production sheets.
- Do not import SMU/motor-hour readings, fuel columns, repair/status data, or other workbook sheets.
- Do not write to `production_logs` or legacy daily actual tables.
- Keep рейс, BCM, тонн, тууш метр, цооног, and сэргээсэн метр in separate source fields.
- Only manager/editor roles may commit an import; client uses the authenticated user token only.
- Use idempotency keys `(import_id, source_sheet, source_row)`; batches have at most 200 rows.
- Resolve equipment IDs only through registry values and approved aliases; do not auto-create equipment.
- Confirm successful completion only after committed row count equals preview count.

## Review Focus
- Excel date serials and 1904 date-system workbooks — verify date normalization.
- Blank/formula-zero rows and the two undated drill-hour rows with missing date/shift/type — exclude incomplete rows and show the skipped count; retain complete production rows.
- Equipment aliases with punctuation/case variation — resolve canonical IDs without merging distinct trucks.
- Retries after partial upload — do not duplicate source rows or mark incomplete uploads complete.
- Read-only/viewer sessions and malformed workbook contents — block writes and show actionable errors.

---

### Task 1: Production-only normalization core

**Files:**
- Create: `daily-production-import.js`
- Create: `tests/daily-production-import.test.js`

**Interfaces:**
- Export `DailyProductionImportCore.parseWorkbook(workbook, equipment, aliases)` returning `{ records, sheets, warnings, unmatchedEquipment, dateRange }`.
- Each record contains `source_sheet`, `source_row`, `production_date`, `shift_name`, `equipment_name`, `operator_name`, optional `related_equipment_name`, `activity_type`, `material_type`, `block_code`, `equipment_id`, optional `related_equipment_id`, `raw_data`, and `quality_flags`.
- Export in browser as `window.DailyProductionImportCore`; export via CommonJS when loaded in Node tests.

- [ ] **Step 1: Write failing tests** for four sheet mappings, excluded SMU/fuel columns, hourly drill values, date serials (1900/1904), missing-date flags, incomplete-row skip counts, zero-output identifying rows, and all confirmed equipment aliases including DR410-03.
- [ ] **Step 2: Run** `node --test tests/daily-production-import.test.js`; confirm tests fail because the module is absent.
- [ ] **Step 3: Implement** pure normalization functions in `daily-production-import.js`.
- [ ] **Step 4: Run** `node --test tests/daily-production-import.test.js`; confirm all tests pass.

### Task 2: Supabase authenticated, retry-safe import RPC

**Files:**
- Create: `sql/production_only_excel_import_v1.sql`

**Interfaces:**
- `ets_begin_daily_report_import_v1`: create or resume an import by file SHA-256 and return import ID/status.
- `ets_append_daily_report_rows_v1`: accept at most 200 normalized rows, validate the authorized role and pending import, and insert with conflict-ignore on `(import_id, source_sheet, source_row)`.
- `ets_finalize_daily_report_import_v1`: compare actual rows with expected count and mark complete only on exact match.
- Add `equipment_id` and `related_equipment_id` foreign keys to source rows. Grant alias SELECT to authorized roles through RLS only.

- [ ] **Step 1: Add migration** with explicit function signatures, `SECURITY DEFINER`, fixed `search_path`, role checks, strict batch bounds, and limited table privileges.
- [ ] **Step 2: Validate SQL** for repeatable installation and correct function signatures.
- [ ] **Step 3: Apply migration** to the linked Supabase project.
- [ ] **Step 4: Verify** table/column/function definitions, RLS policy, and viewer denial without touching production data.

### Task 3: Import page and upload workflow

**Files:**
- Modify: `index.html`
- Modify: `daily-production-import.js`

**Interfaces:**
- Add nav page `dailyProductionImport`, section `#dailyProductionImport`, role guard, and one script include.
- Read equipment aliases and registry records through authenticated DATA APIs.
- Page exposes file selection, preview, equipment resolution, warnings, progress, commit, and final result.

- [ ] **Step 1: Add page-navigation test assertions** for nav/page IDs and role gating.
- [ ] **Step 2: Implement** preview-first UI with 40 MB input limit, SHA-256 file identity, max-200-row RPC batches, progress, retry, and finalized-count check.
- [ ] **Step 3: Ensure** the new page cannot render/commit for viewer role; keep other page flows intact.
- [ ] **Step 4: Run** unit tests and static checks.

### Task 4: Regression verification and handoff

**Files:**
- Verify: `index.html`, `daily-production-import.js`, `sql/production_only_excel_import_v1.sql`, `tests/daily-production-import.test.js`

- [ ] **Step 1: Run** `node --test tests/daily-production-import.test.js`.
- [ ] **Step 2: Run** structural checks for production-only stored fields and the UI integration points.
- [ ] **Step 3: Review** the complete diff for navigation changes, auth/RLS, SQL idempotency, and no writes to `production_logs`.
- [ ] **Step 4: Open a PR** to `main`; do not merge without explicit user approval.
