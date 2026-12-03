import { Pill, Building2, Stethoscope, HeartPulse, Warehouse, ShieldPlus, Store, type LucideIcon } from 'lucide-react'

const TYPE_ICONS: Record<string, LucideIcon> = {
  Pharmacy: Pill,
  Hospital: Building2,
  Clinic: Stethoscope,
  Rehab: HeartPulse,
  Wholesaler: Warehouse,
  'De-Addiction': ShieldPlus,
}

/** Icon for a customer type code; types added in Settings get a generic shop icon. */
export function customerTypeIcon(code: string): LucideIcon {
  return TYPE_ICONS[code] ?? Store
}
