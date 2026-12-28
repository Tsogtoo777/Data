-- Allow authenticated users to submit unverified PANDA corrections.
-- Users cannot mark examples verified or read other users' pending submissions.

ALTER TABLE public.ai_learning_logs
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.ai_learning_logs
  ALTER COLUMN created_by SET DEFAULT auth.uid();

GRANT INSERT ON TABLE public.ai_learning_logs TO authenticated;

DROP POLICY IF EXISTS ai_learning_logs_insert_own_unverified
  ON public.ai_learning_logs;
CREATE POLICY ai_learning_logs_insert_own_unverified
  ON public.ai_learning_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND is_verified = false
    AND usage_count = 1
  );

COMMENT ON COLUMN public.ai_learning_logs.created_by IS
  'Authenticated user who submitted the correction; pending submissions remain unverified until reviewed.';
