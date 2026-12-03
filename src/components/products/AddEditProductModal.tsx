'use client'

import { useEffect, useMemo } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { PackagePlus, PackageCheck, ShieldAlert, Shield, Pill, Tag } from 'lucide-react'
import { useLookups } from '@/contexts/LookupsContext'
import type { Product } from '@/lib/types/database'
import { useModalA11y } from '@/hooks/useModalA11y'
import { formatCurrency } from '@/lib/utils/format'
import { FormPopup, Field, TextInput, SelectInput, TextArea, FormSection, ChoicePills } from '@/components/ui/form-popup'

// ── Zod schema ────────────────────────────────────────────────────────────────
// discount_pct is NOT a user input — computed from selling_price & mrp.
const ProductFormSchema = z
  .object({
    category: z.string().min(1, 'Choose a category'),
    product_name: z.string().min(2, 'Product name required').max(100),
    salt: z.string().min(2, 'Salt / active ingredient required').max(100),
    manufacturer: z.string().min(2, 'Manufacturer required').max(100),
    company: z.string().min(2, 'Company required').max(100),
    cost_price: z.number({ error: 'Enter a valid number' }).min(0, 'Must be 0 or more'),
    selling_price: z.number({ error: 'Enter a valid number' }).min(0, 'Must be 0 or more'),
    mrp: z.number({ error: 'Enter a valid number' }).min(0, 'Must be 0 or more'),
    moq: z
      .number({ error: 'Enter a valid number' })
      .int('Must be a whole number')
      .min(1, 'Minimum order quantity must be at least 1'),
    min_stock: z
      .number({ error: 'Enter a valid number' })
      .int('Must be a whole number')
      .min(0),
    pack_size: z.string().max(60).optional().or(z.literal('')),
    hsn_code: z.string().max(12).regex(/^[0-9]*$/, 'HSN code is digits only').optional().or(z.literal('')),
    gst_pct: z.string().optional().or(z.literal('')),
    description: z.string().max(1000).optional().or(z.literal('')),
  })
  .refine((d) => d.cost_price <= d.selling_price, {
    message: 'Cost price must be ≤ selling price',
    path: ['cost_price'],
  })
  .refine((d) => d.selling_price <= d.mrp, {
    message: 'Selling price must be ≤ MRP',
    path: ['selling_price'],
  })

type FormValues = z.infer<typeof ProductFormSchema>
export type ProductFormData = FormValues & { discount_pct: number }

export const GST_RATES = ['0', '5', '12', '18', '28']

const EXTRA_KEYS = ['pack_size', 'hsn_code', 'gst_pct', 'description'] as const

/**
 * Turn the form into a products row. Pack size, HSN, GST and notes (migration 0004)
 * are only sent when they have a value or are being cleared, so saving still works
 * on a database that doesn't have those columns yet.
 */
export function productPayload(data: ProductFormData, original: Product | null) {
  const { pack_size, hsn_code, gst_pct, description, ...base } = data
  const extras = {
    pack_size: pack_size?.trim() || null,
    hsn_code: hsn_code?.trim() || null,
    gst_pct: gst_pct ? Number(gst_pct) : null,
    description: description?.trim() || null,
  }
  const out: Omit<ProductFormData, typeof EXTRA_KEYS[number]> & Partial<Pick<Product, typeof EXTRA_KEYS[number]>> = { ...base }
  for (const k of EXTRA_KEYS) {
    if (extras[k] !== null || (original?.[k] ?? null) !== null) Object.assign(out, { [k]: extras[k] })
  }
  return out
}

// ── Category icon map ─────────────────────────────────────────────────────────
const CATEGORY_ICONS: Record<string, typeof Tag> = {
  NRX: ShieldAlert,
  RX: Shield,
  SCH_H: Pill,
  OTHERS: Tag,
}

// ── Props ─────────────────────────────────────────────────────────────────────
interface AddEditProductModalProps {
  open: boolean
  onClose: () => void
  onSave: (data: ProductFormData) => Promise<void>
  product?: Product | null
  loading: boolean
}

const EMPTY_DEFAULTS: FormValues = {
  category: 'OTHERS',
  product_name: '',
  salt: '',
  manufacturer: '',
  company: '',
  cost_price: 0,
  selling_price: 0,
  mrp: 0,
  moq: 1,
  min_stock: 0,
  pack_size: '',
  hsn_code: '',
  gst_pct: '',
  description: '',
}

export function AddEditProductModal({
  open,
  onClose,
  onSave,
  product,
  loading,
}: AddEditProductModalProps) {
  useModalA11y(open, onClose)
  const isEdit = !!product
  const { activeCategories, getCategory } = useLookups()
  // Active categories, plus the product's own category if it has been switched off.
  const categoryOptions = [
    ...activeCategories.map((c) => c.code),
    ...(product && !activeCategories.some((c) => c.code === product.category) ? [product.category] : []),
  ]

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(ProductFormSchema),
    defaultValues: EMPTY_DEFAULTS,
  })

  // Live watch for auto-discount
  const sellingPrice = watch('selling_price')
  const mrp = watch('mrp')

  const computedDiscount = useMemo(() => {
    const sp = Number(sellingPrice) || 0
    const m = Number(mrp) || 0
    if (m <= 0 || sp <= 0 || sp >= m) return 0
    return Math.round(((m - sp) / m) * 100 * 100) / 100
  }, [sellingPrice, mrp])

  // Pre-fill / reset when modal opens
  useEffect(() => {
    if (product) {
      reset({
        category: product.category,
        product_name: product.product_name,
        salt: product.salt ?? '',
        manufacturer: product.manufacturer ?? '',
        company: product.company ?? '',
        cost_price: product.cost_price,
        selling_price: product.selling_price,
        mrp: product.mrp,
        moq: product.moq,
        min_stock: product.min_stock,
        pack_size: product.pack_size ?? '',
        hsn_code: product.hsn_code ?? '',
        gst_pct: product.gst_pct != null ? String(Number(product.gst_pct)) : '',
        description: product.description ?? '',
      })
    } else {
      reset(EMPTY_DEFAULTS)
    }
  }, [product, reset, open])

  function onSubmit(formData: FormValues) {
    return onSave({ ...formData, discount_pct: computedDiscount })
  }

  const costPrice = Number(watch('cost_price')) || 0
  const sp = Number(sellingPrice) || 0
  const margin = sp - costPrice
  const marginPct = sp > 0 ? Math.round((margin / sp) * 1000) / 10 : 0

  const money = (name: 'cost_price' | 'selling_price' | 'mrp', label: string) => (
    <Field label={label} required error={errors[name]?.message}>
      <div className="relative">
        <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-sm" style={{ color: 'var(--text-muted)' }}>₹</span>
        <TextInput type="number" min={0} step={0.01} hasError={!!errors[name]} style={{ paddingLeft: 26 }} {...register(name, { valueAsNumber: true })} />
      </div>
    </Field>
  )

  return (
    <FormPopup
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit product' : 'Add product'}
      subtitle={isEdit ? product?.product_name : 'Medicine details, pricing and stock levels'}
      icon={isEdit ? <PackageCheck size={20} /> : <PackagePlus size={20} />}
      width={920}
      formId="product-form"
      submitLabel={isEdit ? 'Save changes' : 'Add product'}
      submittingLabel="Saving…"
      loading={loading}
      footerNote="Discount is worked out from selling price and MRP"
    >
      <form id="product-form" noValidate onSubmit={handleSubmit(onSubmit)} className="grid gap-5">
        <div>
          <span className="block mb-2 text-[12.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>Category <span style={{ color: 'var(--danger)' }}>*</span></span>
          <Controller name="category" control={control} render={({ field }) => (
            <ChoicePills
              label="Category"
              value={field.value}
              onChange={field.onChange}
              options={categoryOptions.map((cat) => {
                const cfg = getCategory(cat)
                const Icon = CATEGORY_ICONS[cat] ?? Tag
                return { value: cat, label: cfg.label, color: cfg.dot, bg: cfg.bg, text: cfg.text, icon: <Icon size={14} aria-hidden="true" /> }
              })}
            />
          )} />
          {errors.category && <span role="alert" className="block mt-1 text-[12px]" style={{ color: 'var(--danger)' }}>{errors.category.message}</span>}
        </div>

        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2" style={{ borderTop: '1px solid var(--border-color)', paddingTop: 18 }}>
          <FormSection title="Medicine">
            <div className="grid grid-cols-2 gap-x-3 gap-y-3">
              <Field label="Product name" required error={errors.product_name?.message} className="col-span-2">
                <TextInput {...register('product_name')} placeholder="e.g. Paracetamol 650" hasError={!!errors.product_name} />
              </Field>
              <Field label="Salt / active ingredient" required error={errors.salt?.message} className="col-span-2">
                <TextInput {...register('salt')} placeholder="e.g. Paracetamol IP 650 mg" hasError={!!errors.salt} />
              </Field>
              <Field label="Manufacturer" required error={errors.manufacturer?.message}>
                <TextInput {...register('manufacturer')} hasError={!!errors.manufacturer} />
              </Field>
              <Field label="Company" required error={errors.company?.message}>
                <TextInput {...register('company')} hasError={!!errors.company} />
              </Field>
              <Field label="Pack size" error={errors.pack_size?.message}>
                <TextInput {...register('pack_size')} placeholder="e.g. 10 x 15 tablets" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="HSN code" error={errors.hsn_code?.message}>
                  <TextInput {...register('hsn_code')} inputMode="numeric" placeholder="e.g. 3004" hasError={!!errors.hsn_code} />
                </Field>
                <Field label="GST">
                  <SelectInput {...register('gst_pct')}>
                    <option value="">Not set</option>
                    {GST_RATES.map(r => <option key={r} value={r}>{r}%</option>)}
                  </SelectInput>
                </Field>
              </div>
              <Field label="Notes" error={errors.description?.message} className="col-span-2">
                <TextArea rows={2} {...register('description')} placeholder="e.g. Store below 25°C. Keep away from light." />
              </Field>
            </div>
          </FormSection>

          <FormSection title="Pricing and stock">
            <div className="grid gap-3">
              <div className="grid grid-cols-3 gap-3">
                {money('cost_price', 'Cost price')}
                {money('selling_price', 'Selling price')}
                {money('mrp', 'MRP')}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl px-3.5 py-2.5" style={{ background: computedDiscount > 0 ? 'var(--success-bg)' : 'var(--bg-subtle)' }}>
                  <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>Discount on MRP</span>
                  <span className="block text-[17px] font-semibold tabular-nums" style={{ color: computedDiscount > 0 ? 'var(--success-text)' : 'var(--text-secondary)' }}>{computedDiscount}%</span>
                </div>
                <div className="rounded-xl px-3.5 py-2.5" style={{ background: margin < 0 ? 'var(--danger-bg)' : 'var(--bg-subtle)' }}>
                  <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>Margin per unit</span>
                  <span className="block text-[17px] font-semibold tabular-nums" style={{ color: margin < 0 ? 'var(--danger-text)' : 'var(--text-primary)' }}>
                    {formatCurrency(margin)} <span className="text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>({marginPct}%)</span>
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Min. order qty" required error={errors.moq?.message}>
                  <TextInput type="number" min={1} hasError={!!errors.moq} {...register('moq', { valueAsNumber: true })} />
                </Field>
                <Field label="Low-stock alert at" error={errors.min_stock?.message}>
                  <TextInput type="number" min={0} hasError={!!errors.min_stock} {...register('min_stock', { valueAsNumber: true })} />
                </Field>
              </div>
            </div>
          </FormSection>
        </div>
      </form>
    </FormPopup>
  )
}
