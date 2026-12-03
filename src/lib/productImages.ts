import type { createClient } from '@/lib/supabase/client'
import type { ProductImage } from '@/lib/types/database'

type Supabase = ReturnType<typeof createClient>

export const PRODUCT_IMAGE_BUCKET = 'product-images'
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
/** Signed links last an hour; the page refreshes them when it reloads. */
const LINK_SECONDS = 60 * 60

/** Shrink a photo in the browser so uploads and pages stay fast. */
async function resize(file: Blob, maxSide: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot prepare photos')
  ctx.fillStyle = '#ffffff' // transparent PNGs get a white background in JPEG
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', quality))
  if (!blob) throw new Error('Could not prepare the photo')
  return blob
}

/** Returns an error message for a file we can't take, or null when it's fine. */
export function checkPhoto(file: File): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return `${file.name} is not a JPG, PNG or WebP photo`
  if (file.size > 20 * 1024 * 1024) return `${file.name} is larger than 20 MB`
  return null
}

/**
 * Upload one photo (a full-size copy and a small thumbnail) and record it.
 * Files go to <business>/<product>/<id>.jpg, the folder the storage rules allow.
 */
export async function uploadProductPhoto(supabase: Supabase, businessId: string, productId: string, file: File, sortOrder: number): Promise<ProductImage> {
  const [full, thumb] = await Promise.all([resize(file, 1600, 0.85), resize(file, 320, 0.8)])
  if (full.size > MAX_PHOTO_BYTES) throw new Error(`${file.name} is still over 5 MB after shrinking`)
  const id = crypto.randomUUID()
  const base = `${businessId}/${productId}/${id}`
  const storage = supabase.storage.from(PRODUCT_IMAGE_BUCKET)
  const opts = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false }
  const [a, b] = await Promise.all([storage.upload(`${base}.jpg`, full, opts), storage.upload(`${base}_thumb.jpg`, thumb, opts)])
  if (a.error || b.error) {
    await storage.remove([`${base}.jpg`, `${base}_thumb.jpg`])
    throw new Error((a.error ?? b.error)!.message)
  }
  const { data, error } = await supabase
    .from('product_images')
    .insert({ business_id: businessId, product_id: productId, storage_path: `${base}.jpg`, thumb_path: `${base}_thumb.jpg`, sort_order: sortOrder })
    .select('*')
    .single()
  if (error) {
    await storage.remove([`${base}.jpg`, `${base}_thumb.jpg`])
    throw new Error(error.message)
  }
  return data as ProductImage
}

/** Remove the record first (so the photo disappears at once), then its files. */
export async function deleteProductPhoto(supabase: Supabase, img: ProductImage) {
  const { error } = await supabase.from('product_images').delete().eq('id', img.id)
  if (error) throw new Error(error.message)
  await supabase.storage.from(PRODUCT_IMAGE_BUCKET).remove([img.storage_path, ...(img.thumb_path ? [img.thumb_path] : [])])
}

/** Signed links for private files, keyed by path. Missing files are skipped. */
export async function signPhotoPaths(supabase: Supabase, paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))]
  if (!unique.length) return {}
  const { data } = await supabase.storage.from(PRODUCT_IMAGE_BUCKET).createSignedUrls(unique, LINK_SECONDS)
  const out: Record<string, string> = {}
  for (const row of data ?? []) if (row.path && row.signedUrl) out[row.path] = row.signedUrl
  return out
}
