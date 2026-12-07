export interface ChartDatum {
  label: string
  value: number
  secondaryValue?: number
  formatted?: string
}

export function BarChart({
  title,
  subtitle,
  data,
  color = '#123F33',
  emptyText = 'No recorded series yet.',
}: {
  title: string
  subtitle?: string
  data: ChartDatum[]
  color?: string
  emptyText?: string
}) {
  const max = Math.max(1, ...data.map((d) => d.value))

  return (
    <div className="brg-card">
      <div className="brg-card-header">
        <div>
          <h3 className="brg-card-title">{title}</h3>
          {subtitle && <p style={{ fontSize: 12, color: 'var(--p-muted)', marginTop: 2 }}>{subtitle}</p>}
        </div>
      </div>
      {data.length === 0 ? (
        <div style={{ padding: '2rem 0', textAlign: 'center', color: 'var(--p-muted)', fontSize: 13 }}>{emptyText}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          {data.map((item) => {
            const pct = Math.max(4, Math.round((item.value / max) * 100))
            return (
              <div key={item.label}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span style={{ fontWeight: 500 }}>{item.label}</span>
                  <span className="brg-mono" style={{ color: 'var(--p-muted)' }}>
                    {item.formatted ?? item.value.toLocaleString()}
                  </span>
                </div>
                <div style={{ height: 8, background: '#EFEEE9', borderRadius: 2, overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: color, transition: 'width 240ms ease' }} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function LineTrendChart({
  title,
  subtitle,
  data,
  stroke = '#123F33',
  emptyText = 'No trend points recorded yet.',
}: {
  title: string
  subtitle?: string
  data: ChartDatum[]
  stroke?: string
  emptyText?: string
}) {
  const width = 460
  const height = 160
  const pad = 18
  const max = Math.max(1, ...data.map((d) => d.value))
  const min = Math.min(0, ...data.map((d) => d.value))
  const span = Math.max(1, max - min)

  const points = data.map((d, i) => {
    const x = data.length === 1 ? width / 2 : pad + (i / (data.length - 1)) * (width - pad * 2)
    const y = height - pad - ((d.value - min) / span) * (height - pad * 2)
    return { x, y, ...d }
  })

  const pathD = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')

  return (
    <div className="brg-card">
      <div className="brg-card-header">
        <div>
          <h3 className="brg-card-title">{title}</h3>
          {subtitle && <p style={{ fontSize: 12, color: 'var(--p-muted)', marginTop: 2 }}>{subtitle}</p>}
        </div>
      </div>
      {data.length === 0 ? (
        <div style={{ padding: '2rem 0', textAlign: 'center', color: 'var(--p-muted)', fontSize: 13 }}>{emptyText}</div>
      ) : (
        <div>
          <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 170, display: 'block' }} role="img" aria-label={title}>
            <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke="#DAD9D2" strokeWidth="1" />
            <line x1={pad} y1={pad} x2={width - pad} y2={pad} stroke="#EFEEE9" strokeWidth="1" />
            <path d={pathD} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
            {points.map((pt) => (
              <circle key={pt.label} cx={pt.x} cy={pt.y} r="3.5" fill="#B74735">
                <title>{`${pt.label}: ${pt.formatted ?? pt.value}`}</title>
              </circle>
            ))}
          </svg>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--p-muted)', marginTop: 4 }} className="brg-mono">
            <span>{points[0]?.label}</span>
            <span>{points[points.length - 1]?.label}</span>
          </div>
        </div>
      )}
    </div>
  )
}
