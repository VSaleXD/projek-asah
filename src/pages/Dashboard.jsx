import Pagination from '../components/Pagination.jsx'
import usePagination from '../hooks/usePagination.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, pesanError } from '../api/client.js'
import { Galat, Kosong, Memuat } from '../components/PageState.jsx'
import UiIcon from '../components/UiIcon.jsx'
import StockBadge from '../components/StockBadge.jsx'
import { SalesChart, StockGauge } from '../components/DashboardCharts.jsx'
import { ringkasStok, statusStok } from '../utils/stockStatus.js'
import { hariJakarta, geserTanggal, formatTanggal, tanggalPeriode } from '../utils/salesPeriod.js'
import '../style/dashboard.css'

const angka = (nilai) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(nilai))
const ringkasan = (tanggal, signal) => api.get('/penjualan/ringkasan', { params: { tanggal }, signal })
  .then(({ data }) => ({ tanggal, porsi: Number(data.data.porsi), transaksi: Number(data.data.transaksi) }))

function StatCard({ to, label, value, unit, note, icon, primary = false, tone = '', dateNote }) {
  return <Link className={'stat-card' + (primary ? ' stat-primary' : '') + (tone ? ' stat-' + tone : '')} to={to}>
    <div className="stat-top"><span>{label}</span><span className="stat-arrow"><UiIcon name="arrow" size={16}/></span></div>
    <div className="stat-main"><div><strong>{value}</strong>{unit && <span className="stat-unit"> {unit}</span>}</div><span className="stat-icon"><UiIcon name={icon} size={25}/></span></div>
    <div className="stat-footer"><small>{note}</small>{dateNote && <small className="stat-date-note">{dateNote}</small>}</div>
  </Link>
}

export default function Dashboard() {
  const [hari] = useState(hariJakarta)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [revisi, setRevisi] = useState(0)
  const [periode, setPeriode] = useState('minggu')
  const [cari, setCari] = useState('')
  const [chartState, setChartState] = useState({ key: '', rows: [], error: '' })
  const [chartRetry, setChartRetry] = useState(0)
  const dates = useMemo(() => tanggalPeriode(periode, hari), [periode, hari])
  const chartKey = periode + ':' + hari + ':' + chartRetry

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    Promise.all([
      api.get('/bahan', { signal }),
      api.get('/belanja', { signal }),
      ringkasan(hari, signal),
      ringkasan(geserTanggal(hari, -1), signal).catch(() => null),
    ]).then(([bahan, belanja, today, yesterday]) => {
      if (!signal.aborted) setData({ bahan: bahan.data.data, belanja: belanja.data.data, today, yesterday })
    }).catch((e) => { if (!signal.aborted) setError(pesanError(e)) })
    return () => controller.abort()
  }, [hari, revisi])

  useEffect(() => {
    if (!data) return
    const controller = new AbortController()
    const signal = controller.signal
    const known = new Map([data.today, data.yesterday].filter(Boolean).map((row) => [row.tanggal, row]))
    async function load() {
      try {
        const rows = []
        for (let i = 0; i < dates.length; i += 4) {
          if (signal.aborted) return
          rows.push(...await Promise.all(dates.slice(i, i + 4).map((date) => known.get(date) || ringkasan(date, signal))))
        }
        if (!signal.aborted) setChartState({ key: chartKey, rows, error: '' })
      } catch (e) {
        if (!signal.aborted) setChartState({ key: chartKey, rows: [], error: pesanError(e) })
      }
    }
    load()
    return () => controller.abort()
  }, [data, dates, chartKey])

  const stats = ringkasStok(data?.bahan || [])
  const perlu = stats.aktif.filter((b) => statusStok(b) !== 'aman')
    .sort((a, b) => Number(statusStok(a) !== 'habis') - Number(statusStok(b) !== 'habis'))
  const belum = (data?.belanja || []).filter((b) => !b.sudah_dibeli)
  const kata = cari.trim().toLocaleLowerCase('id-ID')
  const cocok = (b) => b.nama.toLocaleLowerCase('id-ID').includes(kata)
  const bahanTampil = perlu.filter(cocok)
  const belanjaTampil = belum.filter(cocok)
  const bahanRef = useRef(null)
  const belanjaRef = useRef(null)
  const halamanBahan = usePagination(bahanTampil, { defaultSize: 8 })
  const halamanBelanja = usePagination(belanjaTampil, { defaultSize: 5 })
  if (error) return <Galat pesan={error} onUlang={() => { setError(''); setData(null); setRevisi((n) => n + 1) }}/>
  if (!data) return <Memuat/>
  const selisih = data.yesterday ? data.today.porsi - data.yesterday.porsi : null
  const delta = selisih === null ? null : selisih === 0 ? 'Sama dengan kemarin' : (selisih > 0 ? '+' : '−') + angka(Math.abs(selisih)) + ' porsi dari kemarin'
  const cekTercatat = data.belanja.some((b) => String(b.tanggal_cek).slice(0, 10) === hari)
  const range = dates.length === 1 ? formatTanggal(hari, { day: 'numeric', month: 'long', year: 'numeric' }) : formatTanggal(dates[0]) + ' – ' + formatTanggal(hari, { day: 'numeric', month: 'short', year: 'numeric' })
  const chartReady = chartState.key === chartKey

  return <section className="overview-page">
    <header className="overview-header">
      <div className="page-heading"><h1>Dashboard</h1></div>
      <div className="overview-actions">
        <label className="search-field"><UiIcon name="search" size={18}/><input type="search" aria-label="Cari bahan di dashboard" placeholder="Cari bahan…" value={cari} onChange={(e) => { setCari(e.target.value); halamanBahan.reset(); halamanBelanja.reset() }}/></label>
        <label className="period-field"><UiIcon name="calendar" size={17}/><select aria-label="Periode grafik penjualan" value={periode} onChange={(e) => { setPeriode(e.target.value); setChartRetry((n) => n + 1) }}><option value="hari">Hari ini</option><option value="minggu">Minggu ini</option><option value="bulan">Bulan ini</option></select></label>
        <Link className="button cashier-action" to="/kasir"><UiIcon name="cashier" size={18}/> Buka kasir</Link>
      </div>
    </header>
    <div className="stats-grid">
      <StatCard to="/penjualan" label="Penjualan hari ini" value={angka(data.today.porsi)} unit="porsi" note={angka(data.today.transaksi) + ' transaksi / rekap'} dateNote={delta} icon="chart" primary/>
      <StatCard to="/bahan" label="Stok menipis" value={angka(stats.menipis + stats.habis)} unit="bahan" note={stats.habis ? angka(stats.habis) + ' bahan habis' : (stats.menipis ? 'Perlu diperiksa' : 'Semua stok aman')} icon="box" tone="gold"/>
      <StatCard to="/belanja" label="Belanja belum selesai" value={angka(belum.length)} unit="item" note={belum.length ? 'Dari daftar belanja terakhir' : 'Tidak ada item tertunda'} icon="bag" tone="green"/>
      <StatCard to="/opname" label="Cek stok malam" value={cekTercatat ? 'Tercatat' : 'Cek fisik'} note={cekTercatat ? 'Daftar belanja hari ini tersedia' : 'Status belum dapat dipastikan'} icon="check"/>
    </div>
    <div className="analytics-grid">
      <SalesChart key={periode} rows={chartReady ? chartState.rows : []} periode={periode} range={range} loading={!chartReady} error={chartReady ? chartState.error : ''} retry={() => setChartRetry((n) => n + 1)}/>
      <StockGauge stats={stats}/>
    </div>
    <div className="operations-grid">
      <section className="card attention-card">
        <div className="panel-heading"><div><h2>Bahan yang perlu diperhatikan</h2><p className="muted">{perlu.length} bahan di bawah batas atau habis</p></div><Link className="text-link" to="/bahan">Lihat semua <UiIcon name="arrow" size={17}/></Link></div>
        {!bahanTampil.length ? <Kosong>{kata ? 'Tidak ada bahan yang cocok.' : 'Tidak ada bahan yang perlu diperhatikan.'}</Kosong> : <div ref={bahanRef} className="table-wrap refined-table pagination-scroll-target"><table><thead><tr><th>Bahan</th><th>Stok</th><th>Minimum</th><th>Status</th></tr></thead><tbody>{halamanBahan.items.map((b) => <tr key={b.id}><td><strong>{b.nama}</strong><small>{b.kategori || 'Tanpa kategori'}</small></td><td>{angka(b.stok)} {b.satuan}</td><td>{angka(b.stok_minimum)} {b.satuan}</td><td><StockBadge bahan={b}/></td></tr>)}</tbody></table></div>}
        <Pagination pagination={halamanBahan} label="Bahan yang perlu diperhatikan" unit="bahan" compact scrollRef={bahanRef}/>
      </section>
      <section className="card shopping-preview">
        <div className="panel-heading"><div><h2>Daftar belanja</h2><p className="muted">{belum.length} item belum selesai</p></div><span className="panel-icon"><UiIcon name="bag" size={21}/></span></div>
        {!belanjaTampil.length ? <div className="shopping-empty"><span><UiIcon name="bag" size={28}/></span><p>{kata ? 'Tidak ada belanja yang cocok.' : 'Belum ada belanja yang tertunda.'}</p></div> : <ul ref={belanjaRef} className="dashboard-list pagination-scroll-target">{halamanBelanja.items.map((b) => <li key={b.id}><span>{b.nama}</span><strong>{angka(b.jumlah_beli)} {b.satuan}</strong></li>)}</ul>}
        <Pagination pagination={halamanBelanja} label="Ringkasan belanja" unit="item" compact scrollRef={belanjaRef}/>
        <Link className="text-link" to="/belanja">Lihat semua belanja <UiIcon name="arrow" size={17}/></Link>
      </section>
    </div>
  </section>
}
