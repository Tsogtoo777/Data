-- Restrict the privileged work-location RPC to signed-in sessions.
-- The function body validates auth.uid() and the app_metadata role.
-- Keep authenticated/service_role execution to preserve authorized DATA workflows.
REVOKE EXECUTE ON FUNCTION public.set_equipment_work_location(bigint, bigint, timestamp with time zone)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.set_equipment_work_location(bigint, bigint, timestamp with time zone)
  TO authenticated, service_role;
