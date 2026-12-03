import type { ReactNode } from 'react'

interface KpiCardProps {
  title: string
  value: string | number
  subtitle: string
  icon: ReactNode
  /** Colour of the top accent bar and icon chip. Defaults to the brand teal. */
  accent?: string
  /** Tint behind the icon. Defaults to the light teal. */
  accentBg?: string
  loading?: boolean
  /** Change against the previous period, in percent. */
  trend?: number | null
  /** Text after the trend, e.g. "vs previous 30 days". */
  trendLabel?: string
  /** Unit after the trend number. Defaults to %. */
  trendUnit?: string
  /** Set for costs or dues, where going up is bad. */
  upIsBad?: boolean
}

/** One KPI tile: white card, coloured top bar, tinted icon chip, big value. */
export function KpiCard({
  title,
  value,
  subtitle,
  icon,
  accent = 'var(--teal-500)',
  accentBg = 'var(--teal-50)',
  loading = false,
  trend,
  trendLabel,
  trendUnit = '%',
  upIsBad = false,
}: KpiCardProps) {
  const good = trend != null && (upIsBad ? trend < 0 : trend > 0)
  const bad = trend != null && (upIsBad ? trend > 0 : trend < 0)
  return (
    <div
      className="relative overflow-hidden rounded-2xl p-5 flex flex-col shadow-sm"
      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: accent }} />
      <div className="flex items-center justify-between gap-3">
        <span className="micro-label">{title}</span>
        <span
          aria-hidden="true"
          className="flex items-center justify-center w-9 h-9 rounded-xl shrink-0"
          style={{ background: accentBg, color: accent }}
        >
          {icon}
        </span>
      </div>

      {loading ? (
        <div className="mt-3 space-y-2 animate-pulse">
          <div className="h-7 rounded-lg" style={{ width: '60%', background: 'var(--bg-subtle)' }} />
          <div className="h-4 rounded" style={{ width: '80%', background: 'var(--bg-subtle)' }} />
        </div>
      ) : (
        <>
          <p className="mt-2 text-2xl font-bold leading-tight tracking-tight tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {value}
          </p>
          <p className="mt-1 text-[13px]" style={{ color: 'var(--text-muted)' }}>{subtitle}</p>
          {trend != null && (
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              <span
                className="inline-flex items-center rounded-full px-2 py-0.5 font-semibold tabular-nums"
                style={{
                  background: good ? 'var(--success-bg)' : bad ? 'var(--danger-bg)' : 'var(--bg-subtle)',
                  color: good ? 'var(--success-text)' : bad ? 'var(--danger-text)' : 'var(--text-secondary)',
                }}
              >
                {trend > 0 ? '▲' : trend < 0 ? '▼' : ''} {Math.abs(trend)}{trendUnit}
              </span>
              {trendLabel}
            </p>
          )}
        </>
      )}
    </div>
  )
}
