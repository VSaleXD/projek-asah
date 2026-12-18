import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'

const awal = { nama: '', satuan: '', kategori: '', stok_minimum: '', stok_target: '', ukuran_kemasan: '1' }
const angka = (n) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(Number(n))

export default function Bahan() {
  const [bahan, setBahan] = useState(null)
  const [form, setForm] = useState(awal)
  const [editId, setEditId] = useState(null)
  const [formTerbuka, setFormTerbuka] = useState(false)
  const [pencarian, setPencarian] = useState('')
  const [filterStatus, setFilterStatus] = useState('semua')
  const [filterKategori, setFilterKategori] = useState('semua')
  const [error, setError] = useState('')
  const [status, setStatus] = useState(null)

  const muat = useCallback(() => {
    setError('')
    api.get('/bahan').then((r) => setBahan(r.data.data)).catch((e) => setError(ambilPesan(e)))
  }, [])
  useEffect(() => { muat() }, [muat])

  const daftarKategori = useMemo(() => {
    const set = new Set((bahan || []).map((item) => item.kategori || 'Tanpa kategori'))
    return [...set].sort()
  }, [bahan])

  const bahanMinus = useMemo(() => (bahan || []).filter((item) => Number(item.stok) < 0), [bahan])

  const bahanTampil = useMemo(() => {
    const kataKunci = pencarian.trim().toLocaleLowerCase('id-ID')
    return (bahan || []).filter((item) => {
      const cocokNama =
        item.nama.toLocaleLowerCase('id-ID').includes(kataKunci) ||
        String(item.kategori || '').toLocaleLowerCase('id-ID').includes(kataKunci)
      const isMinus = Number(item.stok) < 0
      const cocokStatus =
        filterStatus === 'semua' ||
        (filterStatus === 'minus' ? isMinus : item.status === filterStatus)
      const kat = item.kategori || 'Tanpa kategori'
      const cocokKat = filterKategori === 'semua' || kat === filterKategori
      return cocokNama && cocokStatus && cocokKat
    })
  }, [bahan, filterStatus, filterKategori, pencarian])

  const ubah = (e) => setForm({ ...form, [e.target.name]: e.target.value })
  const simpan = async (e) => {
    e.preventDefault(); setStatus({ type: 'memuat', text: 'Menyimpan bahan...' })
    try {
      const data = { ...form, stok_minimum: Number(form.stok_minimum), stok_target: Number(form.stok_target), ukuran_kemasan: Number(form.ukuran_kemasan) }
      if (editId) {
        await api.patch(`/bahan/${editId}`, { ...data, stok: Number(form.stok) })
      } else {
        await api.post('/bahan', data)
      }
      setForm(awal); setEditId(null); setFormTerbuka(false); setStatus({ type: 'berhasil', text: editId ? 'Bahan berhasil diperbarui.' : 'Bahan berhasil disimpan.' }); muat()
    } catch (err) { setStatus({ type: 'gagal', text: ambilPesan(err) }) }
  }
  const mulaiEdit = (item) => {
    setEditId(item.id)
    setFormTerbuka(true)
    setForm({ nama: item.nama, satuan: item.satuan, kategori: item.kategori || '', stok_minimum: item.stok_minimum, stok_target: item.stok_target, ukuran_kemasan: item.ukuran_kemasan, stok: Math.max(0, Number(item.stok)) })
    setStatus(null)
  }
  const batalEdit = () => { setEditId(null); setForm(awal); setFormTerbuka(false); setStatus(null) }
  const bukaTambah = () => { setEditId(null); setForm(awal); setStatus(null); setFormTerbuka(true) }

  if (error) return <Galat pesan={error} onUlang={muat} />
  if (!bahan) return <Memuat />

  return (
    <section>
      <PageTitle aksi={<button className="button" type="button" onClick={bukaTambah}>+ Tambah bahan</button>}>Bahan</PageTitle>

      {bahanMinus.length > 0 && (
        <div className="banner-anomali" role="alert">
          <strong>Anomali Stok Minus Terdeteksi ({bahanMinus.length} bahan):</strong>{' '}
          {bahanMinus.map((b) => `${b.nama} (${angka(b.stok)} ${b.satuan})`).join(', ')}.{' '}
          Kemungkinan terjadi input penjualan melebihi saldo atau stok awal belum dikalibrasi. Lakukan <strong>Cek Stok Malam</strong> atau klik <strong>Edit</strong> untuk koreksi fisik.
        </div>
      )}

      {formTerbuka && (
        <form className="card form-card master-form" onSubmit={simpan}>
          <h2>{editId ? 'Edit bahan' : 'Tambah bahan'}</h2>
          {['nama', 'satuan', 'kategori'].map((name) => (
            <label key={name}>
              {name[0].toUpperCase() + name.slice(1)}
              <input name={name} value={form[name]} onChange={ubah} required={name !== 'kategori'} />
            </label>
          ))}
          <div className="form-grid">
            {[...(editId ? [['stok', 'Stok saat ini']] : []), ['stok_minimum', 'Minimum'], ['stok_target', 'Target'], ['ukuran_kemasan', 'Ukuran kemasan']].map(([name, label]) => (
              <label key={name}>
                {label}
                <input name={name} type="number" inputMode="decimal" min="0" step="any" value={form[name]} onChange={ubah} required />
              </label>
            ))}
          </div>
          <div className="toolbar">
            <button className="button" type="submit">{editId ? 'Simpan perubahan' : 'Simpan bahan'}</button>
            <button className="button secondary" type="button" onClick={batalEdit}>Batal</button>
          </div>
          <StatusAksi status={status} />
        </form>
      )}

      <div className="card master-list">
        <h2>Daftar bahan</h2>
        {!bahan.length ? <Kosong>Belum ada bahan.</Kosong> : (
          <>
            <div className="bahan-filters">
              <label>
                Cari bahan / supplier
                <input type="search" value={pencarian} onChange={(e) => setPencarian(e.target.value)} placeholder="Ketik nama bahan atau kategori" />
              </label>
              <label>
                Filter status
                <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                  <option value="semua">Semua status</option>
                  <option value="minus">Anomali Minus ({bahanMinus.length})</option>
                  <option value="menipis">Menipis</option>
                  <option value="aman">Aman</option>
                </select>
              </label>
              <label>
                Filter kategori / vendor
                <select value={filterKategori} onChange={(e) => setFilterKategori(e.target.value)}>
                  <option value="semua">Semua kategori</option>
                  {daftarKategori.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </label>
              <span className="muted">{bahanTampil.length} dari {bahan.length} bahan</span>
            </div>

            {!bahanTampil.length ? <Kosong>Tidak ada bahan yang cocok dengan filter.</Kosong> : (
              <div className="sticky-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Bahan</th>
                      <th>Stok saat ini</th>
                      <th>Minimum</th>
                      <th>Target</th>
                      <th>Kemasan</th>
                      <th>Status</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bahanTampil.map((b) => {
                      const isMinus = Number(b.stok) < 0
                      return (
                        <tr key={b.id} className={isMinus ? 'row-anomali' : ''}>
                          <td>
                            {b.nama}
                            <small className="muted">{b.kategori || 'Tanpa kategori'}</small>
                          </td>
                          <td className={isMinus ? 'stok-negatif-val' : ''}>{angka(b.stok)} {b.satuan}</td>
                          <td>{angka(b.stok_minimum)} {b.satuan}</td>
                          <td>{angka(b.stok_target)} {b.satuan}</td>
                          <td>{angka(b.ukuran_kemasan)} {b.satuan}</td>
                          <td>
                            {isMinus
                              ? <span className="chip minus">⚠ Minus</span>
                              : <span className={`chip ${b.status}`}>{b.status === 'menipis' ? '▲ Menipis' : '✓ Aman'}</span>}
                          </td>
                          <td>
                            <button className="button secondary small-button" type="button" onClick={() => mulaiEdit(b)}>Edit</button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
