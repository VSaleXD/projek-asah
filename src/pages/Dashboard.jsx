import { useEffect, useMemo, useState } from 'react'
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

  if (error) return <Galat pesan={error} onUlang={muat} />
  if (!data || !ringkasan) return <Memuat />
  return <section>
    <div className="page-title"><div><h1>Dashboard</h1></div><Link className="button" to="/kasir">Buka kasir</Link></div>
    <div className="dashboard-grid">
      <Link className="summary-card" to="/penjualan"><span>Penjualan hari ini</span><strong>{ringkasan.porsi} porsi</strong><small>{ringkasan.transaksi} transaksi</small></Link>
      <Link className={`summary-card ${ringkasan.menipis.length ? 'warning' : ''}`} to="/bahan"><span>Stok menipis</span><strong>{ringkasan.menipis.length} bahan</strong><small>{ringkasan.menipis.length ? 'Perlu diperiksa' : 'Semua aman'}</small></Link>
      <Link className={`summary-card ${ringkasan.belumDibeli.length ? 'warning' : ''}`} to="/belanja"><span>Belanja belum selesai</span><strong>{ringkasan.belumDibeli.length} item</strong><small>{ringkasan.belumDibeli.length ? 'Buka daftar belanja' : 'Tidak ada yang tertunda'}</small></Link>
      <Link className="summary-card" to="/opname"><span>Cek stok</span><strong>Stok malam</strong><small>Isi jumlah fisik bahan</small></Link>
    </div>
    <div className="operations-grid">
      <section className="card attention-card">
        <div className="panel-heading"><div><h2>Bahan yang perlu diperhatikan</h2><p className="muted">{perlu.length} bahan di bawah batas atau habis</p></div><Link className="text-link" to="/bahan">Lihat semua <UiIcon name="arrow" size={17}/></Link></div>
        {!bahanTampil.length ? <Kosong>{kata ? 'Tidak ada bahan yang cocok.' : 'Tidak ada bahan yang perlu diperhatikan.'}</Kosong> : <div className="table-wrap refined-table"><table><thead><tr><th>Bahan</th><th>Stok</th><th>Minimum</th><th>Status</th></tr></thead><tbody>{bahanTampil.slice(0, 8).map((b) => <tr key={b.id}><td><strong>{b.nama}</strong><small>{b.kategori || 'Tanpa kategori'}</small></td><td>{angka(b.stok)} {b.satuan}</td><td>{angka(b.stok_minimum)} {b.satuan}</td><td><StockBadge bahan={b}/></td></tr>)}</tbody></table></div>}
      </section>
      <section className="card shopping-preview">
        <div className="panel-heading"><div><h2>Daftar belanja</h2><p className="muted">{belum.length} item belum selesai</p></div><span className="panel-icon"><UiIcon name="bag" size={21}/></span></div>
        {!belanjaTampil.length ? <div className="shopping-empty"><span><UiIcon name="bag" size={28}/></span><p>{kata ? 'Tidak ada belanja yang cocok.' : 'Belum ada belanja yang tertunda.'}</p></div> : <ul className="dashboard-list">{belanjaTampil.slice(0, 5).map((b) => <li key={b.id}><span>{b.nama}</span><strong>{angka(b.jumlah_beli)} {b.satuan}</strong></li>)}</ul>}
        <Link className="text-link" to="/belanja">Lihat semua belanja <UiIcon name="arrow" size={17}/></Link>
      </section>
    </div>
    <div className="quick-links"><h2>Menu utama</h2><Link to="/penjualan">Catat rekap penjualan</Link><Link to="/bahan">Kelola bahan</Link><Link to="/menu">Kelola menu & resep</Link><Link to="/opname">Simpan cek stok malam</Link><Link to="/riwayat">Lihat riwayat stok</Link></div>
  </section>
}
