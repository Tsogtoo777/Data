-- Status catalog extensions: category mapping and controlled creation.
-- Existing status names and event history are preserved.

ALTER TABLE public.status_types
  ADD COLUMN IF NOT EXISTS category_key text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.status_types'::regclass
      AND conname = 'status_types_category_key_check'
  ) THEN
    ALTER TABLE public.status_types
      ADD CONSTRAINT status_types_category_key_check
      CHECK (
        category_key IS NULL OR category_key IN (
          'work','ready','normative','operating',
          'planned','repair','supply','external'
        )
      );
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS status_types_normalized_name_uidx
  ON public.status_types (lower(btrim(name)));

GRANT INSERT ON TABLE public.status_types TO authenticated;
REVOKE INSERT ON TABLE public.status_types FROM anon;

DROP POLICY IF EXISTS status_types_insert_managers ON public.status_types;
CREATE POLICY status_types_insert_managers
  ON public.status_types
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) IS NOT NULL
    AND coalesce(auth.jwt()->'app_metadata'->>'role', '') IN (
      'event_editor','master','dispatcher','management','admin'
    )
  );
