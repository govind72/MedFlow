import { createClient } from '@/lib/supabase/client'

/** Fields a client can see in the product list. Cost price and margin are never offered. */
export const LIST_FIELDS = [
  { key: 'photo', label: 'Photo' },
  { key: 'salt', label: 'Salt / composition' },
  { key: 'company', label: 'Company' },
  { key: 'pack_size', label: 'Pack size' },
  { key: 'category', label: 'Medicine category' },
  { key: 'mrp', label: 'MRP' },
  { key: 'rate', label: 'Rate (your selling price)' },
  { key: 'discount', label: 'Discount on MRP' },
  { key: 'moq', label: 'Minimum order' },
  { key: 'gst', label: 'GST %' },
  { key: 'description', label: 'Description' },
] as const

export type ListField = (typeof LIST_FIELDS)[number]['key']

/** Short column headings for the client's table. */
export const FIELD_HEADING: Record<ListField, string> = {
  photo: 'Photo', salt: 'Composition', company: 'Company', pack_size: 'Pack', category: 'Category',
  mrp: 'MRP', rate: 'Rate', discount: 'Discount', moq: 'Min. order', gst: 'GST', description: 'Description',
}

export interface Catalogue {
  business_id: string
  share_token: string
  is_live: boolean
  title: string
  intro: string | null
  columns: ListField[]
  details: ListField[]
  contact_phone: string | null
  show_whatsapp: boolean
  updated_at: string
}

export interface ListSection { id: string; business_id: string; name: string; sort_order: number }
export interface ListItem { id: string; business_id: string; product_id: string; section_id: string | null; sort_order: number }

/** Shape returned by public_catalogue() for the client page. */
export interface PublicItem {
  id: string
  section_id: string | null
  name: string
  salt: string | null
  company: string | null
  pack_size: string | null
  category: string | null
  mrp: number | null
  rate: number | null
  discount: number | null
  moq: number | null
  gst: number | null
  description: string | null
  images: { path: string; thumb: string | null }[] | null
  /** Filled on the server with short-lived links. */
  image_url?: string | null
  thumb_url?: string | null
}
export interface PublicCatalogue {
  title: string
  intro: string | null
  columns: ListField[]
  details: ListField[]
  updated_at: string
  business: { name: string; logo_url: string | null; city: string | null; state: string | null; phone: string | null }
  whatsapp: string | null
  sections: { id: string; name: string }[]
  items: PublicItem[]
}

/** Words for a person when the product list tables are missing or a call fails. */
export function listError(message: string): string {
  if (/relation .* does not exist|Could not find the table|schema cache|function .* does not exist/i.test(message)) {
    return 'The product list isn’t set up yet. Run the product list database update first.'
  }
  if (/catalogue_sections_name_key|duplicate key/i.test(message)) return 'A category with this name already exists.'
  if (/row-level security/i.test(message)) return 'Only owners and admins can change the product list.'
  return message
}

export function shareUrl(token: string): string {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  return `${origin}/catalogue/${token}`
}

/** The list's settings, created with defaults the first time an admin opens it. */
export async function fetchOrCreateCatalogue(businessId: string, canCreate: boolean): Promise<{ data: Catalogue | null; error: string | null }> {
  const sb = createClient()
  const { data, error } = await sb.from('catalogues').select('*').eq('business_id', businessId).maybeSingle()
  if (error) return { data: null, error: listError(error.message) }
  if (data || !canCreate) return { data: data as Catalogue | null, error: null }
  const ins = await sb.from('catalogues').insert({ business_id: businessId }).select('*').single()
  if (ins.error) return { data: null, error: listError(ins.error.message) }
  return { data: ins.data as Catalogue, error: null }
}

export async function fetchSections(businessId: string): Promise<{ data: ListSection[]; error: string | null }> {
  const { data, error } = await createClient().from('catalogue_sections').select('*').eq('business_id', businessId).order('sort_order').order('name')
  return { data: (data ?? []) as ListSection[], error: error ? listError(error.message) : null }
}

export async function fetchItems(businessId: string): Promise<{ data: ListItem[]; error: string | null }> {
  const { data, error } = await createClient().from('catalogue_items').select('*').eq('business_id', businessId).order('sort_order')
  return { data: (data ?? []) as ListItem[], error: error ? listError(error.message) : null }
}

/** Put products into the list (products already in it just move to the chosen category). */
export async function addToList(businessId: string, productIds: string[], sectionId: string | null): Promise<string | null> {
  if (!productIds.length) return null
  const rows = productIds.map(product_id => ({ business_id: businessId, product_id, section_id: sectionId }))
  const { error } = await createClient().from('catalogue_items').upsert(rows, { onConflict: 'product_id' })
  return error ? listError(error.message) : null
}

export async function removeFromList(productIds: string[]): Promise<string | null> {
  const { error } = await createClient().from('catalogue_items').delete().in('product_id', productIds)
  return error ? listError(error.message) : null
}

/** Make a new list category at the end and return it. */
export async function createSection(businessId: string, name: string, sortOrder: number): Promise<{ data: ListSection | null; error: string | null }> {
  const { data, error } = await createClient().from('catalogue_sections').insert({ business_id: businessId, name: name.trim(), sort_order: sortOrder }).select('*').single()
  return { data: data as ListSection | null, error: error ? listError(error.message) : null }
}

// ── Export (PDF / Excel) for owners and admins ───────────────────────────────

/** The product fields an export reads. Cost price and margin are deliberately not here. */
export interface ExportProduct {
  id: string
  product_name: string
  salt: string | null
  manufacturer: string | null
  company: string | null
  pack_size?: string | null
  category: string
  /** Name of the product's medicine category (product_categories.name), or its code. */
  category_label: string
  mrp: number
  selling_price: number
  discount_pct: number
  moq: number
  gst_pct?: number | null
  description?: string | null
}

export interface ExportGroup { name: string; products: ExportProduct[] }
export interface ListExport {
  catalogue: Catalogue
  businessName: string
  /** The table columns the list shows, without the photo. */
  columns: ListField[]
  groups: ExportGroup[]
}

/** Fields shown as numbers: right-aligned in print. */
export const NUMERIC_FIELDS: ReadonlySet<ListField> = new Set<ListField>(['mrp', 'rate', 'discount', 'moq', 'gst'])

const EXPORT_PRODUCT_COLUMNS = 'id, product_name, salt, manufacturer, company, pack_size, category, mrp, selling_price, discount_pct, moq, gst_pct, description, is_active'

/** Everything needed to print or download the product list, grouped like the client sees it. */
export async function fetchListForExport(businessId: string): Promise<{ data: ListExport | null; error: string | null }> {
  const sb = createClient()
  const cat = await fetchOrCreateCatalogue(businessId, false)
  if (cat.error) return { data: null, error: cat.error }
  if (!cat.data) return { data: null, error: 'The product list hasn’t been set up yet. Open Edit to create it.' }

  const [biz, sections, items, cats] = await Promise.all([
    sb.from('businesses').select('name').eq('id', businessId).maybeSingle(),
    fetchSections(businessId),
    sb.from('catalogue_items')
      .select(`section_id, sort_order, products!inner(${EXPORT_PRODUCT_COLUMNS})`)
      .eq('business_id', businessId)
      .eq('products.is_active', true),
    sb.from('product_categories').select('code, name').eq('business_id', businessId),
  ])
  if (sections.error) return { data: null, error: sections.error }
  if (items.error) return { data: null, error: listError(items.error.message) }

  const catName = new Map(((cats.data ?? []) as { code: string; name: string }[]).map(c => [c.code, c.name]))
  type Row = { section_id: string | null; sort_order: number; products: Omit<ExportProduct, 'category_label'> | Omit<ExportProduct, 'category_label'>[] }
  const rows = ((items.data ?? []) as unknown as Row[])
    .map(r => {
      const p = Array.isArray(r.products) ? r.products[0] : r.products
      return p ? { section_id: r.section_id, sort_order: r.sort_order, product: { ...p, category_label: catName.get(p.category) ?? p.category } } : null
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => a.sort_order - b.sort_order || a.product.product_name.localeCompare(b.product.product_name))

  const known = new Set(sections.data.map(s => s.id))
  const groups: ExportGroup[] = sections.data.map(s => ({ name: s.name, products: rows.filter(r => r.section_id === s.id).map(r => r.product) }))
  groups.push({ name: 'Other products', products: rows.filter(r => !r.section_id || !known.has(r.section_id)).map(r => r.product) })

  return {
    data: {
      catalogue: cat.data,
      businessName: (biz.data as { name: string } | null)?.name ?? '',
      columns: cat.data.columns.filter(c => c !== 'photo'),
      groups: groups.filter(g => g.products.length > 0),
    },
    error: null,
  }
}

/** One cell of the export. Money and minimum order come back as numbers; the rest as text. */
export function exportValue(p: ExportProduct, field: ListField): string | number | null {
  switch (field) {
    case 'salt': return p.salt || null
    case 'company': return [p.manufacturer, p.company && p.company !== p.manufacturer ? p.company : null].filter(Boolean).join(', ') || null
    case 'pack_size': return p.pack_size || null
    case 'category': return p.category_label || null
    case 'mrp': return p.mrp != null ? Number(p.mrp) : null
    case 'rate': return p.selling_price != null ? Number(p.selling_price) : null
    case 'discount': return Number(p.discount_pct) > 0 ? `${Number(p.discount_pct)}% off MRP` : null
    case 'moq': return p.moq != null ? Number(p.moq) : null
    case 'gst': return p.gst_pct != null ? `${Number(p.gst_pct)}%` : null
    case 'description': return p.description || null
    default: return null
  }
}
