// ─────────────────────────────────────────────────────────────────────────────
// MedFlow Database Types
// ─────────────────────────────────────────────────────────────────────────────

// ── Tables ────────────────────────────────────────────────────────────────────

export interface Business {
  id: string
  name: string
  slug: string
  logo_url: string | null
  owner_email: string
  phone: string | null
  address: string | null
  city: string | null
  state: string | null
  pincode: string | null
  gst_number: string | null
  drug_license_no: string | null
  /** The business's own WhatsApp number, shown in order messages. */
  whatsapp_number?: string | null
  /** The order message, editable in Settings; empty = the built-in message. */
  whatsapp_order_template?: string | null
  /** false = the customer ledger is final: nothing can be removed (Settings → Accounts). */
  ledger_edit_allowed?: boolean
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Profile {
  id: string
  business_id: string
  full_name: string
  role: 'owner' | 'admin' | 'staff'
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Product {
  id: string
  business_id: string
  /** Code of a row in product_categories (e.g. 'NRX', 'RX', or one added in Settings) */
  category: string
  product_name: string
  salt: string | null
  manufacturer: string | null
  company: string | null
  cost_price: number
  selling_price: number
  mrp: number
  discount_pct: number
  moq: number
  min_stock: number
  /** Added in migration 0004; missing before it runs. */
  pack_size?: string | null
  hsn_code?: string | null
  gst_pct?: number | null
  description?: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

/** A photo of a product (product_images). Files live in the private "product-images" bucket. */
export interface ProductImage {
  id: string
  business_id: string
  product_id: string
  storage_path: string
  thumb_path: string | null
  is_primary: boolean
  sort_order: number
  created_at: string
}

export interface Customer {
  id: string
  business_id: string
  /** Code of a row in customer_types (e.g. 'Pharmacy', or one added in Settings) */
  customer_type: string
  business_name: string
  incharge: string | null
  contact_person: string | null
  mobile: string
  other_mobile: string | null
  email: string | null
  gst_number: string | null
  drug_license_no: string | null
  state: string | null
  district: string | null
  city: string | null
  pincode: string | null
  full_address: string | null
  status: 'Active' | 'Inactive'
  /** Staff migration: the MR who looks after this customer, and an own commission %. */
  assigned_staff_id?: string | null
  commission_pct?: number | null
  /** WhatsApp number for order messages; empty = use mobile. */
  whatsapp_number?: string | null
  created_at: string
  updated_at: string
}

export interface CustomerSpecialPrice {
  id: string
  business_id: string
  customer_id: string
  product_id: string
  special_price: number
  moq: number
  created_at: string
  updated_at: string
}

export interface LogisticsCompany {
  id: string
  business_id?: string | null
  name: string
  contact_name?: string | null
  phone?: string | null
  tracking_url?: string | null
  sort_order?: number
  is_active: boolean
  created_at: string
}

/** A row of product_categories or customer_types (editable in Settings). */
export interface LookupItem {
  id: string
  business_id: string
  code: string
  name: string
  description: string | null
  color: string
  sort_order: number
  is_active: boolean
}

export interface Order {
  id: string
  business_id: string
  customer_id: string
  bill_number: string
  order_date: string
  logistics_company_id: string | null
  courier_details: string | null
  total_amount: number
  amount_received: number
  /** Cleared by credit notes (accounts migration). */
  amount_credited?: number
  /** The MR who held the customer when the bill was made (staff migration). */
  staff_id?: string | null
  /** The MR's commission on this bill: a % or a fixed ₹; empty = the usual rate. */
  commission_type?: 'percent' | 'amount' | null
  commission_value?: number | null
  logistics_service_id?: string | null
  whatsapp_sent_at?: string | null
  payment_status: 'Unpaid' | 'Partially Paid' | 'Paid'
  order_form_received: boolean
  signed_bill_received: boolean
  delivered: boolean
  bill_cleared: boolean
  order_status: 'Pending' | 'Completed'
  completed_at: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface OrderItem {
  id: string
  order_id: string
  business_id: string
  product_id: string
  product_name: string
  salt: string | null
  quantity: number
  unit_price: number
  mrp: number
  discount_pct: number
  line_total: number
  created_at: string
}

/** One settlement: part of a bill (or debit note) cleared by a receipt or a credit note. */
export interface Payment {
  id: string
  order_id: string | null
  debit_note_id?: string | null
  receipt_id?: string | null
  credit_note_id?: string | null
  business_id: string
  customer_id: string
  payment_type: 'Full' | 'Partial'
  amount: number
  payment_date: string
  notes: string | null
  recorded_by: string
  created_at: string
}

// ── Views ─────────────────────────────────────────────────────────────────────

export interface DashboardSummary {
  business_id: string
  total_outstanding: number
  pending_orders_count: number
  completed_orders_count: number
  collected_revenue: number
  total_revenue: number
}

export interface PendingOrderDashboard {
  order_id: string
  business_id: string
  bill_number: string
  order_date: string
  party_name: string
  city: string | null
  order_form_received: boolean
  signed_bill_received: boolean
  delivered: boolean
  bill_cleared: boolean
  total_amount: number
  amount_received: number
  payment_status: 'Unpaid' | 'Partially Paid' | 'Paid'
  order_status: 'Pending' | 'Completed'
}

export interface CustomerFinancialSummary {
  customer_id: string
  business_id: string
  business_name: string
  pending_amount: number
  total_received: number
  total_ordered: number
  pending_orders: number
  completed_orders: number
}

export interface OrderManagement {
  order_id: string
  business_id: string
  bill_number: string
  order_date: string
  order_status: 'Pending' | 'Completed'
  payment_status: 'Unpaid' | 'Partially Paid' | 'Paid'
  total_amount: number
  amount_received: number
  balance_due: number
  order_form_received: boolean
  signed_bill_received: boolean
  delivered: boolean
  bill_cleared: boolean
  completed_at: string | null
  created_at: string
  customer_id: string
  customer_name: string
  customer_city: string | null
  customer_state: string | null
  customer_type: string
  logistics_company_name: string | null
  courier_details: string | null
  is_completable: boolean
  /** Added in the app from the orders table (not part of the view). */
  logistics_company_id?: string | null
  logistics_service_id?: string | null
  logistics_service_name?: string | null
  /** The bill's MR, from orders.staff_id (staff migration). */
  staff_id?: string | null
  staff_name?: string | null
  /** Done/not done for each custom order step, keyed by step id. */
  step_progress?: Record<string, boolean>
  /** When the order message was last opened in WhatsApp. */
  whatsapp_sent_at?: string | null
}

export interface OrdersSummaryCounts {
  business_id: string
  total_pending: number
  pending_delivery: number
  pending_forms: number
  pending_signed: number
  pending_payments: number
}

export interface ReportsMonthly {
  business_id: string
  month: string
  total_orders: number
  total_revenue: number
  revenue_received: number
  pending_payment: number
  completed_orders: number
  pending_orders: number
}

export interface ReportsDaily {
  business_id: string
  day: string
  total_orders: number
  total_revenue: number
  revenue_received: number
  pending_payment: number
}

// ── Shared ────────────────────────────────────────────────────────────────────

export type BusinessContext = {
  businessId: string
  businessName: string
  businessSlug: string
  logoUrl: string | null
  userId: string
  userRole: 'owner' | 'admin' | 'staff'
  fullName: string
}

export interface LogisticsService {
  id: string
  business_id: string
  logistics_company_id: string
  name: string
  is_active: boolean
  sort_order: number
}

export type BuiltinStep = 'order_form' | 'delivery' | 'signed_bill' | 'payment'

export interface OrderStep {
  id: string
  business_id: string
  code: string
  name: string
  description: string | null
  /** Set for the four steps that use columns on orders; null for steps a business adds. */
  builtin: BuiltinStep | null
  color: string
  sort_order: number
  is_active: boolean
}
