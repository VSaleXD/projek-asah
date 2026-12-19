import Pagination from '../components/Pagination.jsx'
import usePagination from '../hooks/usePagination.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'
import UiIcon from '../components/UiIcon.jsx'
import StockBadge from '../components/StockBadge.jsx'
import { ringkasStok, statusStok } from '../utils/stockStatus.js'
import '../style/dashboard.css'

const awal = { nama: '', satuan: '', kategori: '', stok_minimum: '', stok_target: '', ukuran_kemasan: '1' }
const angka = (n) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(Number(n))

export default function Bahan() {
  const [bahan, setBahan] = useState(null)
  const [form, setForm] = useState(awal)
  const [editId, setEditId] = useState(null)
  const [formTerbuka, setFormTerbuka] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(null)
  const [cari, setCari] = useState('')
  const [filterStatus, setFilterStatus] = useState('semua')
  const muat = useCallback((force = false) => {
    setError('')
    api.get('/bahan').then((r) => setBahan(r.data.data)).catch((e) => setError(ambilPesan(e)))
  }, [])
  useEffect(() => { muat() }, [muat])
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
    setForm({ nama: item.nama, satuan: item.satuan, kategori: item.kategori || '', stok_minimum: item.stok_minimum, stok_target: item.stok_target, ukuran_kemasan: item.ukuran_kemasan, stok: item.stok })
    setStatus(null)
  }
  const batalEdit = () => { setEditId(null); setForm(awal); setFormTerbuka(false); setStatus(null) }
  const bukaTambah = () => { setEditId(null); setForm(awal); setStatus(null); setFormTerbuka(true) }
  const keyword = cari.trim().toLocaleLowerCase('id-ID')
  const tampil = (bahan || []).filter((b) =>
    (filterStatus === 'semua' || (b.aktif && statusStok(b) === filterStatus)) &&
    (b.nama + ' ' + (b.kategori || '')).toLocaleLowerCase('id-ID').includes(keyword)
  )
  const listRef = useRef(null)
  const halaman = usePagination(tampil)
  if (error) return <Galat pesan={error} onUlang={muat} />
  if (!bahan) return <Memuat />
  const stats = ringkasStok(bahan)
  const cards = [
    { label: 'Total bahan', value: stats.total, note: 'Seluruh bahan yang dipantau', icon: 'box', tone: 'stat-primary' },
    { label: 'Stok aman', value: stats.aman, note: 'Stok mencukupi batas minimum', icon: 'tick', tone: 'stat-green' },
    { label: 'Stok menipis', value: stats.menipis, note: 'Di bawah batas minimum', icon: 'alert', tone: 'stat-gold' },
    { label: 'Stok habis', value: stats.habis, note: 'Jumlah stok nol atau kurang', icon: 'empty', tone: '' },
  ]

  return <section className="inventory-page">
    <PageTitle aksi={
      <div className="inventory-actions">
        <label className="search-field"><UiIcon name="search" size={18}/><input type="search" aria-label="Cari bahan" placeholder="Cari nama atau kategori…" value={cari} onChange={(e) => { setCari(e.target.value); halaman.reset() }}/></label>
        <button className="button cashier-action" type="button" onClick={bukaTambah}><UiIcon name="plus" size={19}/> Tambah bahan</button>
      </div>
    }>Bahan</PageTitle>
    <div className="stats-grid inventory-stats">
      {cards.map((card) => <div className={'stat-card ' + card.tone} key={card.label}>
        <div className="stat-top">{card.label}</div>
        <div className="stat-main"><div><strong>{angka(card.value)}</strong><span className="stat-unit"> bahan</span></div><span className="stat-icon"><UiIcon name={card.icon} size={25}/></span></div>
        <small>{card.note}</small>
      </div>)}
    </div>
    {formTerbuka && <form className="card form-card master-form" onSubmit={simpan}>
      <h2>{editId ? 'Edit bahan' : 'Tambah bahan'}</h2>
      {['nama', 'satuan', 'kategori'].map((name) => <label key={name}>{name[0].toUpperCase() + name.slice(1)}
        <input name={name} value={form[name]} onChange={ubah} required={name !== 'kategori'}/></label>)}
      <div className="form-grid">{[...(editId ? [['stok', 'Stok saat ini']] : []), ['stok_minimum', 'Minimum'], ['stok_target', 'Target'], ['ukuran_kemasan', 'Ukuran kemasan']].map(([name, label]) => <label key={name}>{label}
        <input name={name} type="number" inputMode="decimal" min="0" step="any" value={form[name]} onChange={ubah} required/></label>)}</div>
      <div className="toolbar"><button className="button" type="submit">{editId ? 'Simpan perubahan' : 'Simpan bahan'}</button><button className="button secondary" type="button" onClick={batalEdit}>Batal</button></div>
      <StatusAksi status={status}/>
    </form>}
    {!formTerbuka && <StatusAksi status={status}/>}
    <div className="card master-list">
      <div className="panel-heading"><div><h2>Daftar bahan</h2><p className="muted">Kelola stok, satuan, dan kebutuhan pembelian.</p></div></div>
      <div className="inventory-toolbar">
        <label>Status stok
          <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); halaman.reset() }}>
            <option value="semua">Semua status</option><option value="aman">Aman</option><option value="menipis">Menipis</option><option value="habis">Habis</option>
          </select>
        </label>
        <p className="muted">{tampil.length} dari {bahan.length} bahan</p>
      </div>
      {!!tampil.length && <p className="table-scroll-hint">Gulir tabel untuk melihat baris dan kolom lainnya.</p>}
      {!tampil.length ? <Kosong>{bahan.length ? 'Tidak ada bahan yang cocok dengan pencarian.' : 'Belum ada bahan.'}</Kosong> :
      <div ref={listRef} className="table-wrap refined-table inventory-table pagination-scroll-target" role="region" aria-label="Tabel daftar bahan" tabIndex={0}><table>
        <thead><tr><th scope="col">Bahan</th><th scope="col">Stok saat ini</th><th scope="col">Minimum</th><th scope="col">Target</th><th scope="col">Kemasan</th><th scope="col">Status</th><th scope="col">Aksi</th></tr></thead>
        <tbody>{halaman.items.map((b) => <tr key={b.id}>
          <td><strong>{b.nama}</strong><small>{b.kategori || 'Tanpa kategori'}{!b.aktif ? ' · Nonaktif' : ''}</small></td>
          <td>{angka(b.stok)} {b.satuan}</td><td>{angka(b.stok_minimum)} {b.satuan}</td><td>{angka(b.stok_target)} {b.satuan}</td><td>{angka(b.ukuran_kemasan)} {b.satuan}</td>
          <td><StockBadge bahan={b}/></td><td><button className="button secondary small-button" type="button" onClick={() => mulaiEdit(b)}><UiIcon name="edit" size={15}/> Edit</button></td>
        </tr>)}</tbody>
      </table></div>}
      <Pagination pagination={halaman} label="Daftar bahan" unit="bahan" scrollRef={listRef}/>
    </div>
  </section>
}
