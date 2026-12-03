'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ImagePlus, Loader2, Star, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import type { ProductImage } from '@/lib/types/database'
import { checkPhoto, deleteProductPhoto, signPhotoPaths, uploadProductPhoto } from '@/lib/productImages'
import { ProductThumb } from '@/components/products/ProductThumb'

const MAX_PHOTOS = 12

/** Photos of one product: a large view, a strip of thumbnails, upload, make main, delete. */
export function ProductGallery({ productId, productName, category }: { productId: string; productName: string; category: string }) {
  const { businessId } = useBusinessContext()
  const [images, setImages] = useState<ProductImage[]>([])
  const [links, setLinks] = useState<Record<string, string>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(true) // false before migration 0004
  const [uploading, setUploading] = useState(0)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const sign = useCallback(async (imgs: ProductImage[]) => {
    const fresh = await signPhotoPaths(createClient(), imgs.flatMap(i => [i.storage_path, i.thumb_path ?? '']))
    setLinks(prev => ({ ...prev, ...fresh }))
  }, [])

  const load = useCallback(async () => {
    const { data, error } = await createClient().from('product_images').select('*').eq('product_id', productId).order('sort_order').order('created_at')
    if (error) { setReady(false); setLoading(false); return }
    const imgs = (data ?? []) as ProductImage[]
    setImages(imgs)
    setSelectedId(cur => (cur && imgs.some(i => i.id === cur)) ? cur : (imgs.find(i => i.is_primary) ?? imgs[0])?.id ?? null)
    await sign(imgs)
    setLoading(false)
  }, [productId, sign])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  const selected = images.find(i => i.id === selectedId) ?? null
  const full = selected ? links[selected.storage_path] : undefined

  async function addFiles(list: FileList | File[]) {
    const files = Array.from(list)
    if (!files.length) return
    const room = MAX_PHOTOS - images.length
    if (room <= 0) { toast.error(`A product can have up to ${MAX_PHOTOS} photos`); return }
    const bad = files.map(checkPhoto).filter(Boolean) as string[]
    bad.forEach(msg => toast.error(msg))
    const ok = files.filter(f => !checkPhoto(f)).slice(0, room)
    if (files.length - bad.length > room) toast.error(`Only ${room} more photo${room === 1 ? '' : 's'} fit on this product`)
    if (!ok.length) return
    setUploading(ok.length)
    const supabase = createClient()
    let next = Math.max(-1, ...images.map(i => i.sort_order)) + 1
    let added = 0
    for (const file of ok) {
      try {
        const img = await uploadProductPhoto(supabase, businessId, productId, file, next++)
        added++
        await sign([img])
        setImages(prev => [...prev, img])
        setSelectedId(cur => cur ?? img.id)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `Could not upload ${file.name}`)
      }
      setUploading(n => n - 1)
    }
    if (added) {
      toast.success(added === 1 ? 'Photo added' : `${added} photos added`)
      await load() // picks up which one became the main photo
    }
  }

  async function makeMain(img: ProductImage) {
    setBusy(true)
    const { error } = await createClient().rpc('set_primary_product_image', { p_image_id: img.id })
    if (error) toast.error(error.message)
    else { toast.success('Main photo updated'); setImages(prev => prev.map(i => ({ ...i, is_primary: i.id === img.id }))) }
    setBusy(false)
  }

  async function remove(img: ProductImage) {
    setBusy(true)
    try {
      await deleteProductPhoto(createClient(), img)
      toast.success('Photo deleted')
      setConfirmDelete(false)
      setSelectedId(null)
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not delete the photo')
    }
    setBusy(false)
  }

  const dropProps = {
    onDragOver: (e: React.DragEvent) => { if (!ready) return; e.preventDefault(); setDragging(true) },
    onDragLeave: () => setDragging(false),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setDragging(false); if (ready) addFiles(e.dataTransfer.files) },
  }

  const picker = (
    <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" tabIndex={-1} aria-hidden="true"
      onChange={e => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
  )

  return (
    <div className="grid gap-3 min-w-0">
      {picker}
      {/* Large view */}
      <div {...dropProps} className="relative overflow-hidden flex items-center justify-center"
        style={{ aspectRatio: '1 / 1', borderRadius: 16, background: 'var(--bg-subtle)', border: `1px solid ${dragging ? 'var(--teal-500)' : 'var(--border-color)'}` }}>
        {loading ? (
          <div className="skeleton absolute inset-0" />
        ) : selected && full ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed Supabase link
          <img src={full} alt={`${productName}, photo ${images.indexOf(selected) + 1} of ${images.length}`} className="w-full h-full object-contain" style={{ background: '#fff' }} />
        ) : selected ? (
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--text-muted)' }} aria-label="Loading photo" />
        ) : (
          <div className="flex flex-col items-center gap-3 px-6 text-center">
            <ProductThumb category={category} size={88} rounded={24} />
            <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>No photos yet</p>
            {ready ? (
              <>
                <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Add the strip, box or label so your team can spot the right medicine.</p>
                <button type="button" className="btn-primary" onClick={() => inputRef.current?.click()} disabled={uploading > 0}>
                  {uploading > 0 ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={16} aria-hidden="true" />}
                  {uploading > 0 ? 'Uploading…' : 'Add Photos'}
                </button>
                <p className="text-[12px]" style={{ color: 'var(--text-muted)' }}>JPG, PNG or WebP. You can also drop files here.</p>
              </>
            ) : (
              <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Photos need the latest database update. Ask your admin to run migration 0004.</p>
            )}
          </div>
        )}

        {selected && (
          <div className="absolute left-3 right-3 top-3 flex items-start justify-between gap-2">
            {selected.is_primary ? (
              <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold" style={{ background: 'var(--teal-500)', color: '#fff' }}>
                <Star size={12} aria-hidden="true" fill="currentColor" /> Main photo
              </span>
            ) : (
              <button type="button" onClick={() => makeMain(selected)} disabled={busy}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold"
                style={{ background: 'rgba(255,255,255,0.94)', color: 'var(--text-primary)', border: '1px solid var(--border-color)' }}>
                <Star size={12} aria-hidden="true" /> Make main photo
              </button>
            )}
            <button type="button" onClick={() => setConfirmDelete(true)} disabled={busy} aria-label="Delete this photo" title="Delete this photo"
              className="row-icon-btn row-icon-btn--danger" style={{ background: 'rgba(255,255,255,0.94)', border: '1px solid var(--border-color)' }}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {selected && confirmDelete && (
          <div role="alertdialog" aria-label="Delete photo" className="absolute left-3 right-3 bottom-3 flex flex-wrap items-center gap-2 rounded-xl px-3.5 py-2.5"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--danger)', boxShadow: '0 8px 24px rgba(15,28,46,0.18)' }}>
            <p className="flex-1 min-w-[160px] text-[13px]" style={{ color: 'var(--text-primary)' }}>Delete this photo? This can&apos;t be undone.</p>
            <button type="button" className="form-popup-cancel rounded-lg px-3 py-1.5 text-[13px] font-medium" onClick={() => setConfirmDelete(false)} disabled={busy}>Cancel</button>
            <button type="button" className="rounded-lg px-3 py-1.5 text-[13px] font-semibold inline-flex items-center gap-1.5" style={{ background: 'var(--danger)', color: '#fff' }} onClick={() => remove(selected)} disabled={busy} autoFocus>
              {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}Delete
            </button>
          </div>
        )}
      </div>

      {/* Thumbnails and add tile */}
      {ready && (images.length > 0 || uploading > 0) && (
        <div className="flex flex-wrap gap-2" role="list" aria-label="Product photos">
          {images.map((img, i) => {
            const t = links[img.thumb_path ?? img.storage_path]
            return (
              <button key={img.id} type="button" role="listitem" onClick={() => { setSelectedId(img.id); setConfirmDelete(false) }}
                aria-current={img.id === selectedId} aria-label={`Show photo ${i + 1}${img.is_primary ? ' (main photo)' : ''}`}
                className="photo-thumb relative overflow-hidden shrink-0" style={{ width: 64, height: 64, borderRadius: 12, background: '#fff' }}>
                {t
                  // eslint-disable-next-line @next/next/no-img-element -- signed Supabase link
                  ? <img src={t} alt="" className="w-full h-full object-cover" />
                  : <span className="skeleton block w-full h-full" />}
                {img.is_primary && (
                  <span aria-hidden="true" className="absolute right-1 top-1 flex items-center justify-center rounded-full" style={{ width: 18, height: 18, background: 'var(--teal-500)', color: '#fff' }}>
                    <Star size={10} fill="currentColor" />
                  </span>
                )}
              </button>
            )
          })}
          {Array.from({ length: uploading }).map((_, i) => (
            <span key={`up-${i}`} className="flex items-center justify-center shrink-0" style={{ width: 64, height: 64, borderRadius: 12, background: 'var(--bg-subtle)' }}>
              <Loader2 size={18} className="animate-spin" style={{ color: 'var(--teal-500)' }} aria-label="Uploading photo" />
            </span>
          ))}
          {images.length + uploading < MAX_PHOTOS && (
            <button type="button" {...dropProps} onClick={() => inputRef.current?.click()} disabled={uploading > 0}
              className={`photo-add flex flex-col items-center justify-center gap-0.5 shrink-0 text-[11px] font-semibold${dragging ? ' is-dragging' : ''}`}
              style={{ width: 64, height: 64, borderRadius: 12 }} aria-label="Add photos">
              <ImagePlus size={18} aria-hidden="true" />
              Add
            </button>
          )}
        </div>
      )}
    </div>
  )
}
