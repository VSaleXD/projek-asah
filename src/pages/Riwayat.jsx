import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, ambilPesan } from '../components/PageState.jsx'
import '../style/riwayat.css'
export default function Riwayat() {
  const [bahan, setBahan] = useState([]); const [rows, setRows] = useState(null); const [filter, setFilter] = useState({ bahan_id: '', dari: '', sampai: '' }); const [error, setError] = useState('')
  const muatBahan = useCallback(() => api.get('/bahan').then((r) => setBahan(r.data.data)).catch((e) => setError(ambilPesan(e))), [])
  const muat = useCallback(() => {
    // Filter opsional yang belum diisi tidak dikirim agar lolos validasi UUID/tanggal.
    const params = Object.fromEntries(Object.entries(filter).filter(([, value]) => value !== ''))
    return api.get('/stok/pergerakan', { params })
      .then((r) => setRows(r.data.data))
      .catch((e) => setError(ambilPesan(e)))
  }, [filter])
  useEffect(() => { muatBahan() }, [muatBahan]); useEffect(() => { muat() }, [muat])
  if (error) return <Galat pesan={error} onUlang={() => { setError(''); muat() }} />; if (!rows) return <Memuat />
  return <section>
    <PageTitle>Riwayat stok</PageTitle>
    <div className="card filters">
      <label>Bahan
        <select value={filter.bahan_id} onChange={(e) => setFilter({ ...filter, bahan_id: e.target.value })}>
          <option value="">Semua bahan</option>
          {bahan.map((b) => <option key={b.id} value={b.id}>{b.nama}</option>)}
        </select>
      </label>
      <label>Dari<input type="date" value={filter.dari} onChange={(e) => setFilter({ ...filter, dari: e.target.value })}/></label>
      <label>Sampai<input type="date" value={filter.sampai} onChange={(e) => setFilter({ ...filter, sampai: e.target.value })}/></label>
    </div>
    {!rows.length ? <Kosong>Tidak ada pergerakan pada filter ini.</Kosong> : <div className="card">
      <p className="riwayat-scroll-hint">Gulir tabel untuk melihat baris dan kolom lainnya.</p>
      <div className="table-wrap refined-table riwayat-table" role="region" aria-label="Tabel riwayat stok" tabIndex={0}>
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
            {rows.map((r) => <tr key={r.id}>
              <td>{r.tanggal}</td>
              <td>{r.nama}</td>
              <td>{r.tipe}</td>
              <td>{r.jumlah} {r.satuan}</td>
              <td>{r.catatan || '-'}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </div>}
  </section>
}
