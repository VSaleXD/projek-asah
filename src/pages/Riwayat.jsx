import Pagination from '../components/Pagination.jsx'
import usePagination from '../hooks/usePagination.js'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, ambilPesan } from '../components/PageState.jsx'
import '../style/riwayat.css'

const BATAS_RIWAYAT = 500 // Batas parameter limit yang sudah didukung API.
const FILTER_AWAL = { bahan_id: '', dari: '', sampai: '' }

export default function Riwayat() {
  const [bahan, setBahan] = useState([])
  const [rows, setRows] = useState(null)
  const [filter, setFilter] = useState(FILTER_AWAL)
  const [error, setError] = useState('')
  const [errorBahan, setErrorBahan] = useState('')
  const [ulang, setUlang] = useState(0)
  const [ulangBahan, setUlangBahan] = useState(0)
  const tableRef = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/bahan', { signal: controller.signal })
      .then((r) => { if (!controller.signal.aborted) setBahan(r.data.data) })
      .catch((e) => { if (!controller.signal.aborted) setErrorBahan(ambilPesan(e)) })
    return () => controller.abort()
  }, [ulangBahan])

  useEffect(() => {
    const controller = new AbortController()
    // Filter kosong tidak dikirim agar tetap sesuai validasi UUID/tanggal backend.
    const params = {
      ...Object.fromEntries(Object.entries(filter).filter(([, value]) => value !== '')),
      limit: BATAS_RIWAYAT,
    }
    api.get('/stok/pergerakan', { params, signal: controller.signal })
      .then((r) => { if (!controller.signal.aborted) setRows(r.data.data) })
      .catch((e) => { if (!controller.signal.aborted) setError(ambilPesan(e)) })
    return () => controller.abort()
  }, [filter, ulang])

  const halaman = usePagination(rows || [])
  const total = halaman.total

  function ubahFilter(nama, nilai) {
    if (filter[nama] === nilai) return
    setFilter((prev) => ({ ...prev, [nama]: nilai }))
    halaman.reset()
    setError('')
    setRows(null)
  }

  function cobaLagi() {
    setError('')
    setRows(null)
    halaman.reset()
    setUlang((prev) => prev + 1)
  }

  return <section className="riwayat-page">
    <PageTitle>Riwayat stok</PageTitle>
    <div className="card filters">
      <label>Bahan
        <select aria-label="Bahan" value={filter.bahan_id} onChange={(e) => ubahFilter('bahan_id', e.target.value)}>
          <option value="">Semua bahan</option>
          {bahan.map((b) => <option key={b.id} value={b.id}>{b.nama}</option>)}
        </select>
      </label>
      <label>Dari<input type="date" value={filter.dari} onChange={(e) => ubahFilter('dari', e.target.value)}/></label>
      <label>Sampai<input type="date" value={filter.sampai} onChange={(e) => ubahFilter('sampai', e.target.value)}/></label>
    </div>

    {errorBahan && <Galat pesan={errorBahan} onUlang={() => {
      setErrorBahan('')
      setUlangBahan((prev) => prev + 1)
    }}/>}

    {error ? <Galat pesan={error} onUlang={cobaLagi}/>
      : rows === null ? <Memuat/>
      : !total ? <Kosong>Tidak ada pergerakan pada filter ini.</Kosong>
      : <div className="card">
        <p className="riwayat-scroll-hint">Gulir tabel untuk melihat baris dan kolom lainnya.</p>
        <div ref={tableRef} className="table-wrap refined-table riwayat-table pagination-scroll-target" role="region" aria-label="Tabel riwayat stok" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Tanggal</th>
                <th scope="col">Bahan</th>
                <th scope="col">Jenis</th>
                <th scope="col">Jumlah</th>
                <th scope="col">Catatan</th>
              </tr>
            </thead>
            <tbody>
              {halaman.items.map((r) => <tr key={r.id}>
                <td>{r.tanggal}</td>
                <td>{r.nama}</td>
                <td>{r.tipe}</td>
                <td>{r.jumlah} {r.satuan}</td>
                <td>{r.catatan || '-'}</td>
              </tr>)}
            </tbody>
          </table>
        </div>

        <Pagination pagination={halaman} label="Riwayat stok" scrollRef={tableRef}/>
        {total === BATAS_RIWAYAT && <p className="riwayat-limit-note">Menampilkan hingga 500 catatan terbaru sesuai filter. Persempit rentang tanggal untuk melihat catatan yang lebih lama.</p>}
      </div>}
  </section>
}
