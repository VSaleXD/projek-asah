import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'

const angka = (n, dec = 2) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: dec }).format(Number(n || 0))
const rupiah = (n) => `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Number(n || 0))}`

const STATUS_LABEL = {
  MINUS: { text: '⚠ Minus', cls: 'minus' },
  KRITIS: { text: '● Kritis', cls: 'kritis' },
  MENIPIS: { text: '▲ Menipis', cls: 'menipis' },
  AMAN: { text: '✓ Aman', cls: 'aman' },
  TIDAK_AKTIF: { text: '○ Non-BoM', cls: 'tidak-aktif' },
}

function parseNutaCloudCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) return []
  const delim = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ','
  const splitLine = (line) => {
    const out = []
    let cur = ''
    let inQ = false
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]
      if (ch === '"') { inQ = !inQ }
      else if (ch === delim && !inQ) { out.push(cur.trim()); cur = '' }
      else { cur += ch }
    }
    out.push(cur.trim())
    return out
  }
  const headers = splitLine(lines[0]).map((h) => h.toLowerCase())
  const idxNama = headers.findIndex((h) => h.includes('item') || h.includes('menu') || h.includes('produk') || h.includes('nama'))
  const idxQty = headers.findIndex((h) => h.includes('qty') || h.includes('jumlah') || h.includes('porsi'))
  if (idxNama < 0 || idxQty < 0) return []

  const counts = new Map()
  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitLine(lines[i])
    const nama = (cols[idxNama] || '').replace(/^"|"$/g, '').split('\n')[0].trim()
    const qty = Number(String(cols[idxQty] || '').replace(',', '.'))
    if (!nama || !Number.isFinite(qty) || qty <= 0) continue
    if (/grand total|pajak|pembulatan|diskon|voucher|pengemasan/i.test(nama)) continue
    counts.set(nama, (counts.get(nama) || 0) + qty)
  }
  return [...counts.entries()].map(([nama, qty]) => ({ nama, qty })).sort((a, b) => b.qty - a.qty)
}

export default function Analitik() {
  const [tab, setTab] = useState('monitoring')
  const [basis, setBasis] = useState('mean')
  const [zScore, setZScore] = useState(1.65)
  const [bufferPct, setBufferPct] = useState(5)
  const [filterStatus, setFilterStatus] = useState('semua')
  const [filterKategori, setFilterKategori] = useState('semua')
  const [pencarian, setPencarian] = useState('')
  const [data, setData] = useState(null)
  const [menus, setMenus] = useState([])
  const [csvPreview, setCsvPreview] = useState(null)
  const [csvStatus, setCsvStatus] = useState(null)
  const [error, setError] = useState('')

  const muat = useCallback(() => {
    setError('')
    api.get('/analitik/ringkasan', {
      params: { basis, z_score: zScore, buffer_pct: bufferPct / 100 },
    })
      .then((r) => setData(r.data.data))
      .catch((e) => setError(ambilPesan(e)))
  }, [basis, zScore, bufferPct])

  useEffect(() => { muat() }, [muat])
  useEffect(() => {
    api.get('/menu').then((r) => setMenus(r.data.data || [])).catch(() => {})
  }, [])

  const itemsTampil = useMemo(() => {
    const q = pencarian.trim().toLocaleLowerCase('id-ID')
    return (data?.items || []).filter((item) => {
      const okName = item.nama.toLocaleLowerCase('id-ID').includes(q) || item.kategori.toLocaleLowerCase('id-ID').includes(q)
      const okSt = filterStatus === 'semua' || item.status_analitik === filterStatus
      const okKat = filterKategori === 'semua' || item.kategori === filterKategori
      return okName && okSt && okKat
    })
  }, [data, pencarian, filterStatus, filterKategori])

  const maxBurn = useMemo(() => {
    const vals = (data?.top_burn_rate || []).map((x) => Math.max(x.daily_burn_rate, x.burn_rate_weekend))
    return Math.max(1, ...vals)
  }, [data])

  const handleUploadCsv = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const parsed = parseNutaCloudCsv(text)
    if (!parsed.length) {
      setCsvStatus({ type: 'gagal', text: 'CSV tidak memiliki kolom nama menu/item dan qty/jumlah yang valid.' })
      setCsvPreview(null)
      return
    }
    const menuMap = new Map(menus.map((m) => [m.nama.trim().toLowerCase(), m]))
    const faktor = 1 + bufferPct / 100
    const kebutuhan = new Map()
    let cocokMenu = 0
    let porsiCocok = 0
    const takCocok = []

    for (const row of parsed) {
      const m = menuMap.get(row.nama.trim().toLowerCase())
      if (m && m.resep?.length) {
        cocokMenu += 1
        porsiCocok += row.qty
        for (const r of m.resep) {
          const prev = kebutuhan.get(r.bahan_id) || { nama: r.nama, satuan: r.satuan, jumlah: 0 }
          prev.jumlah += Number(r.jumlah) * row.qty * faktor
          kebutuhan.set(r.bahan_id, prev)
        }
      } else {
        takCocok.push(row)
      }
    }
    setCsvPreview({
      fileName: file.name,
      totalBarisMenu: parsed.length,
      cocokMenu,
      porsiCocok,
      takCocok,
      deduksi: [...kebutuhan.values()].sort((a, b) => b.jumlah - a.jumlah),
    })
    setCsvStatus({ type: 'berhasil', text: `Berhasil membaca ${file.name}: ${cocokMenu} menu (${angka(porsiCocok, 0)} porsi) terkonversi ke ${kebutuhan.size} bahan baku (buffer ${bufferPct}%).` })
  }

  if (error) return <Galat pesan={error} onUlang={muat} />
  if (!data) return <Memuat />

  const { ringkasan } = data

  return (
    <section>
      <PageTitle>Dasbor Analitik DS</PageTitle>

      <div className="banner-info-ds">
        <strong>Integrasi Dasbor Data Science (CRISP-DM v2):</strong>{' '}
        {data.transparansi_data?.catatan} Model profil: <code>{data.model_versi}</code>.
      </div>

      {ringkasan.minus > 0 && (
        <div className="banner-anomali" role="alert">
          <strong>Peringatan Anomali:</strong> Terdapat <strong>{ringkasan.minus} bahan</strong> dengan saldo stok negatif. Segera periksa di halaman <strong>Bahan</strong> atau lakukan <strong>Cek Stok Malam</strong>.
        </div>
      )}

      <div className="dashboard-grid">
        <div className={`summary-card ${ringkasan.kritis + ringkasan.minus > 0 ? 'warning' : ''}`}>
          <span>Kritis &amp; Anomali Minus</span>
          <strong>{ringkasan.kritis + ringkasan.minus} bahan</strong>
          <small>{ringkasan.minus} minus · {ringkasan.kritis} di bawah Safety Stock</small>
        </div>
        <div className={`summary-card ${ringkasan.menipis > 0 ? 'warning' : ''}`}>
          <span>Stok Menipis (Di Bawah ROP)</span>
          <strong>{ringkasan.menipis} bahan</strong>
          <small>Perlu direncanakan belanja</small>
        </div>
        <div className="summary-card">
          <span>Stok Aman</span>
          <strong>{ringkasan.aman} bahan</strong>
          <small>{ringkasan.tidak_aktif} bahan non-aktif BoM</small>
        </div>
        <div className="summary-card">
          <span>Estimasi Belanja ROP</span>
          <strong>{rupiah(ringkasan.estimasi_total_belanja_rp)}</strong>
          <small>{ringkasan.total_item_perlu_beli} bahan perlu restock (ref. harga 2018)</small>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h2>Parameter Analitik Stok (Dinamis)</h2>
        <div className="analitik-controls">
          <label>
            Basis Laju Pemakaian (Burn Rate)
            <select value={basis} onChange={(e) => setBasis(e.target.value)}>
              <option value="mean">Rata-Rata Keseluruhan (395 Hari Aktif)</option>
              <option value="weekday">Hari Kerja — Weekday (Senin–Kamis)</option>
              <option value="weekend">Akhir Pekan — Weekend (Jumat–Minggu)</option>
            </select>
          </label>
          <label>
            Tingkat Layanan Safety Stock (Z-Score: {zScore})
            <input type="range" min="1.0" max="2.33" step="0.05" value={zScore} onChange={(e) => setZScore(Number(e.target.value))} />
            <small className="muted">1,28 ≈ 90% · 1,65 ≈ 95% (default) · 2,33 ≈ 99%</small>
          </label>
          <label>
            Margin Toleransi Waste Dapur ({bufferPct}%)
            <input type="range" min="0" max="15" step="1" value={bufferPct} onChange={(e) => setBufferPct(Number(e.target.value))} />
            <small className="muted">Rekomendasi hasil uji Minggu 4: 3%–5%</small>
          </label>
        </div>
      </div>

      <div className="analitik-tabs">
        <button type="button" className={`analitik-tab ${tab === 'monitoring' ? 'active' : ''}`} onClick={() => setTab('monitoring')}>
          Monitoring Stok &amp; DOI ({ringkasan.total_bahan})
        </button>
        <button type="button" className={`analitik-tab ${tab === 'chart' ? 'active' : ''}`} onClick={() => setTab('chart')}>
          Grafik Burn Rate &amp; Lonjakan Weekend
        </button>
        <button type="button" className={`analitik-tab ${tab === 'upload' ? 'active' : ''}`} onClick={() => setTab('upload')}>
          Upload CSV NutaCloud &amp; Simulasi BoM
        </button>
      </div>

      {tab === 'monitoring' && (
        <div className="card">
          <h2>Status Persediaan, Safety Stock, ROP &amp; Sisa Umur Stok (DOI)</h2>
          <div className="bahan-filters">
            <label>
              Cari bahan / vendor
              <input type="search" value={pencarian} onChange={(e) => setPencarian(e.target.value)} placeholder="Ketik nama bahan..." />
            </label>
            <label>
              Filter status
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                <option value="semua">Semua status</option>
                <option value="MINUS">Anomali Minus ({ringkasan.minus})</option>
                <option value="KRITIS">Kritis ({ringkasan.kritis})</option>
                <option value="MENIPIS">Menipis ({ringkasan.menipis})</option>
                <option value="AMAN">Aman ({ringkasan.aman})</option>
                <option value="TIDAK_AKTIF">Non-BoM ({ringkasan.tidak_aktif})</option>
              </select>
            </label>
            <label>
              Filter kategori / vendor
              <select value={filterKategori} onChange={(e) => setFilterKategori(e.target.value)}>
                <option value="semua">Semua vendor</option>
                {(data.kategori || []).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
            <span className="muted">{itemsTampil.length} bahan tampil</span>
          </div>

          {!itemsTampil.length ? <Kosong>Tidak ada bahan pada filter ini.</Kosong> : (
            <div className="sticky-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>Bahan &amp; Vendor</th>
                    <th>Stok Saat Ini</th>
                    <th>Burn Rate / Hari</th>
                    <th>Safety Stock</th>
                    <th>Reorder Point</th>
                    <th>Umur Stok (DOI)</th>
                    <th>Saran Beli</th>
                  </tr>
                </thead>
                <tbody>
                  {itemsTampil.map((item) => {
                    const badge = STATUS_LABEL[item.status_analitik] || STATUS_LABEL.AMAN
                    return (
                      <tr key={item.bahan_id} className={item.status_analitik === 'MINUS' ? 'row-anomali' : ''}>
                        <td><span className={`chip ${badge.cls}`}>{badge.text}</span></td>
                        <td>
                          <strong>{item.nama}</strong>
                          <small className="muted">{item.kategori}</small>
                        </td>
                        <td className={item.stok < 0 ? 'stok-negatif-val' : ''}>{angka(item.stok)} {item.satuan}</td>
                        <td>{angka(item.daily_burn_rate)} {item.satuan}</td>
                        <td>{angka(item.safety_stock)} {item.satuan}</td>
                        <td>{angka(item.reorder_point)} {item.satuan}</td>
                        <td>{item.days_of_inventory !== null ? `${angka(item.days_of_inventory, 1)} hari` : '—'}</td>
                        <td>
                          {item.saran_kemasan_beli > 0 ? (
                            <>
                              <strong>{item.saran_kemasan_beli} kemasan</strong>
                              <small className="muted">{rupiah(item.estimasi_biaya_rp)}</small>
                            </>
                          ) : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'chart' && (
        <div className="card">
          <h2>Top 10 Bahan Baku — Daily Burn Rate vs Beban Akhir Pekan (Jumat–Minggu)</h2>
          <p className="muted">Perbandingan rata-rata pemakaian harian (merah) dan lonjakan akhir pekan (emas) dengan buffer waste {bufferPct}%.</p>
          <div className="bar-chart-list">
            {(data.top_burn_rate || []).map((row) => (
              <div key={row.nama} className="bar-item">
                <div>
                  <strong>{row.nama}</strong>
                  <small className="muted">+{angka(row.kenaikan_weekend_pct, 1)}% saat weekend</small>
                </div>
                <div style={{ display: 'grid', gap: 4 }}>
                  <div className="bar-track" title={`Rata-rata: ${angka(row.daily_burn_rate)} ${row.satuan}/hari`}>
                    <div className="bar-fill-primary" style={{ width: `${Math.min(100, (row.daily_burn_rate / maxBurn) * 100)}%` }} />
                  </div>
                  <div className="bar-track" title={`Weekend: ${angka(row.burn_rate_weekend)} ${row.satuan}/hari`}>
                    <div className="bar-fill-weekend" style={{ width: `${Math.min(100, (row.burn_rate_weekend / maxBurn) * 100)}%` }} />
                  </div>
                </div>
                <div>
                  <div><strong>{angka(row.daily_burn_rate, 1)}</strong> {row.satuan}/hr</div>
                  <small className="muted">Weekend: {angka(row.burn_rate_weekend, 1)}</small>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'upload' && (
        <div className="card">
          <h2>Unggah Rekap CSV NutaCloud &amp; Simulasi Pemotongan Stok (BoM)</h2>
          <p className="muted">Unggah file CSV rekap penjualan harian NutaCloud untuk menghitung perkiraan pemakaian bahan baku dengan buffer waste {bufferPct}% sebelum mencatat ke penjualan.</p>
          <label style={{ maxWidth: 420, margin: '12px 0' }}>
            Pilih file CSV NutaCloud
            <input type="file" accept=".csv,text/csv" onChange={handleUploadCsv} />
          </label>
          <StatusAksi status={csvStatus} />
          {csvPreview && (
            <div style={{ marginTop: 16 }}>
              <p><strong>{csvPreview.fileName}</strong>: {csvPreview.cocokMenu} dari {csvPreview.totalBarisMenu} item menu cocok dengan resep database ({angka(csvPreview.porsiCocok, 0)} porsi).</p>
              <div className="sticky-table-scroll" style={{ marginTop: 10 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Bahan Baku</th>
                      <th>Estimasi Pemakaian (termasuk buffer {bufferPct}%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {csvPreview.deduksi.map((d) => (
                      <tr key={d.nama}>
                        <td>{d.nama}</td>
                        <td><strong>{angka(d.jumlah)} {d.satuan}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
