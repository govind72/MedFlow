'use client'

import { UserX, UserCheck } from 'lucide-react'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'

interface CustomerStatusDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => Promise<void>
  customerName: string
  loading: boolean
  /** "deactivate" (default) or "reactivate". */
  mode?: 'deactivate' | 'reactivate'
}

/** Deactivate or reactivate a customer. Customers are never deleted, so orders and payments stay intact. */
export function DeleteCustomerDialog({ open, onClose, onConfirm, customerName, loading, mode = 'deactivate' }: CustomerStatusDialogProps) {
  const reactivate = mode === 'reactivate'
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      onConfirm={onConfirm}
      loading={loading}
      tone={reactivate ? 'primary' : 'danger'}
      icon={reactivate ? <UserCheck size={20} /> : <UserX size={20} />}
      title={reactivate ? 'Reactivate customer?' : 'Deactivate customer?'}
      description={
        reactivate ? (
          <><strong style={{ color: 'var(--text-primary)' }}>{customerName}</strong> will show in the customer list and the New Order picker again.</>
        ) : (
          <><strong style={{ color: 'var(--text-primary)' }}>{customerName}</strong> will be hidden from the customer list and the New Order picker. Past orders, payments and special prices stay intact. You can reactivate any time.</>
        )
      }
      confirmLabel={reactivate ? 'Reactivate' : 'Deactivate'}
      busyLabel={reactivate ? 'Reactivating…' : 'Deactivating…'}
    />
  )
}
