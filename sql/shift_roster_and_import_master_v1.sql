-- Assign shift leads independently from equipment/operator registry.
-- Also promote the existing shift_master values retained in imported raw_data.

alter table public.ets_daily_report_source_rows_v1
  add column if not exists shift_master text;

create index if not exists ets_daily_report_source_rows_master_date_idx
  on public.ets_daily_report_source_rows_v1 (shift_master, production_date)
  where shift_master is not null;

update public.ets_daily_report_source_rows_v1
   set shift_master = nullif(btrim(raw_data->>'shift_master'),'')
 where shift_master is null
   and jsonb_typeof(raw_data) = 'object'
   and nullif(btrim(raw_data->>'shift_master'),'') is not null;

create table if not exists public.ets_shift_assignments_v1 (
  id uuid primary key default gen_random_uuid(),
  shift_date date not null,
  shift_name text not null check (shift_name in ('өдөр','шөнө')),
  role_key text not null check (role_key ~ '^[a-z0-9_]{2,40}$'),
  role_label text not null check (char_length(btrim(role_label)) between 2 and 100),
  person_name text not null check (char_length(btrim(person_name)) between 2 and 160),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id),
  updated_by uuid not null default auth.uid() references auth.users(id),
  unique (shift_date, shift_name, role_key)
);

create index if not exists ets_shift_assignments_date_shift_idx
  on public.ets_shift_assignments_v1 (shift_date desc, shift_name, role_key);
create index if not exists ets_shift_assignments_person_idx
  on public.ets_shift_assignments_v1 (person_name);

alter table public.ets_shift_assignments_v1 enable row level security;
revoke all on table public.ets_shift_assignments_v1 from anon, authenticated;
grant select, insert, update, delete on table public.ets_shift_assignments_v1 to authenticated;

drop policy if exists ets_shift_assignments_read_authorized on public.ets_shift_assignments_v1;
create policy ets_shift_assignments_read_authorized
  on public.ets_shift_assignments_v1
  for select to authenticated
  using (
    auth.uid() is not null
    and coalesce(auth.jwt()->'app_metadata'->>'role','')
      = any(array['viewer','event_editor','master','dispatcher','management','admin'])
  );

drop policy if exists ets_shift_assignments_insert_authorized on public.ets_shift_assignments_v1;
create policy ets_shift_assignments_insert_authorized
  on public.ets_shift_assignments_v1
  for insert to authenticated
  with check (
    auth.uid() is not null
    and coalesce(auth.jwt()->'app_metadata'->>'role','')
      = any(array['event_editor','master','dispatcher','management','admin'])
    and created_by = auth.uid()
    and updated_by = auth.uid()
  );

drop policy if exists ets_shift_assignments_update_authorized on public.ets_shift_assignments_v1;
create policy ets_shift_assignments_update_authorized
  on public.ets_shift_assignments_v1
  for update to authenticated
  using (
    auth.uid() is not null
    and coalesce(auth.jwt()->'app_metadata'->>'role','')
      = any(array['event_editor','master','dispatcher','management','admin'])
  )
  with check (
    auth.uid() is not null
    and coalesce(auth.jwt()->'app_metadata'->>'role','')
      = any(array['event_editor','master','dispatcher','management','admin'])
    and updated_by = auth.uid()
  );

drop policy if exists ets_shift_assignments_delete_authorized on public.ets_shift_assignments_v1;
create policy ets_shift_assignments_delete_authorized
  on public.ets_shift_assignments_v1
  for delete to authenticated
  using (
    auth.uid() is not null
    and coalesce(auth.jwt()->'app_metadata'->>'role','')
      = any(array['event_editor','master','dispatcher','management','admin'])
  );

-- Preserve the strict production-only allow-list while storing shift_master as
-- a first-class archive column as well as keeping raw_data unchanged.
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
      source_sheet text,source_row integer,equipment_id bigint,raw_data jsonb,shift_master text
    )
    where source_sheet not in ('Бүтээл бүртгэл','Өрөм бүтээл бүртгэл','Өрөм цагийн','Экс Цагийн бүтээл')
       or source_row is null or source_row < 1 or equipment_id is null
       or char_length(coalesce(shift_master,'')) > 160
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
    import_id,source_sheet,source_row,production_date,shift_name,shift_master,equipment_name,equipment_id,
    operator_name,related_equipment_name,related_equipment_id,activity_type,material_type,block_code,raw_data,quality_flags
  )
  select p_import_id,x.source_sheet,x.source_row,x.production_date,x.shift_name,nullif(btrim(x.shift_master),''),
    x.equipment_name,x.equipment_id,x.operator_name,x.related_equipment_name,x.related_equipment_id,
    x.activity_type,x.material_type,x.block_code,coalesce(x.raw_data,'{}'::jsonb),coalesce(x.quality_flags,'{}'::text[])
  from jsonb_to_recordset(p_rows) as x(
    source_sheet text,source_row integer,production_date date,shift_name text,shift_master text,
    equipment_name text,equipment_id bigint,operator_name text,related_equipment_name text,
    related_equipment_id bigint,activity_type text,material_type text,block_code text,
    raw_data jsonb,quality_flags text[]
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
