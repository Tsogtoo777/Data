-- Reproducible base schema. Safe to re-run against an existing DATA Event Supabase project.
create table if not exists public.equipment_name_aliases (
  alias_key text primary key,
  alias_name text not null,
  equipment_id bigint not null references public.equipment(id) on delete cascade,
  source_note text,
  created_at timestamptz not null default now()
);

create table if not exists public.ets_daily_report_imports_v1 (
  id uuid primary key default gen_random_uuid(),
  source_filename text not null,
  source_sha256 text not null unique,
  date_from date,
  date_to date,
  source_sheet_count integer not null default 0,
  source_rows integer not null default 0,
  imported_rows integer not null default 0,
  import_status text not null default 'pending'
    check (import_status in ('pending','complete','partial','failed')),
  source_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ets_daily_report_source_rows_v1 (
  id bigint generated always as identity primary key,
  import_id uuid not null references public.ets_daily_report_imports_v1(id) on delete cascade,
  source_sheet text not null,
  source_row integer not null,
  production_date date,
  shift_name text,
  equipment_name text,
  operator_name text,
  related_equipment_name text,
  activity_type text,
  material_type text,
  block_code text,
  raw_data jsonb not null,
  quality_flags text[] not null default '{}'::text[],
  created_at timestamptz not null default now(),
  unique (import_id, source_sheet, source_row)
);

create table if not exists public.ets_daily_report_payload_parts_v1 (
  import_id uuid not null references public.ets_daily_report_imports_v1(id) on delete cascade,
  part_no integer not null,
  part_data text not null,
  created_at timestamptz not null default now(),
  primary key (import_id, part_no)
);

create index if not exists ets_daily_report_source_rows_date_idx
  on public.ets_daily_report_source_rows_v1 (production_date);
create index if not exists ets_daily_report_source_rows_sheet_date_idx
  on public.ets_daily_report_source_rows_v1 (source_sheet, production_date);

alter table public.equipment_name_aliases enable row level security;
alter table public.ets_daily_report_imports_v1 enable row level security;
alter table public.ets_daily_report_source_rows_v1 enable row level security;
alter table public.ets_daily_report_payload_parts_v1 enable row level security;

revoke all on table public.equipment_name_aliases from anon, authenticated;
revoke all on table public.ets_daily_report_imports_v1 from anon, authenticated;
revoke all on table public.ets_daily_report_source_rows_v1 from anon, authenticated;
revoke all on table public.ets_daily_report_payload_parts_v1 from anon, authenticated;

grant select on table public.equipment_name_aliases to authenticated;
grant select on table public.ets_daily_report_imports_v1 to authenticated;
grant select on table public.ets_daily_report_source_rows_v1 to authenticated;
grant all on table public.equipment_name_aliases to service_role;
grant all on table public.ets_daily_report_imports_v1 to service_role;
grant all on table public.ets_daily_report_source_rows_v1 to service_role;
grant all on table public.ets_daily_report_payload_parts_v1 to service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='equipment_name_aliases' and policyname='equipment_name_aliases_import_read') then
    create policy equipment_name_aliases_import_read on public.equipment_name_aliases
      for select to authenticated
      using (auth.uid() is not null and coalesce(auth.jwt()->'app_metadata'->>'role','') = any(array['event_editor','master','dispatcher','management','admin']));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='ets_daily_report_imports_v1' and policyname='daily_report_imports_read_authorized') then
    create policy daily_report_imports_read_authorized on public.ets_daily_report_imports_v1
      for select to authenticated
      using (auth.uid() is not null and coalesce(auth.jwt()->'app_metadata'->>'role','') = any(array['event_editor','master','dispatcher','management','admin','viewer']));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='ets_daily_report_source_rows_v1' and policyname='daily_report_source_rows_read_authorized') then
    create policy daily_report_source_rows_read_authorized on public.ets_daily_report_source_rows_v1
      for select to authenticated
      using (auth.uid() is not null and coalesce(auth.jwt()->'app_metadata'->>'role','') = any(array['event_editor','master','dispatcher','management','admin','viewer']));
  end if;
end $$;

-- Confirmed workbook aliases: never add a second equipment record for these names.
insert into public.equipment_name_aliases(alias_key,alias_name,equipment_id,source_note)
select 'komatsu 830e-4','Komatsu 830E-4',id,'Workbook alias for fleet 830-320'
from public.equipment where display_name='830-320'
on conflict(alias_key) do update set alias_name=excluded.alias_name,equipment_id=excluded.equipment_id,source_note=excluded.source_note;

insert into public.equipment_name_aliases(alias_key,alias_name,equipment_id,source_note)
select 'sany-1','Sany-1',id,'Workbook alias for Sany-01'
from public.equipment where display_name='Sany-01'
on conflict(alias_key) do update set alias_name=excluded.alias_name,equipment_id=excluded.equipment_id,source_note=excluded.source_note;

insert into public.equipment_name_aliases(alias_key,alias_name,equipment_id,source_note)
select 'sany-2','Sany-2',id,'Workbook alias for Sany-02'
from public.equipment where display_name='Sany-02'
on conflict(alias_key) do update set alias_name=excluded.alias_name,equipment_id=excluded.equipment_id,source_note=excluded.source_note;

insert into public.equipment_name_aliases(alias_key,alias_name,equipment_id,source_note)
select 'sandvik 41ie-03 165мм','Sandvik 41IE-03 165мм',id,'Daily_Report_2026 workbook alias for fleet DR410-03'
from public.equipment where display_name='DR410-03'
on conflict(alias_key) do update set alias_name=excluded.alias_name,equipment_id=excluded.equipment_id,source_note=excluded.source_note;

insert into public.equipment_name_aliases(alias_key,alias_name,equipment_id,source_note)
select 'sandvik 41e-03 165мм','Sandvik 41E-03 165мм',id,'Daily_Report_2026 spelling variant for fleet DR410-03'
from public.equipment where display_name='DR410-03'
on conflict(alias_key) do update set alias_name=excluded.alias_name,equipment_id=excluded.equipment_id,source_note=excluded.source_note;


alter table public.ets_daily_report_imports_v1
  add column if not exists created_by uuid references auth.users(id);

alter table public.ets_daily_report_source_rows_v1
  add column if not exists related_equipment_name text,
  add column if not exists equipment_id bigint references public.equipment(id),
  add column if not exists related_equipment_id bigint references public.equipment(id);

create index if not exists ets_daily_report_rows_equipment_date_idx
  on public.ets_daily_report_source_rows_v1 (equipment_id, production_date);

grant select on public.equipment_name_aliases to authenticated;
drop policy if exists equipment_name_aliases_import_read on public.equipment_name_aliases;
create policy equipment_name_aliases_import_read
  on public.equipment_name_aliases
  for select to authenticated
  using (
    auth.uid() is not null
    and coalesce(auth.jwt()->'app_metadata'->>'role','')
      = any (array['event_editor','master','dispatcher','management','admin'])
  );

create or replace function public.ets_begin_daily_report_import_v1(
  p_source_filename text,
  p_source_sha256 text,
  p_source_sheet_count integer,
  p_source_rows integer,
  p_date_from date,
  p_date_to date,
  p_source_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_role text := coalesce(auth.jwt()->'app_metadata'->>'role','');
  v_import public.ets_daily_report_imports_v1%rowtype;
  v_id uuid;
begin
  if v_user is null or v_role <> all(array['event_editor','master','dispatcher','management','admin']) then
    raise exception 'Импортлох эрх хүрэлцэхгүй.' using errcode='42501';
  end if;
  if nullif(btrim(p_source_filename),'') is null
     or p_source_sha256 !~ '^[0-9a-f]{64}$'
     or p_source_sheet_count <> 4
     or p_source_rows < 1 or p_source_rows > 50000
     or (p_date_from is not null and p_date_to is not null and p_date_from > p_date_to) then
    raise exception 'Импортын metadata буруу.' using errcode='22023';
  end if;

  select * into v_import
    from public.ets_daily_report_imports_v1
   where source_sha256 = p_source_sha256
   for update;

  if found then
    if v_import.import_status = 'complete' then
      return jsonb_build_object(
        'id',v_import.id,'status','complete','imported_rows',v_import.imported_rows,'duplicate',true
      );
    end if;
    if v_import.import_status = 'failed' then
      delete from public.ets_daily_report_source_rows_v1 where import_id=v_import.id;
      delete from public.ets_daily_report_payload_parts_v1 where import_id=v_import.id;
      update public.ets_daily_report_imports_v1
         set source_filename=p_source_filename,
             date_from=p_date_from,
             date_to=p_date_to,
             source_sheet_count=p_source_sheet_count,
             source_rows=p_source_rows,
             imported_rows=0,
             import_status='pending',
             created_by=v_user,
             source_metadata=coalesce(p_source_metadata,'{}'::jsonb)
       where id=v_import.id;
      return jsonb_build_object('id',v_import.id,'status','pending','imported_rows',0,'duplicate',false);
    end if;
    if v_import.source_rows <> p_source_rows or v_import.source_sheet_count <> p_source_sheet_count then
      raise exception 'Ижил hash-тай файл өмнөх импортын өөр хэмжээтэй байна.' using errcode='22023';
    end if;
    update public.ets_daily_report_imports_v1
       set import_status='pending', created_by=v_user
     where id=v_import.id;
    return jsonb_build_object(
      'id',v_import.id,'status','pending','imported_rows',v_import.imported_rows,'duplicate',true
    );
  end if;

  insert into public.ets_daily_report_imports_v1 (
    source_filename,source_sha256,date_from,date_to,source_sheet_count,
    source_rows,imported_rows,import_status,created_by,source_metadata
  ) values (
    p_source_filename,p_source_sha256,p_date_from,p_date_to,p_source_sheet_count,
    p_source_rows,0,'pending',v_user,coalesce(p_source_metadata,'{}'::jsonb)
  )
  on conflict (source_sha256) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.ets_daily_report_imports_v1 where source_sha256=p_source_sha256;
  end if;
  return jsonb_build_object('id',v_id,'status','pending','imported_rows',0,'duplicate',false);
end;
$$;

create or replace function public.ets_append_daily_report_rows_v1(
  p_import_id uuid,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_role text := coalesce(auth.jwt()->'app_metadata'->>'role','');
  v_status text;
  v_expected integer;
  v_input integer;
  v_inserted integer := 0;
  v_total integer := 0;
begin
  if v_user is null or v_role <> all(array['event_editor','master','dispatcher','management','admin']) then
    raise exception 'Импортлох эрх хүрэлцэхгүй.' using errcode='42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Багц массив байх ёстой.' using errcode='22023';
  end if;
  v_input := jsonb_array_length(p_rows);
  if v_input < 1 or v_input > 200 then
    raise exception 'Нэг багц 1–200 мөртэй байх ёстой.' using errcode='22023';
  end if;

  select import_status,source_rows into v_status,v_expected
    from public.ets_daily_report_imports_v1
   where id=p_import_id
   for update;
  if not found then raise exception 'Импортын бүртгэл олдсонгүй.'; end if;
  if v_status <> 'pending' then raise exception 'Импорт pending төлөвт биш байна.'; end if;

  if exists (
    select 1 from jsonb_to_recordset(p_rows) as x(
      source_sheet text, source_row integer, equipment_id bigint,
      related_equipment_id bigint, production_date date
    )
    where source_sheet not in ('Бүтээл бүртгэл','Өрөм бүтээл бүртгэл','Өрөм цагийн','Экс Цагийн бүтээл')
       or source_row is null or source_row < 1 or equipment_id is null
  ) then
    raise exception 'Мөрийн эх үүсвэр, мөрийн дугаар эсвэл үндсэн техник буруу байна.' using errcode='22023';
  end if;

  insert into public.ets_daily_report_source_rows_v1 (
    import_id,source_sheet,source_row,production_date,shift_name,
    equipment_name,equipment_id,operator_name,related_equipment_name,related_equipment_id,
    activity_type,material_type,block_code,raw_data,quality_flags
  )
  select
    p_import_id,x.source_sheet,x.source_row,x.production_date,x.shift_name,
    x.equipment_name,x.equipment_id,x.operator_name,x.related_equipment_name,x.related_equipment_id,
    x.activity_type,x.material_type,x.block_code,coalesce(x.raw_data,'{}'::jsonb),coalesce(x.quality_flags,'{}'::text[])
  from jsonb_to_recordset(p_rows) as x(
    source_sheet text,
    source_row integer,
    production_date date,
    shift_name text,
    equipment_name text,
    equipment_id bigint,
    operator_name text,
    related_equipment_name text,
    related_equipment_id bigint,
    activity_type text,
    material_type text,
    block_code text,
    raw_data jsonb,
    quality_flags text[]
  )
  on conflict (import_id,source_sheet,source_row) do nothing;

  get diagnostics v_inserted = row_count;
  select count(*) into v_total
    from public.ets_daily_report_source_rows_v1
   where import_id=p_import_id;
  if v_total > v_expected then
    raise exception 'Импортын мөрийн тоо хүлээгдсэн хэмжээнээс хэтэрлээ.' using errcode='22023';
  end if;
  update public.ets_daily_report_imports_v1
     set imported_rows=v_total
   where id=p_import_id;
  return jsonb_build_object('inserted_rows',v_inserted,'imported_rows',v_total,'expected_rows',v_expected);
end;
$$;

create or replace function public.ets_finalize_daily_report_import_v1(
  p_import_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_role text := coalesce(auth.jwt()->'app_metadata'->>'role','');
  v_expected integer;
  v_total integer;
  v_status text;
begin
  if v_user is null or v_role <> all(array['event_editor','master','dispatcher','management','admin']) then
    raise exception 'Импортлох эрх хүрэлцэхгүй.' using errcode='42501';
  end if;
  select source_rows into v_expected
    from public.ets_daily_report_imports_v1
   where id=p_import_id
   for update;
  if not found then raise exception 'Импортын бүртгэл олдсонгүй.'; end if;
  select count(*) into v_total
    from public.ets_daily_report_source_rows_v1
   where import_id=p_import_id;

  if v_total = v_expected then
    v_status := 'complete';
  else
    v_status := 'partial';
  end if;
  update public.ets_daily_report_imports_v1
     set imported_rows=v_total, import_status=v_status
   where id=p_import_id;
  return jsonb_build_object('status',v_status,'imported_rows',v_total,'expected_rows',v_expected);
end;
$$;

revoke all on function public.ets_begin_daily_report_import_v1(text,text,integer,integer,date,date,jsonb) from public,anon;
revoke all on function public.ets_append_daily_report_rows_v1(uuid,jsonb) from public,anon;
revoke all on function public.ets_finalize_daily_report_import_v1(uuid) from public,anon;
grant execute on function public.ets_begin_daily_report_import_v1(text,text,integer,integer,date,date,jsonb) to authenticated;
grant execute on function public.ets_append_daily_report_rows_v1(uuid,jsonb) to authenticated;
grant execute on function public.ets_finalize_daily_report_import_v1(uuid) to authenticated;

update public.ets_daily_report_imports_v1
set source_rows=6976,
    imported_rows=0,
    source_sheet_count=4,
    import_status='failed',
    source_metadata=jsonb_build_object(
      'sheets',jsonb_build_object(
        'Бүтээл бүртгэл',jsonb_build_object('rows',2766,'header_row',5,'production_fields_only',true),
        'Өрөм бүтээл бүртгэл',jsonb_build_object('rows',815,'header_row',4,'production_fields_only',true,'excluded_columns',jsonb_build_array('F','G','H','O','P','Q')),
        'Өрөм цагийн',jsonb_build_object('rows',323,'header_row',2,'production_fields_only',true,'skipped_incomplete_rows',2),
        'Экс Цагийн бүтээл',jsonb_build_object('rows',3072,'header_row',4,'production_fields_only',true,'excluded_helper_columns',jsonb_build_array('AB','AC'))
      ),
      'total_records',6976,
      'import_mode','production_only_source_archive_v1',
      'note','Screenshot-confirmed preview count: 2,766 + 815 + 323 + 3,072 = 6,976. Two drill-hour rows have metres/holes but no date, shift or production type, so they are skipped and surfaced as incomplete. No SMU/motor-hour or fuel data is imported.'
    )
where source_sha256='fecfbe6316766d72415f65d7a3697ae9f781a442a440b4d611520f0b81d2a7cf'
  and imported_rows=0;


-- Enforce the production-only boundary again inside Postgres; do not trust browser filtering alone.
create or replace function public.ets_daily_report_has_forbidden_key_v1(p_value jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog, public
as $$
declare
  v_key text;
  v_child jsonb;
  v_normalized text;
begin
  if jsonb_typeof(p_value) = 'object' then
    for v_key,v_child in select key,value from jsonb_each(p_value)
    loop
      v_normalized := lower(regexp_replace(v_key,'[^[:alnum:]]','','g'));
      if v_normalized ~ '(smu|motor|hourmeter|fuel|түлш|мотоцаг)' then return true; end if;
      if public.ets_daily_report_has_forbidden_key_v1(v_child) then return true; end if;
    end loop;
  elsif jsonb_typeof(p_value) = 'array' then
    for v_child in select value from jsonb_array_elements(p_value)
    loop
      if public.ets_daily_report_has_forbidden_key_v1(v_child) then return true; end if;
    end loop;
  end if;
  return false;
end;
$$;

create or replace function public.ets_append_daily_report_rows_v1(p_import_id uuid,p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_role text := coalesce(auth.jwt()->'app_metadata'->>'role','');
  v_status text;
  v_expected integer;
  v_input integer;
  v_inserted integer := 0;
  v_total integer := 0;
begin
  if v_user is null or v_role <> all(array['event_editor','master','dispatcher','management','admin']) then
    raise exception 'Импортлох эрх хүрэлцэхгүй.' using errcode='42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Багц массив байх ёстой.' using errcode='22023'; end if;
  v_input := jsonb_array_length(p_rows);
  if v_input < 1 or v_input > 200 then raise exception 'Нэг багц 1–200 мөртэй байх ёстой.' using errcode='22023'; end if;

  select import_status,source_rows into v_status,v_expected
    from public.ets_daily_report_imports_v1 where id=p_import_id for update;
  if not found then raise exception 'Импортын бүртгэл олдсонгүй.'; end if;
  if v_status <> 'pending' then raise exception 'Импорт pending төлөвт биш байна.'; end if;

  if exists (
    select 1 from jsonb_to_recordset(p_rows) as x(
      source_sheet text,source_row integer,equipment_id bigint,raw_data jsonb
    )
    where source_sheet not in ('Бүтээл бүртгэл','Өрөм бүтээл бүртгэл','Өрөм цагийн','Экс Цагийн бүтээл')
       or source_row is null or source_row < 1 or equipment_id is null
       or jsonb_typeof(coalesce(raw_data,'{}'::jsonb)) <> 'object'
       or public.ets_daily_report_has_forbidden_key_v1(coalesce(raw_data,'{}'::jsonb))
       or case source_sheet
          when 'Бүтээл бүртгэл' then (coalesce(raw_data,'{}'::jsonb)-array['shift_master','related_operator_name','materials','totals']::text[]) <> '{}'::jsonb
          when 'Өрөм бүтээл бүртгэл' then (coalesce(raw_data,'{}'::jsonb)-array['drilled_holes','drilled_meters','drilled_block','restored_holes','restored_meters','restored_block']::text[]) <> '{}'::jsonb
          when 'Өрөм цагийн' then (coalesce(raw_data,'{}'::jsonb)-array['shift_master','location','hourly','total_holes','total_meters']::text[]) <> '{}'::jsonb
          when 'Экс Цагийн бүтээл' then (coalesce(raw_data,'{}'::jsonb)-array['shift_master','related_operator_name','route_material','hourly_trips','total_trips','total_bcm','category','soil_trips','soil_bcm','ore_trips','ore_tonnes']::text[]) <> '{}'::jsonb
          else true
       end
  ) then raise exception 'Мөрийн бүтэц буруу эсвэл бүтээлийн бус (мот цаг/түлш) талбар байна.' using errcode='22023'; end if;

  if exists (
    select 1 from jsonb_to_recordset(p_rows) as x(source_sheet text,raw_data jsonb)
    where
      (x.source_sheet='Бүтээл бүртгэл' and (
        exists(select 1 from jsonb_array_elements(coalesce(x.raw_data->'materials','[]'::jsonb)) m(value)
          where (m.value-array['name','trips','quantity','unit']::text[]) <> '{}'::jsonb)
        or (coalesce(x.raw_data->'totals','{}'::jsonb)-array['ore_trips','ore_tonnes','soil_trips','soil_bcm','mining_volume_bcm']::text[]) <> '{}'::jsonb
      ))
      or (x.source_sheet='Өрөм цагийн' and exists(
        select 1 from jsonb_array_elements(coalesce(x.raw_data->'hourly','[]'::jsonb)) h(value)
        where (h.value-array['slot','holes','meters']::text[]) <> '{}'::jsonb
      ))
      or (x.source_sheet='Экс Цагийн бүтээл' and exists(
        select 1 from jsonb_array_elements(coalesce(x.raw_data->'hourly_trips','[]'::jsonb)) h(value)
        where (h.value-array['slot','trips']::text[]) <> '{}'::jsonb
      ))
  ) then raise exception 'Цагийн эсвэл материалын бүтээлийн задаргаа буруу байна.' using errcode='22023'; end if;

  insert into public.ets_daily_report_source_rows_v1(
    import_id,source_sheet,source_row,production_date,shift_name,equipment_name,equipment_id,
    operator_name,related_equipment_name,related_equipment_id,activity_type,material_type,block_code,raw_data,quality_flags
  )
  select p_import_id,x.source_sheet,x.source_row,x.production_date,x.shift_name,x.equipment_name,x.equipment_id,
    x.operator_name,x.related_equipment_name,x.related_equipment_id,x.activity_type,x.material_type,x.block_code,
    coalesce(x.raw_data,'{}'::jsonb),coalesce(x.quality_flags,'{}'::text[])
  from jsonb_to_recordset(p_rows) as x(
    source_sheet text,source_row integer,production_date date,shift_name text,equipment_name text,equipment_id bigint,
    operator_name text,related_equipment_name text,related_equipment_id bigint,activity_type text,material_type text,
    block_code text,raw_data jsonb,quality_flags text[]
  )
  on conflict(import_id,source_sheet,source_row) do nothing;

  get diagnostics v_inserted = row_count;
  select count(*) into v_total from public.ets_daily_report_source_rows_v1 where import_id=p_import_id;
  if v_total > v_expected then raise exception 'Импортын мөрийн тоо хүлээгдсэн хэмжээнээс хэтэрлээ.' using errcode='22023'; end if;
  update public.ets_daily_report_imports_v1 set imported_rows=v_total where id=p_import_id;
  return jsonb_build_object('inserted_rows',v_inserted,'imported_rows',v_total,'expected_rows',v_expected);
end;
$$;

revoke all on function public.ets_daily_report_has_forbidden_key_v1(jsonb) from public,anon,authenticated;
grant execute on function public.ets_daily_report_has_forbidden_key_v1(jsonb) to service_role;
