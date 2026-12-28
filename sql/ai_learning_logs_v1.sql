-- PANDA verified learning examples.
-- Store only curated, anonymized examples. Runtime users can read verified
-- examples only; writes and verification remain an administrator operation.

CREATE TABLE IF NOT EXISTS public.ai_learning_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_query text NOT NULL
    CHECK (char_length(btrim(user_query)) BETWEEN 1 AND 600),
  ai_parsed_filter jsonb,
  final_corrected_filter jsonb NOT NULL
    CHECK (jsonb_typeof(final_corrected_filter) = 'object'),
  is_verified boolean NOT NULL DEFAULT false,
  usage_count integer NOT NULL DEFAULT 1
    CHECK (usage_count >= 1),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_learning_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ai_learning_logs FROM anon, authenticated;
GRANT SELECT ON TABLE public.ai_learning_logs TO authenticated;

DROP POLICY IF EXISTS ai_learning_logs_read_verified
  ON public.ai_learning_logs;
CREATE POLICY ai_learning_logs_read_verified
  ON public.ai_learning_logs
  FOR SELECT
  TO authenticated
  USING (is_verified = true);

CREATE INDEX IF NOT EXISTS ai_learning_logs_verified_usage_idx
  ON public.ai_learning_logs (usage_count DESC, created_at DESC)
  WHERE is_verified = true;

COMMENT ON TABLE public.ai_learning_logs IS
  'Curated, anonymized PANDA intent examples. Only verified rows are visible to authenticated app users; writes are administrator-managed.';
COMMENT ON COLUMN public.ai_learning_logs.final_corrected_filter IS
  'Complete normalized PANDA intent object matching assistant-intent.js schema.';
