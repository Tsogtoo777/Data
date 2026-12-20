-- DATA: unified equipment work location + timed block attribution.
-- Additive migration: retains the existing block interval history so production
-- can be attributed to the block that was active at each hour.

alter table public.equipment_block_assignments
  add column if not exists location_id bigint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'equipment_block_assignments_location_id_fkey'
      and conrelid = 'public.equipment_block_assignments'::regclass
  ) then
    alter table public.equipment_block_assignments
      add constraint equipment_block_assignments_location_id_fkey
      foreign key (location_id) references public.work_locations(id)
      on delete set null;
  end if;
end $$;

create index if not exists equipment_block_assignments_location_idx
  on public.equipment_block_assignments(location_id, started_at);

-- Backfill existing intervals by their BL + level.
update public.equipment_block_assignments a
set location_id = (
  select w.id
  from public.work_locations w
  where upper(w.block_code) = upper(a.block_code)
    and coalesce(w.level_name, '') = coalesce(a.level_name, '')
  order by
    (w.effective_date = (a.started_at at time zone 'Asia/Ulaanbaatar')::date) desc nulls last,
    w.is_active desc,
    w.id desc
  limit 1
)
where a.location_id is null;

-- Give existing hourly production rows the same location as their block interval.
update public.production_logs p
set location_id = a.location_id
from public.equipment_block_assignments a
where p.block_assignment_id = a.id
  and p.location_id is null
  and a.location_id is not null;

-- Existing location labels were already entered as BL60-970 2026.12.10.
update public.work_locations
set block_code='BL60',
    level_name='970',
    effective_date='2026-12-10',
    updated_at=now()
where id=7
  and location_name='BL60-970 2026.12.10'
  and block_code is null
  and level_name is null
  and effective_date is null;

-- Fill the missing effective dates for the two legacy BL master rows from
-- their earliest recorded block assignment.
update public.work_locations w
set effective_date=(
  select min((a.started_at at time zone 'Asia/Ulaanbaatar')::date)
  from public.equipment_block_assignments a
  where upper(a.block_code)=upper(w.block_code)
    and coalesce(a.level_name,'')=coalesce(w.level_name,'')
),
updated_at=now()
where w.id in (1,2)
  and w.effective_date is null
  and exists (
    select 1 from public.equipment_block_assignments a
    where upper(a.block_code)=upper(w.block_code)
      and coalesce(a.level_name,'')=coalesce(w.level_name,'')
  );

-- A block-type work location requires BL, level and an effective date.
-- General locations (repair yard, ZUT, warehouse, etc.) only need a name.
create or replace function public.save_work_location(
  p_location_id bigint,
  p_location_name text,
  p_block_code text,
  p_level_name text,
  p_effective_date date
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id bigint;
  v_name text := nullif(btrim(p_location_name), '');
  v_block text := nullif(upper(btrim(p_block_code)), '');
  v_level text := nullif(btrim(p_level_name), '');
  v_role text := coalesce(auth.jwt()->'app_metadata'->>'role','');
begin
  if auth.uid() is null then
    raise exception 'Эхлээд DATA-д нэвтэрнэ үү' using errcode='42501';
  end if;
  if v_role not in ('event_editor','master','dispatcher','management','admin') then
    raise exception 'Байршлын бүртгэл удирдах эрх хүрэлцэхгүй' using errcode='42501';
  end if;

  if v_block is not null then
    if v_block !~* '^BL[0-9]+[A-ZА-ЯӨҮ0-9-]*$' then
      raise exception 'Блокийг BL64 хэлбэрээр оруулна уу';
    end if;
    if v_level is null or length(v_level)>80 then
      raise exception 'Блокийн түвшинг бөглөнө үү';
    end if;
    if p_effective_date is null then
      raise exception 'BL байршлын хүчинтэй огноог сонгоно уу';
    end if;
    if v_name is null then
      v_name := v_block || '-' || v_level || ' ' || to_char(p_effective_date, 'YYYY.MM.DD');
    end if;
  elsif v_level is not null or p_effective_date is not null then
    raise exception 'BL дугааргүй байршилд түвшин, хүчинтэй огноо оруулахгүй';
  end if;

  if v_name is null or length(v_name)>100 then
    raise exception 'Байршлын нэрийг 1–100 тэмдэгтээр бөглөнө үү';
  end if;

  if p_location_id is null then
    insert into public.work_locations
      (location_name, block_code, level_name, effective_date, created_by, updated_by)
    values
      (v_name, v_block, v_level, p_effective_date, auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.work_locations
    set location_name=v_name,
        block_code=v_block,
        level_name=v_level,
        effective_date=p_effective_date,
        updated_at=now(),
        updated_by=auth.uid()
    where id=p_location_id
    returning id into v_id;

    if v_id is null then
      raise exception 'Байршлын бүртгэл олдсонгүй';
    end if;
  end if;

  return v_id;
exception
  when unique_violation then
    raise exception 'Ижил нэр, блок, түвшин, огноотой байршил бүртгэлтэй байна';
end
$function$;

-- One action updates the current work location and, for excavators/loaders/drills,
-- opens or closes the effective block interval used by hourly production.
create or replace function public.set_equipment_work_location(
  p_equipment_id bigint,
  p_location_id bigint,
  p_started_at timestamptz default now()
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_equipment public.equipment%rowtype;
  v_location public.work_locations%rowtype;
  v_previous public.equipment_block_assignments%rowtype;
  v_current_block text;
  v_current_level text;
  v_block text;
  v_level text;
  v_started_at timestamptz := coalesce(p_started_at, now());
  v_role text := coalesce(auth.jwt()->'app_metadata'->>'role','');
  v_is_block_equipment boolean := false;
  v_new_assignment_id bigint;
  v_last_end timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Эхлээд DATA-д нэвтэрнэ үү' using errcode='42501';
  end if;
  if v_role not in ('event_editor','master','dispatcher','management','admin') then
    raise exception 'Техникийн байршил өөрчлөх эрх хүрэлцэхгүй' using errcode='42501';
  end if;
  if v_started_at > now() + interval '5 minutes' then
    raise exception 'Байршилд орсон цаг ирээдүйн цаг байж болохгүй';
  end if;

  select * into v_equipment
  from public.equipment
  where id=p_equipment_id
  for update;
  if not found then
    raise exception 'Техник олдсонгүй';
  end if;

  if p_location_id is not null then
    select * into v_location
    from public.work_locations
    where id=p_location_id and is_active=true;
    if not found then
      raise exception 'Идэвхтэй байршил сонгоно уу';
    end if;
    v_block := nullif(upper(btrim(v_location.block_code)), '');
    v_level := nullif(btrim(v_location.level_name), '');
    if (v_block is null) <> (v_level is null) then
      raise exception 'Байршлын BL дугаар, түвшин хоёул бүртгэгдсэн байх ёстой';
    end if;
    if v_block is not null and v_location.effective_date is null then
      raise exception 'BL байршлын хүчинтэй огноог бүртгэнэ үү';
    end if;
    if v_block is not null
       and (v_started_at at time zone 'Asia/Ulaanbaatar')::date < v_location.effective_date then
      raise exception 'Байршлын хүчинтэй огнооноос өмнөх цагт техник шилжүүлэх боломжгүй';
    end if;
  end if;

  v_is_block_equipment :=
    (coalesce(v_equipment.name,'') || ' ' || coalesce(v_equipment.equipment_type,'')) ~*
    '(pc[[:space:]]*3000|pc[[:space:]]*4000|(^|[^0-9])994h?([^0-9]|$)|wa[[:space:]-]*470|wa[[:space:]-]*900|экскаватор|excavator|ачигч|ковшит|өрөм|дрилл|drill|410[- ]?0?[12])';

  if v_is_block_equipment then
    select * into v_previous
    from public.equipment_block_assignments
    where equipment_id=p_equipment_id and ended_at is null
    order by started_at desc
    limit 1
    for update;

    select block_code,level_name into v_current_block,v_current_level
    from public.equipment_block_locations
    where equipment_id=p_equipment_id;

    v_current_block := coalesce(v_previous.block_code,v_current_block);
    v_current_level := coalesce(v_previous.level_name,v_current_level);

    -- Link a matching legacy interval without creating a duplicate interval.
    if v_previous.id is not null
       and p_location_id is not null
       and (
         v_previous.location_id = p_location_id
         or (
           v_previous.location_id is null
           and upper(v_previous.block_code)=upper(v_block)
           and v_previous.level_name=v_level
         )
       ) then
      update public.equipment_block_assignments
      set location_id=p_location_id
      where id=v_previous.id and location_id is null;

      insert into public.equipment_block_locations
        (equipment_id,location_id,block_code,level_name,updated_at)
      values
        (p_equipment_id,p_location_id,v_previous.block_code,v_previous.level_name,now())
      on conflict (equipment_id) do update set
        location_id=excluded.location_id,
        block_code=excluded.block_code,
        level_name=excluded.level_name,
        updated_at=excluded.updated_at;
      return v_previous.id;
    end if;

    if v_previous.id is not null then
      if v_started_at <= v_previous.started_at then
        raise exception 'Шинэ байршлын эхлэх цаг өмнөх байршлын эхэлсэн цагаас хойш байх ёстой';
      end if;
      update public.equipment_block_assignments
      set ended_at=v_started_at
      where id=v_previous.id;
    else
      select max(ended_at) into v_last_end
      from public.equipment_block_assignments
      where equipment_id=p_equipment_id;
      if v_last_end is not null and v_started_at < v_last_end then
        raise exception 'Өмнөх байршлын дууссан цагаас өмнө шинэ байршил эхлүүлэх боломжгүй';
      end if;
    end if;

    if v_block is not null then
      insert into public.equipment_block_assignments
        (equipment_id,location_id,block_code,level_name,started_at,created_by)
      values
        (p_equipment_id,p_location_id,v_block,v_level,v_started_at,auth.uid())
      returning id into v_new_assignment_id;

      insert into public.equipment_block_history
        (equipment_id,old_block,old_level,new_block,new_level,created_at)
      values
        (p_equipment_id,v_current_block,v_current_level,v_block,v_level,v_started_at);
    else
      -- A non-BL location closes the active pit interval, while its
      -- previous assignment remains available for historical production.
      v_new_assignment_id := null;
    end if;

    insert into public.equipment_block_locations
      (equipment_id,location_id,block_code,level_name,updated_at)
    values
      (p_equipment_id,p_location_id,v_block,v_level,now())
    on conflict (equipment_id) do update set
      location_id=excluded.location_id,
      block_code=excluded.block_code,
      level_name=excluded.level_name,
      updated_at=excluded.updated_at;
  else
    insert into public.equipment_block_locations
      (equipment_id,location_id,updated_at)
    values
      (p_equipment_id,p_location_id,now())
    on conflict (equipment_id) do update set
      location_id=excluded.location_id,
      updated_at=excluded.updated_at;
  end if;

  return v_new_assignment_id;
end
$function$;

revoke all on function public.set_equipment_work_location(bigint,bigint,timestamptz) from public;
grant execute on function public.set_equipment_work_location(bigint,bigint,timestamptz) to authenticated;
