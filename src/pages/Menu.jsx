import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'

export default function Menu() {
  const [menu, setMenu] = useState(null)
  const [bahan, setBahan] = useState(null)
  const [bahanError, setBahanError] = useState('')
  const [form, setForm] = useState({ nama: '', harga: '' })
  const [error, setError] = useState('')
  const [status, setStatus] = useState(null)
  const [formTerbuka, setFormTerbuka] = useState(false)
  const mounted = useRef(false)
  const menuRequest = useRef(null)
  const menuVersion = useRef(0)
  const bahanRequest = useRef(null)

  const muat = useCallback((force = false) => {
    if (!force && menuRequest.current) return menuRequest.current
    const version = ++menuVersion.current
    const pending = api.get('/menu')
      .then((r) => {
        if (!mounted.current || version !== menuVersion.current) return
        setMenu(r.data.data)
        setError('')
      })
      .catch((e) => {
        if (mounted.current && version === menuVersion.current) setError(ambilPesan(e))
      })
      .finally(() => {
        if (menuRequest.current === pending) menuRequest.current = null
      })
    menuRequest.current = pending
    return pending
  }, [])

  useEffect(() => {
    mounted.current = true
    muat()
    return () => { mounted.current = false }
  }, [muat])

  const muatUlang = useCallback(() => {
    setError('')
    return muat(true)
  }, [muat])


  const muatBahan = useCallback(() => {
    if (bahan !== null) return
    if (bahanRequest.current) return bahanRequest.current

    setBahanError('')
    const pending = api.get('/bahan')
      .then((r) => { if (mounted.current) setBahan(r.data.data) })
      .catch((e) => { if (mounted.current) setBahanError(ambilPesan(e)) })
      .finally(() => { bahanRequest.current = null })
    bahanRequest.current = pending
    return pending
  }, [bahan])

  const bahanById = useMemo(() => new Map((bahan || []).map((b) => [b.id, b])), [bahan])
  const setelahSimpan = useCallback(() => muat(true), [muat])

  const buatMenu = async (e) => {
    e.preventDefault()
    setStatus({ type: 'memuat', text: 'Menyimpan menu...' })
    try {
      await api.post('/menu', { nama: form.nama, harga: form.harga ? Number(form.harga) : null })
      setForm({ nama: '', harga: '' })
      setFormTerbuka(false)
      setStatus({ type: 'berhasil', text: 'Menu berhasil disimpan.' })
      setelahSimpan()
    } catch (err) {
      setStatus({ type: 'gagal', text: ambilPesan(err) })
    }
  }

  if (error) return <Galat pesan={error} onUlang={muatUlang}/>
  if (!menu) return <Memuat/>

  return <section>
    <PageTitle aksi={<button className="button" type="button" onClick={() => {
      setForm({ nama: '', harga: '' })
      setStatus(null)
      setFormTerbuka(true)
    }}>+ Tambah menu</button>}>Menu &amp; Resep</PageTitle>

    {formTerbuka && <form className="card form-card master-form" onSubmit={buatMenu}>
      <h2>Tambah menu</h2>
      <label>Nama menu<input value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} required/></label>
      <label>Harga<input type="number" inputMode="decimal" min="0" max="999999999999" step="1" value={form.harga} onChange={(e) => setForm({ ...form, harga: e.target.value })}/></label>
      <div className="toolbar">
        <button className="button" disabled={status?.type === 'memuat'}>Simpan menu</button>
        <button className="button secondary" type="button" onClick={() => setFormTerbuka(false)}>Batal</button>
      </div>
      <StatusAksi status={status}/>
    </form>}
    {!formTerbuka && <StatusAksi status={status}/>}
    <div className="card menu-list master-list">
      <h2>Daftar menu dan resep</h2>
      {!menu.length ? <Kosong>Belum ada menu.</Kosong> : menu.map((m) =>
        <MenuItem key={m.id} item={m} bahan={bahan} bahanById={bahanById} bahanError={bahanError} muatBahan={muatBahan} onSaved={setelahSimpan}/>
      )}
    </div>
  </section>
}

const MenuItem = memo(function MenuItem({ item, bahan, bahanById, bahanError, muatBahan, onSaved }) {
  const [harga, setHarga] = useState(item.harga ?? '')
  const [statusHarga, setStatusHarga] = useState(null)
  const [hargaTerbuka, setHargaTerbuka] = useState(false)
  const [resepTerbuka, setResepTerbuka] = useState(false)
  const [rows, setRows] = useState(() => item.resep.map((r) => ({ bahan_id: r.bahan_id, jumlah: r.jumlah })))
  const [status, setStatus] = useState(null)
  const resepById = useMemo(() => new Map(item.resep.map((r) => [r.bahan_id, r])), [item.resep])

  const simpanHarga = async (e) => {
    e.preventDefault()
    setStatusHarga({ type: 'memuat', text: 'Menyimpan harga...' })
    try {
      await api.patch(`/menu/${item.id}`, { harga: harga === '' ? null : Number(harga) })
      setStatusHarga({ type: 'berhasil', text: 'Harga tersimpan.' })
      onSaved()
    } catch (err) {
      setStatusHarga({ type: 'gagal', text: ambilPesan(err) })
    }
  }

  const save = async () => {
    setStatus({ type: 'memuat', text: 'Menyimpan resep...' })
    try {
      await api.put(`/menu/${item.id}/resep`, {
        resep: rows.filter((r) => r.bahan_id && Number(r.jumlah) > 0)
          .map((r) => ({ bahan_id: r.bahan_id, jumlah: Number(r.jumlah) })),
      })
      setStatus({ type: 'berhasil', text: 'Resep tersimpan.' })
      onSaved()
    } catch (e) {
      setStatus({ type: 'gagal', text: ambilPesan(e) })
    }
  }

  const ubahRow = (i, perubahan) => {
    setRows((prev) => prev.map((r, index) => index === i ? { ...r, ...perubahan } : r))
  }

  return <article className="recipe">
    <div className="recipe-heading">
      <div>
        <h2>{item.nama}</h2>
        <p className="muted">{item.harga != null ? `Rp ${Number(item.harga).toLocaleString('id-ID')}` : 'Harga belum diisi'}</p>
      </div>
      <span className={rows.length ? 'chip aman' : 'chip menipis'}>{rows.length ? `${rows.length} bahan` : 'Belum ada resep'}</span>
    </div>

    {rows.length ? <div className="recipe-summary">{rows.map((r, i) => {
      const b = bahanById.get(r.bahan_id) || resepById.get(r.bahan_id)
      return <span key={`${r.bahan_id}-${i}`}>{b?.nama || 'Bahan belum dipilih'}: {r.jumlah || 0} {b?.satuan || ''}</span>
    })}</div> : <p className="muted">Resep belum diisi.</p>}

    <details onToggle={(e) => setHargaTerbuka(e.currentTarget.open)}>
      <summary>Edit harga</summary>
      {hargaTerbuka && <form className="recipe-editor form-card" onSubmit={simpanHarga}>
        <label>Harga (Rp)<input type="number" min="0" max="999999999999" step="1" value={harga} onChange={(e) => setHarga(e.target.value)} placeholder="Belum diisi"/></label>
        <button className="button secondary" disabled={statusHarga?.type === 'memuat'}>Simpan harga</button>
        <StatusAksi status={statusHarga}/>
      </form>}
    </details>

    <details onToggle={(e) => {
      const open = e.currentTarget.open
      setResepTerbuka(open)
      if (open) muatBahan()
    }}>
      <summary>Edit resep</summary>
      {resepTerbuka && (bahanError ? <Galat pesan={bahanError} onUlang={muatBahan}/> : bahan === null ? <Memuat teks="Memuat daftar bahan..."/> :
        <div className="recipe-editor">
          {rows.map((r, i) => <div className="recipe-row" key={i}>
            <select aria-label={`Bahan resep ${i + 1}`} value={r.bahan_id} onChange={(e) => ubahRow(i, { bahan_id: e.target.value })}>
              <option value="">Pilih bahan</option>{bahan.map((b) => <option key={b.id} value={b.id}>{b.nama} ({b.satuan})</option>)}
            </select>
            <input aria-label={`Jumlah bahan ${i + 1}`} type="number" inputMode="decimal" step="any" min="0" value={r.jumlah} onChange={(e) => ubahRow(i, { jumlah: e.target.value })}/>
            <button type="button" className="icon-button" onClick={() => setRows((prev) => prev.filter((_, n) => n !== i))} aria-label="Hapus bahan">×</button>
          </div>)}
          <button type="button" className="button secondary" onClick={() => setRows((prev) => [...prev, { bahan_id: '', jumlah: '' }])}>Tambah bahan</button>{' '}
          <button type="button" className="button" disabled={status?.type === 'memuat'} onClick={save}>Simpan resep</button>
          <StatusAksi status={status}/>
        </div>)}
    </details>
  </article>
})
