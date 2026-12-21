-- DATA: allow one drilling hour to be attributed to multiple block intervals.
-- Legacy rows remain unchanged; segment timestamps are optional and only recorded
-- when a production row is explicitly split or edited with a known sub-hour interval.
alter table public.production_logs
  add column if not exists segment_start_at timestamptz,
  add column if not exists segment_end_at timestamptz;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'production_logs_segment_interval_check'
      and conrelid = 'public.production_logs'::regclass
  ) then
    alter table public.production_logs
      add constraint production_logs_segment_interval_check
      check (
        (segment_start_at is null and segment_end_at is null)
        or
        (segment_start_at is not null and segment_end_at is not null
          and segment_end_at > segment_start_at)
      );
  end if;
end
$migration$;

create index if not exists production_logs_equipment_segment_idx
  on public.production_logs (equipment_id, segment_start_at, segment_end_at)
  where segment_start_at is not null;

comment on column public.production_logs.segment_start_at is
  'Optional precise start of this production row within hour_slot; NULL means legacy or unsplit hourly data.';
comment on column public.production_logs.segment_end_at is
  'Optional precise end of this production row within hour_slot; NULL means legacy or unsplit hourly data.';
