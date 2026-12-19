import { useState } from 'react'
import { kelompokPenjualan } from '../utils/salesPeriod.js'

const angka = (n) => new Intl.NumberFormat('id-ID').format(n)

export function SalesChart({ rows, periode, range, loading, error, retry }) {
  const [selectedKey, setSelectedKey] = useState(null)
  const [hoverKey, setHoverKey] = useState(null)
  const groups = kelompokPenjualan(rows, periode)
  const active = groups.find((g) => g.key === (hoverKey || selectedKey)) || groups.at(-1)
  const max = Math.max(4, ...groups.map((g) => g.porsi))
  const step = Math.max(1, Math.ceil(max / 4))
  const ceiling = step * 4
  return <section className="card sales-chart-card" aria-labelledby="sales-chart-title">
    <div className="panel-heading">
      <div><h2 id="sales-chart-title">Tren penjualan</h2><p className="muted">{range}</p></div>
      <span className="chart-legend"><i/> Porsi terjual</span>
    </div>
    {loading ? <div className="chart-message" role="status">Memuat grafik penjualan…</div> : error ? <div className="chart-message" role="alert"><p>{error}</p><button className="button secondary small-button" onClick={retry}>Coba lagi</button></div> : !groups.length ? <div className="chart-message">Belum ada data.</div> : <>
      <div className="chart-total"><strong>{angka(rows.reduce((n, row) => n + row.porsi, 0))}</strong><span>porsi dalam periode ini</span><small>{angka(rows.reduce((n, row) => n + row.transaksi, 0))} pencatatan</small></div>
      {active && <div className="chart-mobile-detail"><span><b>{active.detail}</b><small>{angka(active.transaksi)} pencatatan</small></span><strong>{angka(active.porsi)} porsi</strong></div>}
      <p className="chart-mobile-axis">Skala: 0–{angka(ceiling)} porsi</p>
      <div className="bar-chart-scroll">
        <div className="bar-chart" style={{ '--bar-count': groups.length }}>
          <div className="chart-axis" aria-hidden="true">{[4, 3, 2, 1, 0].map((n) => <span key={n}>{angka(n * step)}</span>)}</div>
          <div className="chart-plot">
            <div className="chart-gridlines" aria-hidden="true">{[4, 3, 2, 1, 0].map((n) => <i key={n}/>)}</div>
            <div className="chart-bars">
              {groups.map((g, i) => <button key={g.key} type="button" className={'chart-column' + (active?.key === g.key ? ' is-selected' : '') + (i === 0 ? ' first' : '') + (i === groups.length - 1 ? ' last' : '')}
                aria-label={g.detail + ': ' + angka(g.porsi) + ' porsi, ' + angka(g.transaksi) + ' pencatatan'}
                aria-pressed={selectedKey === g.key || (!selectedKey && groups.at(-1)?.key === g.key)}
                onClick={() => setSelectedKey(g.key)} onMouseEnter={() => setHoverKey(g.key)} onMouseLeave={() => setHoverKey(null)} onFocus={() => setHoverKey(g.key)} onBlur={() => setHoverKey(null)}>
                <span className="chart-bar-track"><span className="chart-bar" style={{ height: (g.porsi / ceiling * 100) + '%' }}/></span>
                <span className="chart-label">{g.label}</span>
                {active?.key === g.key && <span className="chart-tooltip" aria-hidden="true"><b>{g.detail}</b><span><i/> {angka(g.porsi)} porsi</span><small>{angka(g.transaksi)} pencatatan</small></span>}
              </button>)}
            </div>
          </div>
        </div>
      </div>
      {rows.every((r) => r.porsi === 0) && <p className="chart-empty-note">Belum ada penjualan pada periode ini.</p>}
    </>}
  </section>
}

export function StockGauge({ stats }) {
  const segments = [
    { key: 'aman', label: 'Aman', value: stats.aman, color: 'var(--matcha)' },
    { key: 'menipis', label: 'Menipis', value: stats.menipis, color: 'var(--kin)' },
    { key: 'habis', label: 'Habis', value: stats.habis, color: 'var(--enji)' },
  ]
  const percentage = stats.total ? Math.round(stats.aman / stats.total * 100) : 0
  let start = 0
  const stops = segments.map((s) => {
    const from = start
    start += stats.total ? s.value / stats.total * 100 : 0
    return s.color + ' ' + from + '% ' + start + '%'
  })
  const ring = stats.total ? 'conic-gradient(' + stops.join(', ') + ')' : 'var(--garis)'
  return <section className="card stock-gauge-card" aria-labelledby="stock-gauge-title">
    <div className="panel-heading"><div><h2 id="stock-gauge-title">Kesehatan stok</h2><p className="muted">Dari {angka(stats.total)} bahan aktif</p></div></div>
    <div className="stock-ring" style={{ background: ring }} role="img" aria-label={stats.total ? percentage + ' persen stok aman' : 'Belum ada bahan aktif'}>
      <div className="stock-ring-center"><strong>{stats.total ? percentage + '%' : '—'}</strong><span>{stats.total ? 'Stok aman' : 'Belum ada data'}</span></div>
    </div>
    <div className="stock-legend">
      {segments.map((s) => <div key={s.key}><span><i style={{ background: s.color }}/>{s.label}</span><strong>{angka(s.value)}</strong></div>)}
    </div>
  </section>
}
