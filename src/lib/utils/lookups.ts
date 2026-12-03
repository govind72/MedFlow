import type { LookupItem } from '@/lib/types/database'
import { CATEGORY_CONFIG, CUSTOMER_TYPE_CONFIG } from '@/lib/utils/format'

/** Display colours for a badge/tab, derived from one base colour. All hex, so `text + 'cc'` still works. */
export interface LookupDisplay {
  code: string
  label: string
  subtitle: string
  bg: string
  text: string
  dot: string
}

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) h = h.split('').map(c => c + c).join('')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

function mix(hex: string, withHex: string, amount: number): string {
  const a = parseHex(hex) ?? [107, 114, 128]
  const b = parseHex(withHex) ?? [255, 255, 255]
  const out = a.map((v, i) => Math.round(v * (1 - amount) + b[i] * amount))
  return '#' + out.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()
}

export function lookupColors(color: string) {
  const dot = parseHex(color) ? color : '#6B7280'
  return {
    dot,
    bg: mix(dot, '#FFFFFF', 0.86),
    text: mix(dot, '#000000', 0.45),
  }
}

export function toDisplay(item: Pick<LookupItem, 'code' | 'name' | 'description' | 'color'>): LookupDisplay {
  return {
    code: item.code,
    label: item.name,
    subtitle: item.description ?? '',
    ...lookupColors(item.color),
  }
}

/** Display for a code that isn't in the list (e.g. deleted, or tables not created yet). */
export function unknownDisplay(code: string): LookupDisplay {
  return { code, label: code || '—', subtitle: '', ...lookupColors('#6B7280') }
}

/** The built-in lists, used until the Settings tables exist in the database. */
export const DEFAULT_CATEGORIES: LookupItem[] = Object.entries(CATEGORY_CONFIG).map(([code, cfg], i) => ({
  id: `default-${code}`,
  business_id: '',
  code,
  name: cfg.label,
  description: cfg.subtitle,
  color: cfg.dot,
  sort_order: i + 1,
  is_active: true,
}))

export const DEFAULT_CUSTOMER_TYPES: LookupItem[] = Object.entries(CUSTOMER_TYPE_CONFIG).map(([code, cfg], i) => ({
  id: `default-${code}`,
  business_id: '',
  code,
  name: cfg.label,
  description: cfg.subtitle,
  color: cfg.dot,
  sort_order: i + 1,
  is_active: true,
}))

/** Turns a display name into a stable code, e.g. "Ayurvedic Medicine" → "AYURVEDIC_MEDICINE". */
export function makeCode(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30)
}
