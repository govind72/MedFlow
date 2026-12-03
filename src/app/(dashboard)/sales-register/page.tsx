'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { BookText, FileSpreadsheet, IndianRupee, Landmark, Receipt, AlertTriangle, Printer, Layers } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { KpiCard } from '@/components/dashboard/KpiCard'
import { ListCard } from '@/components/shared/ListCard'
import { EmptyState } from '@/components/shared/EmptyState'
import { SearchBar } from '@/components/shared/SearchBar'
import { ListPagination } from '@/components/ui/list-pagination'
import { createClient } from '@/lib/supabase/client'
import { useBusinessContext } from '@/contexts/BusinessContext'
import { fmtDate, fyStart, money, round2, toNumbers, todayIso } from '@/lib/accounts'
import { monthEnd, monthStart, shiftMonth } from '@/lib/staff'
import { downloadCsv } from '@/lib/export/csv'

interface RegisterRow {
  order_id: string; bill_number: string | null; order_date: string; has_items: boolean; is_interstate: boolean
  customer_id: string; customer_name: string; customer_gstin: string | null; customer_state: string | null; staff_name: string | null
  taxable_amount: number; cgst: number; sgst: number; igst: number; gst_amount: number; round_off: number; total_amount: number
}
interface ItemRow { order_id: string; hsn_code: string | null; gst_pct: number; quantity: number; free_qty: number; taxable_amount: number; gst_amount: number; is_interstate: boolean }

type Preset = 'this_month' | 'last_month' | 'this_quarter' | 'this_fy' | 'custom'
const PRESETS: { id: Preset; label: string }[] = [
  { id: 'this_month', label: 'This month' }, { id: 'last_month', label: 'Last month' },
  { id: 'this_quarter', label: 'This quarter' }, { id: 'this_fy', label: 'This financial year' }, { id: 'custom', label: 'Custom dates' },
]

function range(p: Preset): [string, string] {
  const today = todayIso()
  const m = monthStart(today)
  switch (p) {
    case 'last_month': { const s = shiftMonth(m, -1); return [s, monthEnd(s)] }
    case 'this_quarter': {
      // Indian quarters: Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar.
      const mo = Number(today.slice(5, 7))
      const startMo = mo >= 4 ? mo - ((mo - 4) % 3) : 1
      return [`${today.slice(0, 4)}-${String(startMo).padStart(2, '0')}-01`, today]
    }
    case 'this_fy': return [fyStart(today), today]
    default: return [m, today]
  }
}

const REG_NUM: (keyof RegisterRow)[] = ['taxable_amount', 'cgst', 'sgst', 'igst', 'gst_amount', 'round_off', 'total_amount']
const ITEM_NUM: (keyof ItemRow)[] = ['gst_pct', 'quantity', 'free_qty', 'taxable_amount', 'gst_amount']

/** Every bill in a period with taxable value and GST, plus the HSN summary for GSTR-1. */
export default function SalesRegisterPage() {
  const { businessId } = useBusinessContext()
  const [preset, setPreset] = useState<Preset>('this_month')
  const [[from, to], setRange] = useState<[string, string]>(range('this_month'))
  const [view, setView] = useState<'bills' | 'hsn'>('bills')
  const [rows, setRows] = useState<RegisterRow[]>([])
  const [items, setItems] = useState<ItemRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)

  const load = useCallback(async () => {
    setLoading(true)
    const sb = createClient()
    const [r, i] = await Promise.all([
      sb.from('v_sales_register').select('*').eq('business_id', businessId).gte('order_date', from).lte('order_date', to).order('order_date').order('bill_number'),
      sb.from('v_sales_items').select('order_id, hsn_code, gst_pct, quantity, free_qty, taxable_amount, gst_amount, is_interstate').eq('business_id', businessId).gte('order_date', from).lte('order_date', to),
    ])
    const err = r.error ?? i.error
    setError(err ? (/does not exist|schema cache/i.test(err.message) ? 'The sales register isn’t set up yet. Run the staff and invoices database update first.' : err.message) : null)
    setRows(((r.data ?? []) as RegisterRow[]).map(x => toNumbers(x, REG_NUM)))
    setItems(((i.data ?? []) as ItemRow[]).map(x => toNumbers(x, ITEM_NUM)))
    setLoading(false)
  }, [businessId, from, to])
  useEffect(() => { Promise.resolve().then(load) }, [load])

  function choose(p: Preset) {
    setPreset(p)
    if (p !== 'custom') setRange(range(p))
    setPage(1)
  }

  const totals = useMemo(() => {
    const t = { bills: rows.length, taxable: 0, cgst: 0, sgst: 0, igst: 0, gst: 0, total: 0, noGst: 0, b2b: 0 }
    for (const r of rows) {
      t.taxable += r.taxable_amount; t.cgst += r.cgst; t.sgst += r.sgst; t.igst += r.igst; t.gst += r.gst_amount; t.total += r.total_amount
      if (!r.has_items) t.noGst++
      if (r.customer_gstin) t.b2b++
    }
    return { ...t, taxable: round2(t.taxable), cgst: round2(t.cgst), sgst: round2(t.sgst), igst: round2(t.igst), gst: round2(t.gst), total: round2(t.total) }
  }, [rows])

  const hsn = useMemo(() => {
    const m = new Map<string, { hsn: string; rate: number; qty: number; taxable: number; cgst: number; sgst: number; igst: number }>()
    for (const i of items) {
      const k = `${i.hsn_code ?? ''}|${i.gst_pct}`
      const r = m.get(k) ?? { hsn: i.hsn_code ?? '', rate: i.gst_pct, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0 }
      r.qty += i.quantity + i.free_qty
      r.taxable = round2(r.taxable + i.taxable_amount)
      if (i.is_interstate) r.igst = round2(r.igst + i.gst_amount)
      else { const half = round2(i.gst_amount / 2); r.cgst = round2(r.cgst + half); r.sgst = round2(r.sgst + i.gst_amount - half) }
      m.set(k, r)
    }
    return [...m.values()].sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate)
  }, [items])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return term ? rows.filter(r => r.customer_name.toLowerCase().includes(term) || (r.bill_number ?? '').toLowerCase().includes(term) || (r.customer_gstin ?? '').toLowerCase().includes(term)) : rows
  }, [rows, q])
  const shown = filtered.slice((page - 1) * pageSize, page * pageSize)

  function exportCsv() {
    if (view === 'hsn') {
      downloadCsv(`HSN summary ${from} to ${to}.csv`, ['HSN', 'GST %', 'Total quantity', 'Taxable value', 'IGST', 'CGST', 'SGST', 'Total tax'],
        hsn.map(h => [h.hsn || 'Not set', h.rate, h.qty, h.taxable.toFixed(2), h.igst.toFixed(2), h.cgst.toFixed(2), h.sgst.toFixed(2), round2(h.igst + h.cgst + h.sgst).toFixed(2)]))
      return
    }
    downloadCsv(`Sales register ${from} to ${to}.csv`,
      ['Invoice date', 'Invoice no', 'Customer', 'GSTIN', 'Type', 'Place of supply', 'MR', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Round off', 'Invoice value', 'GST details'],
      filtered.map(r => [r.order_date, r.bill_number ?? '', r.customer_name, r.customer_gstin ?? '', r.customer_gstin ? 'B2B' : 'B2C', r.customer_state ?? '', r.staff_name ?? '',
        r.taxable_amount.toFixed(2), r.cgst.toFixed(2), r.sgst.toFixed(2), r.igst.toFixed(2), r.round_off.toFixed(2), r.total_amount.toFixed(2), r.has_items ? 'From lines' : 'Total only, no GST recorded']))
  }

  const th = 'micro-label px-3 py-2.5 text-right whitespace-nowrap'
  const td = 'px-3 py-2.5 text-right text-[13.5px] tabular-nums whitespace-nowrap'

  return (
    <div className="page-fade max-w-7xl 2xl:max-w-[1600px] mx-auto space-y-6 pb-20">
      <PageHeader icon={BookText} title="Sales Register" subtitle="Bills with taxable value and GST, and the HSN summary for your GST return"
        actions={<button type="button" className="btn-outline" onClick={exportCsv} disabled={loading || (view === 'bills' ? !filtered.length : !hsn.length)}><FileSpreadsheet size={16} aria-hidden="true" />Excel</button>} />

      {/* Period */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="register-period" className="micro-label block mb-1">Period</label>
          <select id="register-period" className="form-input" style={{ width: 'auto', height: 40 }} value={preset} onChange={e => choose(e.target.value as Preset)}>
            {PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="register-from" className="micro-label block mb-1">From</label>
          <input id="register-from" type="date" className="form-input" style={{ width: 'auto', height: 40 }} value={from} max={to} onChange={e => { setPreset('custom'); setRange([e.target.value, to]); setPage(1) }} />
        </div>
        <div>
          <label htmlFor="register-to" className="micro-label block mb-1">To</label>
          <input id="register-to" type="date" className="form-input" style={{ width: 'auto', height: 40 }} value={to} min={from} max={todayIso()} onChange={e => { setPreset('custom'); setRange([from, e.target.value]); setPage(1) }} />
        </div>
        <p className="pb-2.5 text-[13px]" style={{ color: 'var(--text-muted)' }}>{fmtDate(from)} to {fmtDate(to)}</p>
      </div>

      <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Bills" value={String(totals.bills)} subtitle={`${totals.b2b} to GST-registered customers`} icon={<Receipt size={18} />} loading={loading} />
        <KpiCard title="Taxable value" value={money(totals.taxable)} subtitle="Before GST" icon={<IndianRupee size={18} />} accent="var(--info)" accentBg="var(--info-bg)" loading={loading} />
        <KpiCard title="GST" value={money(totals.gst)} subtitle={`CGST ${money(totals.cgst)} · SGST ${money(totals.sgst)} · IGST ${money(totals.igst)}`} icon={<Landmark size={18} />} accent="var(--warning)" accentBg="var(--warning-bg)" loading={loading} />
        <KpiCard title="Invoice value" value={money(totals.total)} subtitle="Including GST and round off" icon={<BookText size={18} />} accent="var(--success)" accentBg="var(--success-bg)" loading={loading} />
      </div>

      {!loading && totals.noGst > 0 && (
        <p className="flex gap-2.5 rounded-xl px-4 py-3 text-[13px]" style={{ background: 'var(--warning-bg)', color: 'var(--warning-text)' }}>
          <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
          <span>{totals.noGst} {totals.noGst === 1 ? 'bill was' : 'bills were'} saved with a total only, so {totals.noGst === 1 ? 'its' : 'their'} GST isn’t recorded. The register counts the full amount as taxable value. Use New Invoice for bills with medicines and GST.</span>
        </p>
      )}

      {error && <p role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}>{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Register view" className="flex rounded-xl overflow-hidden" style={{ border: '1px solid var(--border-color)', height: 44 }}>
          {([['bills', 'Bills', Receipt], ['hsn', 'HSN summary', Layers]] as const).map(([id, label, Icon]) => (
            <button key={id} id={`register-tab-${id}`} type="button" role="tab" aria-selected={view === id} aria-controls="register-panel" onClick={() => setView(id)}
              className="flex items-center gap-2 px-4 text-[14px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              style={{ background: view === id ? 'var(--teal-500)' : 'var(--bg-card)', color: view === id ? '#fff' : 'var(--text-secondary)' }}>
              <Icon size={16} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
        {view === 'bills' && <SearchBar id="register-search" className="flex-1 min-w-[260px]" value={q} onChange={v => { setQ(v); setPage(1) }} label="Search bills" placeholder="Search customer, bill number or GSTIN" />}
      </div>

      <div id="register-panel" role="tabpanel" aria-labelledby={`register-tab-${view}`} className="space-y-6">
      {view === 'bills' ? (
        <>
          <ListCard icon={Receipt} title="Bills" count={`${filtered.length} ${filtered.length === 1 ? 'bill' : 'bills'}`}>
            {loading ? <div className="grid gap-2 p-5">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 44 }} />)}</div>
              : filtered.length === 0 ? <EmptyState icon={BookText} title={rows.length ? 'No bills match' : 'No bills in this period'} description={rows.length ? 'Try another search.' : 'Pick another period, or make a bill from Orders.'} />
              : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse" style={{ minWidth: 1080 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                        <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">Bill</th>
                        <th scope="col" className="micro-label px-3 py-2.5 text-left">Customer</th>
                        <th scope="col" className={th}>Taxable</th>
                        <th scope="col" className={th}>CGST</th>
                        <th scope="col" className={th}>SGST</th>
                        <th scope="col" className={th}>IGST</th>
                        <th scope="col" className={th}>Round off</th>
                        <th scope="col" className={`${th} pr-5`}>Invoice value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map(r => (
                        <tr key={r.order_id} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td className="pl-5 pr-3 py-2.5 whitespace-nowrap">
                            {r.has_items
                              ? <Link href={`/print/invoice/${r.order_id}`} target="_blank" className="product-link font-mono font-semibold text-[13.5px] inline-flex items-center gap-1.5">{r.bill_number ?? '—'}<Printer size={13} aria-hidden="true" /><span className="sr-only">(print invoice)</span></Link>
                              : <span className="font-mono text-[13.5px]">{r.bill_number ?? '—'}</span>}
                            <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{fmtDate(r.order_date)}</div>
                          </td>
                          <td className="px-3 py-2.5 max-w-[280px]">
                            <Link href={`/customers/${r.customer_id}`} className="product-link font-semibold text-[14px] truncate block">{r.customer_name}</Link>
                            <div className="text-[12px] flex flex-wrap gap-x-2" style={{ color: 'var(--text-muted)' }}>
                              <span className="font-semibold" style={{ color: r.customer_gstin ? 'var(--info-text)' : 'var(--text-muted)' }}>{r.customer_gstin ? 'B2B' : 'B2C'}</span>
                              {r.customer_gstin && <span className="font-mono">{r.customer_gstin}</span>}
                              {!r.has_items && <span style={{ color: 'var(--warning-text)' }}>· Total only</span>}
                            </div>
                          </td>
                          <td className={td}>{money(r.taxable_amount)}</td>
                          <td className={td} style={{ color: r.cgst ? undefined : 'var(--text-muted)' }}>{r.cgst ? money(r.cgst) : '—'}</td>
                          <td className={td} style={{ color: r.sgst ? undefined : 'var(--text-muted)' }}>{r.sgst ? money(r.sgst) : '—'}</td>
                          <td className={td} style={{ color: r.igst ? undefined : 'var(--text-muted)' }}>{r.igst ? money(r.igst) : '—'}</td>
                          <td className={td} style={{ color: r.round_off ? undefined : 'var(--text-muted)' }}>{r.round_off ? money(r.round_off) : '—'}</td>
                          <td className={`${td} pr-5 font-bold`}>{money(r.total_amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: 'var(--bg-subtle)' }}>
                        <th scope="row" colSpan={2} className="pl-5 pr-3 py-2.5 text-left text-[13px] font-bold">Total for {filtered.length} {filtered.length === 1 ? 'bill' : 'bills'}</th>
                        <td className={`${td} font-bold`}>{money(filtered.reduce((s, r) => s + r.taxable_amount, 0))}</td>
                        <td className={`${td} font-bold`}>{money(filtered.reduce((s, r) => s + r.cgst, 0))}</td>
                        <td className={`${td} font-bold`}>{money(filtered.reduce((s, r) => s + r.sgst, 0))}</td>
                        <td className={`${td} font-bold`}>{money(filtered.reduce((s, r) => s + r.igst, 0))}</td>
                        <td className={`${td} font-bold`}>{money(filtered.reduce((s, r) => s + r.round_off, 0))}</td>
                        <td className={`${td} pr-5 font-extrabold`}>{money(filtered.reduce((s, r) => s + r.total_amount, 0))}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
          </ListCard>
          <ListPagination page={page} pageSize={pageSize} total={filtered.length} noun="bills" onPage={setPage} onPageSize={s => { setPageSize(s); setPage(1) }} />
        </>
      ) : (
        <ListCard icon={Layers} title="HSN summary" count={`${hsn.length} ${hsn.length === 1 ? 'row' : 'rows'}`}>
          {loading ? <div className="grid gap-2 p-5">{[0, 1, 2].map(i => <div key={i} className="skeleton rounded-lg" style={{ height: 44 }} />)}</div>
            : hsn.length === 0 ? <EmptyState icon={Layers} title="No invoice lines in this period" description="The HSN summary comes from bills made with New Invoice, which record each medicine." />
            : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse" style={{ minWidth: 820 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
                      <th scope="col" className="micro-label pl-5 pr-3 py-2.5 text-left">HSN</th>
                      <th scope="col" className={th}>GST %</th>
                      <th scope="col" className={th}>Quantity</th>
                      <th scope="col" className={th}>Taxable</th>
                      <th scope="col" className={th}>IGST</th>
                      <th scope="col" className={th}>CGST</th>
                      <th scope="col" className={th}>SGST</th>
                      <th scope="col" className={`${th} pr-5`}>Total tax</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hsn.map(h => (
                      <tr key={`${h.hsn}-${h.rate}`} className="product-row" style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td className="pl-5 pr-3 py-2.5 font-mono text-[13.5px]">{h.hsn || <span className="font-sans" style={{ color: 'var(--warning-text)' }}>HSN not set</span>}</td>
                        <td className={td}>{h.rate}%</td>
                        <td className={td}>{h.qty}</td>
                        <td className={td}>{money(h.taxable)}</td>
                        <td className={td}>{h.igst ? money(h.igst) : '—'}</td>
                        <td className={td}>{h.cgst ? money(h.cgst) : '—'}</td>
                        <td className={td}>{h.sgst ? money(h.sgst) : '—'}</td>
                        <td className={`${td} pr-5 font-bold`}>{money(round2(h.igst + h.cgst + h.sgst))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </ListCard>
      )}
      </div>
    </div>
  )
}
