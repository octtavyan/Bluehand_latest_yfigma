-- Neaplicat automat: rulează manual după aprobare.
ALTER TABLE public.unsplash_settings
  ADD COLUMN IF NOT EXISTS random_image_count integer NOT NULL DEFAULT 24
  CHECK (random_image_count BETWEEN 4 AND 60);
