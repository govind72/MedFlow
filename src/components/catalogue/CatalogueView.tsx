'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { MapPin, MessageCircle, Phone, Pill, Search, X } from 'lucide-react'
import { type ListField, type PublicCatalogue, type PublicItem, FIELD_HEADING } from '@/lib/catalogue'

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
const rupees = (n: number | null | undefined) => (n == null ? null : inr.format(Number(n)))
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

/** wa.me wants the number with country code and digits only. */
function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '')
  return d.length === 10 ? `91${d}` : d
}

const NUMERIC: ListField[] = ['mrp', 'rate', 'discount', 'moq', 'gst']

/** Text for one field of a product, or null when it's empty. */
function valueOf(item: PublicItem, key: ListField): string | null {
  switch (key) {
    case 'mrp': return rupees(item.mrp)
    case 'rate': return rupees(item.rate)
    case 'discount': return item.discount && item.discount > 0 ? `${Math.round(Number(item.discount))}% off MRP` : null
    case 'moq': return item.moq && item.moq > 1 ? `${item.moq} units` : item.moq === 1 ? '1 unit' : null
    case 'gst': return item.gst != null ? `${Number(item.gst)}%` : null
    case 'photo': return null
    default: return (item[key] as string | null) || null
  }
}

function Thumb({ item, size }: { item: PublicItem; size: number }) {
  if (item.thumb_url) {
    // Signed storage links change every visit, so a plain img is simpler than next/image here.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={item.thumb_url} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-lg object-cover" style={{ width: size, height: size, border: '1px solid var(--border-color)' }} />
  }
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-lg" style={{ width: size, height: size, background: 'var(--teal-50)', color: 'var(--teal-500)' }}>
      <Pill size={Math.round(size * 0.45)} />
    </span>
  )
}

/** The client's view of a shared product list: grouped table, search, and a details window per product. */
export function CatalogueView({ list }: { list: PublicCatalogue }) {
  const [q, setQ] = useState('')
  const [section, setSection] = useState<string>('all')
  const [open, setOpen] = useState<PublicItem | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  const columns = list.columns.filter(c => c !== 'photo')
  const showPhoto = list.columns.includes('photo')
  const groups = useMemo(() => {
    const known = new Set(list.sections.map(s => s.id))
    const all = [
      ...list.sections.map(s => ({ id: s.id, name: s.name, items: list.items.filter(i => i.section_id === s.id) })),
      { id: 'other', name: list.sections.length ? 'Other products' : 'Products', items: list.items.filter(i => !i.section_id || !known.has(i.section_id)) },
    ]
    return all.filter(g => g.items.length)
  }, [list])

  const term = q.trim().toLowerCase()
  const shown = groups
    .filter(g => section === 'all' || g.id === section)
    .map(g => ({ ...g, items: term ? g.items.filter(i => [i.name, i.salt, i.company].some(v => v?.toLowerCase().includes(term))) : g.items }))
    .filter(g => g.items.length)
  const shownCount = shown.reduce((s, g) => s + g.items.length, 0)

  useEffect(() => {
    const d = dialogRef.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const phone = list.business.phone
  const wa = list.whatsapp ? waNumber(list.whatsapp) : null
  const orderLink = (i: PublicItem) => wa && `https://wa.me/${wa}?text=${encodeURIComponent(`Hello, I would like to order ${i.name}${i.pack_size ? ` (${i.pack_size})` : ''}.`)}`
  const place = [list.business.city, list.business.state].filter(Boolean).join(', ')
  const colCount = 1 + (showPhoto ? 1 : 0) + columns.length

  return (
    <div className="min-h-dvh" style={{ background: 'var(--bg-subtle)' }}>
      {/* Letterhead */}
      <header style={{ background: 'var(--primary-dark)', color: '#fff' }}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4 px-4 pb-16 pt-8 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            {list.business.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={list.business.logo_url} alt="" className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain p-1" />
            )}
            <div className="min-w-0">
              <p className="text-[28px] font-bold leading-tight sm:text-[34px]">{list.business.name}</p>
              {place && <p className="mt-1 flex items-center gap-1.5 text-[14px] opacity-85"><MapPin size={14} aria-hidden="true" />{place}</p>}
            </div>
          </div>
          {(phone || wa) && (
            <div className="flex flex-wrap gap-2">
              {phone && (
                <a href={`tel:${phone}`} className="inline-flex h-11 items-center gap-2 rounded-xl px-4 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" style={{ border: '1.5px solid rgba(255,255,255,0.55)' }}>
                  <Phone size={16} aria-hidden="true" />{phone}
                </a>
              )}
              {wa && (
                <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-4 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" style={{ color: 'var(--primary-dark)' }}>
                  <MessageCircle size={16} aria-hidden="true" />WhatsApp
                </a>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto -mt-10 max-w-6xl px-3 pb-16 sm:px-6">
        <section className="overflow-clip rounded-2xl shadow-sm" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }} aria-labelledby="list-title">
          <div className="px-5 pb-4 pt-5 sm:px-6">
            <h1 id="list-title" className="text-[22px] font-bold" style={{ color: 'var(--text-primary)' }}>{list.title}</h1>
            <p className="mt-0.5 text-[13px]" style={{ color: 'var(--text-muted)' }}>{list.items.length} {list.items.length === 1 ? 'product' : 'products'}, updated {fmtDay(list.updated_at)}</p>
            {list.intro && <p className="mt-3 max-w-3xl whitespace-pre-line text-[14.5px]" style={{ color: 'var(--text-secondary)' }}>{list.intro}</p>}
          </div>

          {/* Search and categories */}
          <div className="sticky top-0 z-10 grid gap-3 px-5 py-3 sm:px-6" style={{ background: 'var(--bg-card)', borderTop: '1px solid var(--border-color)', borderBottom: '1px solid var(--border-color)' }}>
            <div className="relative max-w-md">
              <Search size={16} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <label htmlFor="list-search" className="sr-only">Search products</label>
              <input id="list-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search medicine, salt or company" className="form-input" style={{ paddingLeft: 38, height: 44 }} />
            </div>
            {groups.length > 1 && (
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Categories">
                {[{ id: 'all', name: 'All', count: list.items.length }, ...groups.map(g => ({ id: g.id, name: g.name, count: g.items.length }))].map(c => {
                  const on = section === c.id
                  return (
                    <button key={c.id} type="button" aria-pressed={on} onClick={() => setSection(c.id)}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                      style={{ background: on ? 'var(--teal-500)' : 'var(--bg-card)', color: on ? '#fff' : 'var(--text-secondary)', border: `1px solid ${on ? 'var(--teal-500)' : 'var(--border-color)'}` }}>
                      {c.name}<span className="tabular-nums" style={{ opacity: 0.75 }}>{c.count}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {shownCount === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{list.items.length ? `Nothing matches “${q}”` : 'No products in this list yet'}</p>
              {list.items.length > 0 && <button type="button" className="product-link mt-2 text-[14px] font-semibold" onClick={() => { setQ(''); setSection('all') }}>Show all products</button>}
            </div>
          ) : (
            <>
              {/* Phones: one row per product */}
              <div className="md:hidden">
                {shown.map(g => (
                  <section key={g.id} aria-label={g.name}>
                    {groups.length > 1 && <h2 className="px-5 py-2 text-[13px] font-bold" style={{ background: 'var(--teal-50)', color: 'var(--primary-dark)' }}>{g.name} <span className="font-medium opacity-70">{g.items.length}</span></h2>}
                    <ul>
                      {g.items.map(i => {
                        const sub = columns.filter(c => !NUMERIC.includes(c)).map(c => valueOf(i, c)).filter(Boolean).join(', ')
                        return (
                          <li key={i.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                            <button type="button" onClick={() => setOpen(i)} className="flex w-full items-center gap-3 px-5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40">
                              {showPhoto && <Thumb item={i} size={44} />}
                              <span className="min-w-0 flex-1">
                                <span className="block text-[15px] font-semibold" style={{ color: 'var(--teal-500)' }}>{i.name}</span>
                                {sub && <span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{sub}</span>}
                              </span>
                              <span className="shrink-0 text-right">
                                {columns.includes('rate') && i.rate != null && <span className="block text-[15px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{rupees(i.rate)}</span>}
                                {columns.includes('mrp') && i.mrp != null && <span className="block text-[12px] tabular-nums" style={{ color: 'var(--text-muted)' }}>MRP {rupees(i.mrp)}</span>}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                ))}
              </div>

              {/* Larger screens: the table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse">
                  <caption className="sr-only">{list.title}. Select a product name for its details.</caption>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                      {showPhoto && <th scope="col" className="micro-label w-14 py-2.5 pl-6 text-left"><span className="sr-only">Photo</span></th>}
                      <th scope="col" className={`micro-label px-3 py-2.5 text-left ${showPhoto ? '' : 'pl-6'}`}>Product</th>
                      {columns.map((c, k) => (
                        <th key={c} scope="col" className={`micro-label px-3 py-2.5 ${NUMERIC.includes(c) ? 'text-right' : 'text-left'} ${k === columns.length - 1 ? 'pr-6' : ''}`}>{FIELD_HEADING[c]}</th>
                      ))}
                    </tr>
                  </thead>
                  {shown.map(g => (
                    <tbody key={g.id}>
                      {groups.length > 1 && (
                        <tr>
                          <th scope="colgroup" colSpan={colCount} className="px-6 py-2 text-left text-[13px] font-bold" style={{ background: 'var(--teal-50)', color: 'var(--primary-dark)', borderBottom: '1px solid var(--border-color)' }}>
                            {g.name} <span className="font-medium opacity-70">{g.items.length}</span>
                          </th>
                        </tr>
                      )}
                      {g.items.map(i => (
                        <tr key={i.id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                          {showPhoto && <td className="py-2 pl-6"><Thumb item={i} size={40} /></td>}
                          <th scope="row" className={`px-3 py-2.5 text-left font-normal ${showPhoto ? '' : 'pl-6'}`}>
                            <button type="button" className="product-link text-left text-[14.5px] font-semibold" onClick={() => setOpen(i)} aria-haspopup="dialog">{i.name}</button>
                          </th>
                          {columns.map((c, k) => {
                            const v = valueOf(i, c)
                            return (
                              <td key={c} className={`px-3 py-2.5 text-[13.5px] ${NUMERIC.includes(c) ? 'whitespace-nowrap text-right tabular-nums' : ''} ${k === columns.length - 1 ? 'pr-6' : ''} ${c === 'description' ? 'max-w-[280px] truncate' : ''}`}
                                style={{ color: c === 'rate' ? 'var(--text-primary)' : c === 'discount' && v ? 'var(--success-text)' : 'var(--text-secondary)', fontWeight: c === 'rate' ? 700 : c === 'discount' ? 600 : 400 }}>
                                {v ?? <span style={{ color: 'var(--text-muted)' }}>—</span>}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>
            </>
          )}
          {term && shownCount > 0 && <p className="px-6 py-3 text-[12.5px]" style={{ color: 'var(--text-muted)' }} role="status">{shownCount} of {list.items.length} products shown</p>}
        </section>

        <p className="mt-6 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Rates can change. Please confirm with {list.business.name} when you order.</p>
      </main>

      {/* Product details */}
      <dialog ref={dialogRef} onClose={() => setOpen(null)} onClick={e => { if (e.target === e.currentTarget) setOpen(null) }}
        aria-labelledby="product-title" className="m-auto w-[min(560px,calc(100vw-24px))] rounded-2xl p-0 shadow-2xl backdrop:bg-black/45" style={{ background: 'var(--bg-card)', color: 'var(--text-primary)' }}>
        {open && (
          <div>
            <div className="flex items-start gap-4 p-5" style={{ borderBottom: '1px solid var(--border-color)' }}>
              {list.details.includes('photo') && !open.image_url && <Thumb item={open} size={56} />}
              <div className="min-w-0 flex-1">
                <h2 id="product-title" className="text-[20px] font-bold leading-snug">{open.name}</h2>
                {list.details.includes('salt') && open.salt && <p className="mt-0.5 text-[14px]" style={{ color: 'var(--text-secondary)' }}>{open.salt}</p>}
                <p className="mt-0.5 text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  {[list.details.includes('company') ? open.company : null, list.details.includes('pack_size') ? open.pack_size : null].filter(Boolean).join(', ')}
                </p>
              </div>
              <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="row-icon-btn shrink-0" style={{ width: 36, height: 36 }}><X size={18} aria-hidden="true" /></button>
            </div>

            {list.details.includes('photo') && open.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={open.image_url} alt={open.name} className="block max-h-[300px] w-full object-contain" style={{ background: 'var(--bg-subtle)' }} />
            )}

            <div className="grid gap-4 p-5">
              {(list.details.includes('rate') || list.details.includes('mrp')) && (open.rate != null || open.mrp != null) && (
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  {list.details.includes('rate') && open.rate != null && <span className="text-[30px] font-bold leading-none tabular-nums">{rupees(open.rate)}</span>}
                  {list.details.includes('mrp') && open.mrp != null && <span className="text-[14px] tabular-nums" style={{ color: 'var(--text-muted)' }}>MRP {rupees(open.mrp)}</span>}
                  {list.details.includes('discount') && valueOf(open, 'discount') && (
                    <span className="rounded-full px-2.5 py-0.5 text-[12.5px] font-bold" style={{ background: 'var(--success-bg)', color: 'var(--success-text)' }}>{valueOf(open, 'discount')}</span>
                  )}
                </div>
              )}

              {(() => {
                const facts = (['category', 'moq', 'gst'] as ListField[]).filter(k => list.details.includes(k)).map(k => ({ k, v: valueOf(open, k) })).filter(f => f.v)
                return facts.length > 0 && (
                  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {facts.map(f => (
                      <div key={f.k} className="rounded-xl px-3 py-2.5" style={{ background: 'var(--bg-subtle)' }}>
                        <dt className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{FIELD_HEADING[f.k]}</dt>
                        <dd className="text-[14px] font-semibold">{f.v}</dd>
                      </div>
                    ))}
                  </dl>
                )
              })()}

              {list.details.includes('description') && open.description && <p className="whitespace-pre-line text-[14px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{open.description}</p>}

              {(wa || phone) && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {wa && <a href={orderLink(open)!} target="_blank" rel="noopener noreferrer" className="btn-primary"><MessageCircle size={16} aria-hidden="true" />Order on WhatsApp</a>}
                  {phone && <a href={`tel:${phone}`} className="btn-outline"><Phone size={16} aria-hidden="true" />Call {phone}</a>}
                </div>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  )
}
