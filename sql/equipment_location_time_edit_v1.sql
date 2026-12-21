-- Allow authorized managers to correct equipment location timestamps.
-- Block assignment edits preserve a continuous timeline and matching block history.

CREATE OR REPLACE FUNCTION public.update_equipment_block_assignment_time(
  p_assignment_id bigint,
  p_started_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_assignment public.equipment_block_assignments%ROWTYPE;
  v_previous public.equipment_block_assignments%ROWTYPE;
  v_next public.equipment_block_assignments%ROWTYPE;
  v_role text := coalesce(auth.jwt()->'app_metadata'->>'role','');
  v_history_updated integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Эхлээд DATA-д нэвтэрнэ үү' USING ERRCODE='42501';
  END IF;
  IF v_role NOT IN ('event_editor','master','dispatcher','management','admin') THEN
    RAISE EXCEPTION 'Байршлын цаг засах эрх хүрэлцэхгүй' USING ERRCODE='42501';
  END IF;
  IF p_assignment_id IS NULL OR p_started_at IS NULL THEN
    RAISE EXCEPTION 'Байршлын бүртгэл, эхлэх цагийг сонгоно уу';
  END IF;
  IF p_started_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Байршлын эхлэх цаг ирээдүйн цаг байж болохгүй';
  END IF;

  SELECT * INTO v_assignment
  FROM public.equipment_block_assignments
  WHERE id=p_assignment_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Байршлын түүхийн мөр олдсонгүй'; END IF;

  PERFORM 1 FROM public.equipment
  WHERE id=v_assignment.equipment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Техник олдсонгүй'; END IF;

  SELECT * INTO v_previous
  FROM public.equipment_block_assignments
  WHERE equipment_id=v_assignment.equipment_id
    AND id<>v_assignment.id
    AND (started_at,id)<(v_assignment.started_at,v_assignment.id)
  ORDER BY started_at DESC,id DESC LIMIT 1 FOR UPDATE;

  SELECT * INTO v_next
  FROM public.equipment_block_assignments
  WHERE equipment_id=v_assignment.equipment_id
    AND id<>v_assignment.id
    AND (started_at,id)>(v_assignment.started_at,v_assignment.id)
  ORDER BY started_at,id LIMIT 1 FOR UPDATE;

  IF v_previous.id IS NOT NULL AND p_started_at<=v_previous.started_at THEN
    RAISE EXCEPTION 'Шинэ эхлэх цаг өмнөх байршлын эхлэх цагаас хойш байх ёстой';
  END IF;
  IF v_next.id IS NOT NULL AND p_started_at>=v_next.started_at THEN
    RAISE EXCEPTION 'Шинэ эхлэх цаг дараагийн байршлын эхлэх цагаас өмнө байх ёстой';
  END IF;
  IF v_assignment.ended_at IS NOT NULL AND p_started_at>=v_assignment.ended_at THEN
    RAISE EXCEPTION 'Эхлэх цаг энэ байршлын дуусах цагаас өмнө байх ёстой';
  END IF;

  IF p_started_at IS NOT DISTINCT FROM v_assignment.started_at THEN
    RETURN jsonb_build_object('assignment_id',v_assignment.id,'started_at',v_assignment.started_at,
      'previous_interval_updated',false,'history_row_updated',false,'unchanged',true);
  END IF;

  UPDATE public.equipment_block_assignments
  SET started_at=p_started_at WHERE id=v_assignment.id;

  IF v_previous.id IS NOT NULL THEN
    UPDATE public.equipment_block_assignments
    SET ended_at=p_started_at WHERE id=v_previous.id;
  END IF;

  WITH matched AS (
    SELECT id FROM public.equipment_block_history
    WHERE equipment_id=v_assignment.equipment_id
      AND new_block=v_assignment.block_code
      AND new_level=v_assignment.level_name
      AND created_at=v_assignment.started_at
    ORDER BY id DESC LIMIT 1
  )
  UPDATE public.equipment_block_history h
  SET created_at=p_started_at
  FROM matched WHERE h.id=matched.id;
  GET DIAGNOSTICS v_history_updated = ROW_COUNT;

  RETURN jsonb_build_object('assignment_id',v_assignment.id,'started_at',p_started_at,
    'previous_interval_updated',v_previous.id IS NOT NULL,
    'history_row_updated',v_history_updated=1,'unchanged',false);
END
$function$;

REVOKE ALL ON FUNCTION public.update_equipment_block_assignment_time(bigint,timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_equipment_block_assignment_time(bigint,timestamptz) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_equipment_block_assignment_time(bigint,timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_equipment_location_recorded_at(
  p_equipment_id bigint,
  p_recorded_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_role text := coalesce(auth.jwt()->'app_metadata'->>'role','');
  v_location_id bigint;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Эхлээд DATA-д нэвтэрнэ үү' USING ERRCODE='42501';
  END IF;
  IF v_role NOT IN ('event_editor','master','dispatcher','management','admin') THEN
    RAISE EXCEPTION 'Байршлын цаг засах эрх хүрэлцэхгүй' USING ERRCODE='42501';
  END IF;
  IF p_equipment_id IS NULL OR p_recorded_at IS NULL THEN
    RAISE EXCEPTION 'Техник, байршил бүртгэсэн цагийг сонгоно уу';
  END IF;
  IF p_recorded_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Бүртгэсэн цаг ирээдүйн цаг байж болохгүй';
  END IF;

  PERFORM 1 FROM public.equipment
  WHERE id=p_equipment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Техник олдсонгүй'; END IF;

  SELECT location_id INTO v_location_id
  FROM public.equipment_block_locations
  WHERE equipment_id=p_equipment_id FOR UPDATE;
  IF NOT FOUND OR v_location_id IS NULL THEN
    RAISE EXCEPTION 'Техникийн одоогийн байршлын бүртгэл олдсонгүй';
  END IF;

  UPDATE public.equipment_block_locations
  SET updated_at=p_recorded_at
  WHERE equipment_id=p_equipment_id;

  RETURN jsonb_build_object('equipment_id',p_equipment_id,'location_id',v_location_id,'recorded_at',p_recorded_at);
END
$function$;

REVOKE ALL ON FUNCTION public.update_equipment_location_recorded_at(bigint,timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_equipment_location_recorded_at(bigint,timestamptz) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_equipment_location_recorded_at(bigint,timestamptz) TO authenticated;
