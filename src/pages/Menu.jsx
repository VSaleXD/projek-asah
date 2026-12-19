import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'
import UiIcon from '../components/UiIcon.jsx'
import '../style/menu.css'

export default function Menu() {
  const [menu, setMenu] = useState(null); const [bahan, setBahan] = useState([]); const [form, setForm] = useState({ nama: '', harga: '' }); const [error, setError] = useState(''); const [status, setStatus] = useState(null)
  const [formTerbuka, setFormTerbuka] = useState(false)
  const muat = useCallback(() => { Promise.all([api.get('/menu'), api.get('/bahan')]).then(([m, b]) => { setMenu(m.data.data); setBahan(b.data.data) }).catch((e) => setError(ambilPesan(e))) }, [])
  useEffect(() => { muat() }, [muat])
  const buatMenu = async (e) => { e.preventDefault(); setStatus({ type: 'memuat', text: 'Menyimpan menu...' }); try { await api.post('/menu', { nama: form.nama, harga: form.harga ? Number(form.harga) : null }); setForm({ nama: '', harga: '' }); setFormTerbuka(false); setStatus({ type: 'berhasil', text: 'Menu berhasil disimpan.' }); muat() } catch (err) { setStatus({ type: 'gagal', text: ambilPesan(err) }) } }
  if (error) return <Galat pesan={error} onUlang={muat} />; if (!menu) return <Memuat />
  return <section><PageTitle aksi={<button className="button" type="button" onClick={() => { setForm({ nama: '', harga: '' }); setStatus(null); setFormTerbuka(true) }}>+ Tambah menu</button>}>Menu & Resep</PageTitle>{formTerbuka && <form className="card form-card master-form" onSubmit={buatMenu}><h2>Tambah menu</h2><label>Nama menu<input value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} required /></label><label>Harga<input type="number" inputMode="decimal" min="0" max="999999999999" step="1" value={form.harga} onChange={(e) => setForm({ ...form, harga: e.target.value })} /></label><div className="toolbar"><button className="button">Simpan menu</button><button className="button secondary" type="button" onClick={() => setFormTerbuka(false)}>Batal</button></div><StatusAksi status={status} /></form>}<div className="card menu-list master-list"><h2>Daftar menu dan resep</h2>{!menu.length ? <Kosong>Belum ada menu.</Kosong> : menu.map((m) => <MenuItem key={m.id} item={m} bahan={bahan} onSaved={muat} />)}</div></section>
}

function MenuItem({ item, bahan, onSaved }) {
  const [harga, setHarga] = useState(item.harga ?? '')
  const [statusHarga, setStatusHarga] = useState(null)
  const simpanHarga = async (e) => {
    e.preventDefault()
    setStatusHarga({ type: 'memuat', text: 'Menyimpan harga...' })
    try {
      await api.patch(`/menu/${item.id}`, { harga: harga === '' ? null : Number(harga) })
      setStatusHarga({ type: 'berhasil', text: 'Harga tersimpan.' })
      onSaved()
    } catch (err) { setStatusHarga({ type: 'gagal', text: ambilPesan(err) }) }
  }
  const [rows, setRows] = useState(item.resep.map((r) => ({ bahan_id: r.bahan_id, jumlah: r.jumlah }))); const [status, setStatus] = useState(null)
  const save = async () => { setStatus({ type: 'memuat', text: 'Menyimpan resep...' }); try { await api.put(`/menu/${item.id}/resep`, { resep: rows.filter((r) => r.bahan_id && Number(r.jumlah) > 0).map((r) => ({ bahan_id: r.bahan_id, jumlah: Number(r.jumlah) })) }); setStatus({ type: 'berhasil', text: 'Resep tersimpan.' }); onSaved() } catch (e) { setStatus({ type: 'gagal', text: ambilPesan(e) }) } }
  return <article className="recipe"><div className="recipe-heading"><div><h2>{item.nama}</h2><p className="muted">{item.harga != null ? `Rp ${Number(item.harga).toLocaleString('id-ID')}` : 'Harga belum diisi'}</p></div><span className={rows.length ? 'chip aman' : 'chip menipis'}>{rows.length ? `${rows.length} bahan` : 'Belum ada resep'}</span></div>{rows.length ? <div className="recipe-summary">{rows.map((r, i) => <span key={`${r.bahan_id}-${i}`}>{bahan.find((b) => b.id === r.bahan_id)?.nama || 'Bahan belum dipilih'}: {r.jumlah || 0} {bahan.find((b) => b.id === r.bahan_id)?.satuan || ''}</span>)}</div> : <p className="muted">Resep belum diisi.</p>}<details><summary>Edit harga</summary><form className="recipe-editor form-card" onSubmit={simpanHarga}><label>Harga (Rp)<input type="number" min="0" max="999999999999" step="1" value={harga} onChange={(e) => setHarga(e.target.value)} placeholder="Belum diisi" /></label><button className="button secondary" disabled={statusHarga?.type === 'memuat'}>Simpan harga</button><StatusAksi status={statusHarga} /></form></details><details><summary>Edit resep</summary><div className="recipe-editor">{rows.map((r, i) => <div className="recipe-row" key={`${r.bahan_id}-${i}`}><select value={r.bahan_id} onChange={(e) => { const next = [...rows]; next[i].bahan_id = e.target.value; setRows(next) }}><option value="">Pilih bahan</option>{bahan.map((b) => <option key={b.id} value={b.id}>{b.nama} ({b.satuan})</option>)}</select><input type="number" inputMode="decimal" step="any" min="0" value={r.jumlah} onChange={(e) => { const next = [...rows]; next[i].jumlah = e.target.value; setRows(next) }} /><button type="button" className="icon-button" onClick={() => setRows(rows.filter((_, n) => n !== i))} aria-label="Hapus bahan">×</button></div>)}<button type="button" className="button secondary" onClick={() => setRows([...rows, { bahan_id: '', jumlah: '' }])}>Tambah bahan</button> <button type="button" className="button" onClick={save}>Simpan resep</button><StatusAksi status={status} /></div></details></article>
}
