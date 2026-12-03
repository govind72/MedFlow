-- Live product list: a table of chosen products a business shares with clients by link.
-- Safe to run more than once. Cost price and margin are never readable through the public link.

BEGIN;

-- 1. One list per business: its link, title and which columns show.
CREATE TABLE IF NOT EXISTS public.catalogues (
  business_id   uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  share_token   text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  is_live       boolean NOT NULL DEFAULT false,
  title         text NOT NULL DEFAULT 'Product list',
  intro         text,
  columns       text[] NOT NULL DEFAULT ARRAY['salt', 'company', 'pack_size', 'mrp', 'rate'],
  details       text[] NOT NULL DEFAULT ARRAY['photo', 'salt', 'company', 'pack_size', 'mrp', 'rate', 'discount', 'moq', 'description'],
  contact_phone text,
  show_whatsapp boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- 2. The list's own categories, in your order.
CREATE TABLE IF NOT EXISTS public.catalogue_sections (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(btrim(name)) > 0),
  sort_order  integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS catalogue_sections_name_key ON public.catalogue_sections (business_id, lower(btrim(name)));

-- 3. Products in the list. Removing a category moves its products to "Other products".
CREATE TABLE IF NOT EXISTS public.catalogue_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_id  uuid NOT NULL UNIQUE REFERENCES public.products(id) ON DELETE CASCADE,
  section_id  uuid REFERENCES public.catalogue_sections(id) ON DELETE SET NULL,
  sort_order  integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalogue_items_business_idx ON public.catalogue_items (business_id);

-- 4. Your team reads; owners and admins change.
ALTER TABLE public.catalogues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalogue_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS catalogues_select ON public.catalogues;
DROP POLICY IF EXISTS catalogues_write ON public.catalogues;
CREATE POLICY catalogues_select ON public.catalogues FOR SELECT TO authenticated USING (business_id = public.get_my_business_id());
CREATE POLICY catalogues_write ON public.catalogues FOR ALL TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin())
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin());

DROP POLICY IF EXISTS catalogue_sections_select ON public.catalogue_sections;
DROP POLICY IF EXISTS catalogue_sections_write ON public.catalogue_sections;
CREATE POLICY catalogue_sections_select ON public.catalogue_sections FOR SELECT TO authenticated USING (business_id = public.get_my_business_id());
CREATE POLICY catalogue_sections_write ON public.catalogue_sections FOR ALL TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin())
  WITH CHECK (business_id = public.get_my_business_id() AND public.is_business_admin());

DROP POLICY IF EXISTS catalogue_items_select ON public.catalogue_items;
DROP POLICY IF EXISTS catalogue_items_write ON public.catalogue_items;
CREATE POLICY catalogue_items_select ON public.catalogue_items FOR SELECT TO authenticated USING (business_id = public.get_my_business_id());
CREATE POLICY catalogue_items_write ON public.catalogue_items FOR ALL TO authenticated
  USING (business_id = public.get_my_business_id() AND public.is_business_admin())
  WITH CHECK (
    business_id = public.get_my_business_id() AND public.is_business_admin()
    AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.business_id = catalogue_items.business_id)
    AND (section_id IS NULL OR EXISTS (SELECT 1 FROM public.catalogue_sections s WHERE s.id = section_id AND s.business_id = catalogue_items.business_id))
  );

-- 5. What a client sees through the link. Only live lists, only active products,
--    only the fields the business switched on. Never cost price or margin.
CREATE OR REPLACE FUNCTION public.public_catalogue(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.catalogues;
  b public.businesses;
  f text[];
BEGIN
  IF p_token IS NULL OR length(p_token) < 16 THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.catalogues WHERE share_token = p_token AND is_live;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO b FROM public.businesses WHERE id = c.business_id;
  f := c.columns || c.details;

  RETURN jsonb_build_object(
    'title', c.title,
    'intro', c.intro,
    'columns', to_jsonb(c.columns),
    'details', to_jsonb(c.details),
    'updated_at', greatest(c.updated_at, (SELECT max(created_at) FROM public.catalogue_items WHERE business_id = c.business_id)),
    'business', jsonb_build_object(
      'name', b.name, 'logo_url', b.logo_url, 'city', b.city, 'state', b.state,
      'phone', coalesce(nullif(btrim(c.contact_phone), ''), b.phone)
    ),
    'whatsapp', CASE WHEN c.show_whatsapp THEN coalesce(nullif(btrim(c.contact_phone), ''), b.phone) END,
    'sections', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) ORDER BY s.sort_order, s.name), '[]'::jsonb)
      FROM public.catalogue_sections s WHERE s.business_id = c.business_id
    ),
    'items', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id,
        'section_id', i.section_id,
        'name', p.product_name,
        'salt', CASE WHEN 'salt' = ANY(f) THEN p.salt END,
        'company', CASE WHEN 'company' = ANY(f) THEN nullif(concat_ws(', ', p.manufacturer, CASE WHEN p.company IS DISTINCT FROM p.manufacturer THEN p.company END), '') END,
        'pack_size', CASE WHEN 'pack_size' = ANY(f) THEN p.pack_size END,
        'category', CASE WHEN 'category' = ANY(f) THEN coalesce(pc.name, p.category) END,
        'mrp', CASE WHEN 'mrp' = ANY(f) THEN p.mrp END,
        'rate', CASE WHEN 'rate' = ANY(f) THEN p.selling_price END,
        'discount', CASE WHEN 'discount' = ANY(f) THEN p.discount_pct END,
        'moq', CASE WHEN 'moq' = ANY(f) THEN p.moq END,
        'gst', CASE WHEN 'gst' = ANY(f) THEN p.gst_pct END,
        'description', CASE WHEN 'description' = ANY(f) THEN p.description END,
        'images', CASE WHEN 'photo' = ANY(f) THEN (
          SELECT coalesce(jsonb_agg(jsonb_build_object('path', pi.storage_path, 'thumb', pi.thumb_path) ORDER BY pi.is_primary DESC, pi.sort_order, pi.created_at), '[]'::jsonb)
          FROM public.product_images pi WHERE pi.product_id = p.id
        ) END
      ) ORDER BY i.sort_order, p.product_name), '[]'::jsonb)
      FROM public.catalogue_items i
      JOIN public.products p ON p.id = i.product_id AND p.business_id = c.business_id AND p.is_active
      LEFT JOIN public.product_categories pc ON pc.business_id = p.business_id AND pc.code = p.category
      WHERE i.business_id = c.business_id
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.public_catalogue(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_catalogue(text) TO anon, authenticated;

-- 6. Photos of products in a live list can be opened from the link (the bucket stays private).
CREATE OR REPLACE FUNCTION public.is_public_list_image(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.product_images pi
    JOIN public.catalogue_items ci ON ci.product_id = pi.product_id
    JOIN public.catalogues c ON c.business_id = ci.business_id AND c.is_live
    WHERE (c.columns || c.details) @> ARRAY['photo']
      AND (pi.storage_path = p_path OR pi.thumb_path = p_path)
  )
$$;
REVOKE ALL ON FUNCTION public.is_public_list_image(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_public_list_image(text) TO anon, authenticated;

DROP POLICY IF EXISTS product_images_public_list_read ON storage.objects;
CREATE POLICY product_images_public_list_read ON storage.objects FOR SELECT TO anon
  USING (bucket_id = 'product-images' AND public.is_public_list_image(name));

COMMIT;
