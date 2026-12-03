/** Shown straight away while the next page loads, so navigation never feels stuck. */
export default function Loading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading page">
      <div className="flex items-start gap-3">
        <div className="h-7 w-7 rounded-lg" style={{ background: 'var(--border-color)' }} />
        <div className="space-y-2">
          <div className="h-6 w-48 rounded-lg" style={{ background: 'var(--border-color)' }} />
          <div className="h-4 w-72 rounded" style={{ background: 'var(--bg-subtle)' }} />
        </div>
      </div>
      <div className="grid gap-2.5 grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }} />
        ))}
      </div>
      <div className="h-80 rounded-2xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)' }} />
    </div>
  )
}
