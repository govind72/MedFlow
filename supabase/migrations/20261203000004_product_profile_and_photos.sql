-- ─────────────────────────────────────────────────────────────────────────────
-- 0004 · Product profile: extra details and product photos
--
-- Builds on 0001 (uses public.get_my_business_id()).
-- 1. Optional detail columns on products (pack size, HSN code, GST %, notes).
-- 2. product_images table: several photos per product, one main photo.
-- 3. Private storage bucket "product-images". Files live under
--    <business_id>/<product_id>/<file>, and each business can only reach its
--    own folder.
-- Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Extra product details ───────────────────────────────────────────────

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS pack_size   text,
  ADD COLUMN IF NOT EXISTS hsn_code    text,
  ADD COLUMN IF NOT EXISTS gst_pct     numeric(5,2),
  ADD COLUMN IF NOT EXISTS description text;

DO $$
BEGIN
  ALTER TABLE public.products
    ADD CONSTRAINT products_gst_pct_range CHECK (gst_pct IS NULL OR (gst_pct >= 0 AND gst_pct <= 100));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ── 2. Product photos ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.product_images (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id  uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_id   uuid NOT NULL REFERENCES public.products(id)   ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  thumb_path   text,
  is_primary   boolean NOT NULL DEFAULT false,
  sort_order   integer NOT NULL DEFAULT 0,
  created_by   uuid DEFAULT auth.uid(),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_images_product_idx
  ON public.product_images (product_id, sort_order);
CREATE INDEX IF NOT EXISTS product_images_business_primary_idx
  ON public.product_images (business_id) WHERE is_primary;
-- At most one main photo per product.
CREATE UNIQUE INDEX IF NOT EXISTS product_images_one_primary
  ON public.product_images (product_id) WHERE is_primary;

-- The product must belong to the same business, and the files must sit in
-- that business's folder for that product. Paths and owners can't change.
CREATE OR REPLACE FUNCTION public.trg_check_product_image()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  prefix text := NEW.business_id::text || '/' || NEW.product_id::text || '/';
BEGIN
  IF TG_OP = 'UPDATE' AND (
       NEW.business_id  IS DISTINCT FROM OLD.business_id
    OR NEW.product_id   IS DISTINCT FROM OLD.product_id
    OR NEW.storage_path IS DISTINCT FROM OLD.storage_path
    OR NEW.thumb_path   IS DISTINCT FROM OLD.thumb_path) THEN
    RAISE EXCEPTION 'A photo''s product and file can''t be changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = NEW.product_id AND p.business_id = NEW.business_id) THEN
    RAISE EXCEPTION 'Product must belong to your business';
  END IF;
  IF left(NEW.storage_path, length(prefix)) <> prefix
     OR (NEW.thumb_path IS NOT NULL AND left(NEW.thumb_path, length(prefix)) <> prefix) THEN
    RAISE EXCEPTION 'Photo files must be stored in the product''s own folder';
  END IF;
  -- The first photo of a product becomes its main photo.
  IF TG_OP = 'INSERT' AND NOT NEW.is_primary AND NOT EXISTS (
    SELECT 1 FROM public.product_images i WHERE i.product_id = NEW.product_id AND i.is_primary
  ) THEN
    NEW.is_primary := true;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS check_product_image ON public.product_images;
CREATE TRIGGER check_product_image BEFORE INSERT OR UPDATE ON public.product_images
  FOR EACH ROW EXECUTE FUNCTION public.trg_check_product_image();

-- When the main photo is removed, the next photo takes its place.
CREATE OR REPLACE FUNCTION public.trg_promote_product_image()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.is_primary THEN
    UPDATE public.product_images SET is_primary = true
    WHERE id = (
      SELECT id FROM public.product_images
      WHERE product_id = OLD.product_id
      ORDER BY sort_order, created_at
      LIMIT 1
    );
  END IF;
  RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS promote_product_image ON public.product_images;
CREATE TRIGGER promote_product_image AFTER DELETE ON public.product_images
  FOR EACH ROW EXECUTE FUNCTION public.trg_promote_product_image();

-- Make one photo the main photo (unsets the old one in the same step).
-- Runs with the caller's rights, so the policies below still apply.
CREATE OR REPLACE FUNCTION public.set_primary_product_image(p_image_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_product uuid;
BEGIN
  SELECT product_id INTO v_product FROM public.product_images WHERE id = p_image_id;
  IF v_product IS NULL THEN
    RAISE EXCEPTION 'Photo not found';
  END IF;
  UPDATE public.product_images SET is_primary = false
    WHERE product_id = v_product AND is_primary AND id <> p_image_id;
  UPDATE public.product_images SET is_primary = true WHERE id = p_image_id;
END $$;

REVOKE ALL ON FUNCTION public.set_primary_product_image(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_primary_product_image(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.trg_check_product_image() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_promote_product_image() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "product_images_select_own" ON public.product_images;
DROP POLICY IF EXISTS "product_images_insert_own" ON public.product_images;
DROP POLICY IF EXISTS "product_images_update_own" ON public.product_images;
DROP POLICY IF EXISTS "product_images_delete_own" ON public.product_images;

CREATE POLICY "product_images_select_own" ON public.product_images
  FOR SELECT TO authenticated USING (business_id = public.get_my_business_id());
CREATE POLICY "product_images_insert_own" ON public.product_images
  FOR INSERT TO authenticated WITH CHECK (business_id = public.get_my_business_id());
CREATE POLICY "product_images_update_own" ON public.product_images
  FOR UPDATE TO authenticated
  USING (business_id = public.get_my_business_id())
  WITH CHECK (business_id = public.get_my_business_id());
CREATE POLICY "product_images_delete_own" ON public.product_images
  FOR DELETE TO authenticated USING (business_id = public.get_my_business_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_images TO authenticated;

-- ── 3. Storage bucket for the files ────────────────────────────────────────
-- Private: the app shows photos through short-lived signed links.
-- Up to 5 MB per file; JPEG, PNG or WebP only.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('product-images', 'product-images', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "product_images_files_read"   ON storage.objects;
DROP POLICY IF EXISTS "product_images_files_insert" ON storage.objects;
DROP POLICY IF EXISTS "product_images_files_update" ON storage.objects;
DROP POLICY IF EXISTS "product_images_files_delete" ON storage.objects;

CREATE POLICY "product_images_files_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'product-images' AND (storage.foldername(name))[1] = public.get_my_business_id()::text);
CREATE POLICY "product_images_files_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND (storage.foldername(name))[1] = public.get_my_business_id()::text);
CREATE POLICY "product_images_files_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'product-images' AND (storage.foldername(name))[1] = public.get_my_business_id()::text)
  WITH CHECK (bucket_id = 'product-images' AND (storage.foldername(name))[1] = public.get_my_business_id()::text);
CREATE POLICY "product_images_files_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'product-images' AND (storage.foldername(name))[1] = public.get_my_business_id()::text);
