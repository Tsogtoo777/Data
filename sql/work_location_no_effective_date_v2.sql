DO $migration$
DECLARE
  v_save text;
  v_set text;
BEGIN
  SELECT pg_get_functiondef('public.save_work_location(bigint,text,text,text,date)'::regprocedure)
  INTO v_save;

  IF position('p_effective_date is null' IN v_save) = 0 THEN
    RAISE EXCEPTION 'save_work_location: expected date requirement was not found';
  END IF;

  v_save := regexp_replace(
    v_save,
    $re$    if p_effective_date is null then\s+raise exception 'BL байршлын хүчинтэй огноог сонгоно уу';\s+end if;$re$,
    '',
    'g'
  );
  v_save := replace(
    v_save,
    $old$v_name := v_block || '-' || v_level || ' ' || to_char(p_effective_date, 'YYYY.MM.DD');$old$,
    $new$v_name := v_block || '-' || v_level;$new$
  );
  v_save := replace(v_save, 'elsif v_level is not null or p_effective_date is not null then', 'elsif v_level is not null then');
  v_save := replace(
    v_save,
    '(v_name, v_block, v_level, p_effective_date, auth.uid(), auth.uid())',
    '(v_name, v_block, v_level, NULL, auth.uid(), auth.uid())'
  );
  v_save := replace(v_save, 'effective_date=p_effective_date,', 'effective_date=work_locations.effective_date,');
  v_save := replace(v_save, 'Ижил нэр, блок, түвшин, огноотой байршил бүртгэлтэй байна', 'Ижил нэр, блок, түвшинтэй байршил бүртгэлтэй байна');

  IF position('p_effective_date is null' IN v_save) > 0
     OR position('to_char(p_effective_date' IN v_save) > 0
     OR position('effective_date=p_effective_date' IN v_save) > 0 THEN
    RAISE EXCEPTION 'save_work_location: old date behavior remains';
  END IF;

  EXECUTE v_save;

  SELECT pg_get_functiondef('public.set_equipment_work_location(bigint,bigint,timestamp with time zone)'::regprocedure)
  INTO v_set;

  IF position('v_location.effective_date' IN v_set) = 0 THEN
    RAISE EXCEPTION 'set_equipment_work_location: expected date validation was not found';
  END IF;

  v_set := regexp_replace(
    v_set,
    $re$    if v_block is not null and v_location\.effective_date is null then\s+raise exception 'BL байршлын хүчинтэй огноог бүртгэнэ үү';\s+end if;$re$,
    '',
    'g'
  );
  v_set := regexp_replace(
    v_set,
    $re$    if v_block is not null\s+and \(v_started_at at time zone 'Asia/Ulaanbaatar'\)::date < v_location\.effective_date then\s+raise exception 'Байршлын хүчинтэй огнооноос өмнөх цагт техник шилжүүлэх боломжгүй';\s+end if;$re$,
    '',
    'g'
  );

  IF position('v_location.effective_date' IN v_set) > 0 THEN
    RAISE EXCEPTION 'set_equipment_work_location: old date validation remains';
  END IF;

  EXECUTE v_set;
END
$migration$;