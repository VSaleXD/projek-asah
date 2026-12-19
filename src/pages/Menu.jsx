import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'
import UiIcon from '../components/UiIcon.jsx'
import '../style/menu.css'

const rupiah = (harga) => harga == null ? 'Harga belum diisi' : 'Rp ' + Number(harga).toLocaleString('id-ID')
const angka = (nilai) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(Number(nilai))
const kosongMenu = { nama: '', harga: '' }

function filterMenu(menu, cari, filter) {
  const q = cari.trim().toLocaleLowerCase('id-ID')
  return (menu || []).filter((m) =>
    (!q || m.nama.toLocaleLowerCase('id-ID').includes(q)) &&
    (filter === 'ada' ? m.resep.length > 0 : m.resep.length === 0)
  )
}

function ResepBadge({ resep }) {
  return <span className={'chip ' + (resep.length ? 'aman' : 'menipis')}>
    <span className="chip-dot" aria-hidden="true"/>
    {resep.length ? resep.length + ' bahan' : 'Belum ada resep'}
  </span>
}

export default function Menu() {
  const [menu, setMenu] = useState(null)
  const [bahan, setBahan] = useState(null)
  const [bahanError, setBahanError] = useState('')
  const [error, setError] = useState('')
  const [cari, setCari] = useState('')
  const [filter, setFilter] = useState('ada')
  const [selectedId, setSelectedId] = useState(null)
  const [mobileDetail, setMobileDetail] = useState(false)
  const [mode, setMode] = useState('detail')
  const [form, setForm] = useState(kosongMenu)
  const [harga, setHarga] = useState('')
  const [rows, setRows] = useState([])
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState(null)
  const mounted = useRef(false)
  const menuRequest = useRef(null)
  const menuVersion = useRef(0)
  const bahanRequest = useRef(null)
  const saving = useRef(false)
  const detailHeading = useRef(null)
  const masterList = useRef(null)
  const searchInput = useRef(null)
  const restoreListFocus = useRef(false)

  // Deduplicate pemuatan awal, termasuk effect kedua di StrictMode.
  // Setelah penyimpanan, ambil ulang daftar agar harga dan jumlah bahan mutakhir.
  const muat = useCallback((force = false) => {
    if (!force && menuRequest.current) return menuRequest.current
    const version = ++menuVersion.current
    const pending = api.get('/menu')
      .then((r) => {
        const data = r.data.data
        if (mounted.current && version === menuVersion.current) {
          setMenu(data)
          setSelectedId((id) => data.some((m) => m.id === id) ? id : data.find((m) => m.resep.length > 0)?.id ?? null)
          setError('')
        }
        return data
      })
      .catch((e) => {
        if (mounted.current && version === menuVersion.current) setError(ambilPesan(e))
        return null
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

  // Endpoint menu sudah memuat nama dan satuan resep.
  // Bahan lengkap baru diminta saat editor resep dibuka.
  const muatBahan = useCallback(() => {
    if (bahan !== null || bahanRequest.current) return bahanRequest.current
    setBahanError('')
    const pending = api.get('/bahan')
      .then((r) => { if (mounted.current) setBahan(r.data.data) })
      .catch((e) => { if (mounted.current) setBahanError(ambilPesan(e)) })
      .finally(() => { bahanRequest.current = null })
    bahanRequest.current = pending
    return pending
  }, [bahan])

  const selected = useMemo(() => menu?.find((m) => m.id === selectedId) ?? null, [menu, selectedId])
  const counts = useMemo(() => {
    const total = menu?.length ?? 0
    const ada = menu?.filter((m) => m.resep.length > 0).length ?? 0
    return { total, ada, belum: total - ada }
  }, [menu])
  const visible = useMemo(() => filterMenu(menu, cari, filter), [menu, cari, filter])
  const busy = status?.type === 'memuat'
  const isAdding = mode === 'tambah'
  const selectedInResults = visible.some((m) => m.id === selectedId)

  // Pada layar kecil, buka seperti halaman detail dan pulihkan fokus saat kembali.
  useEffect(() => {
    if (!window.matchMedia('(max-width: 1049px)').matches) return
    if (mobileDetail) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      detailHeading.current?.focus({ preventScroll: true })
    } else if (restoreListFocus.current) {
      restoreListFocus.current = false
      const target = masterList.current?.querySelector('[aria-pressed="true"]')
      ;(target || searchInput.current)?.focus()
    }
  }, [mobileDetail, selectedId, isAdding])

  // Saat hasil penyimpanan memindahkan menu ke filter lain, tampilkan kembali
  // baris yang aktif tanpa menggeser halaman atau panel detail di desktop.
  useEffect(() => {
    if (!window.matchMedia('(min-width: 1050px)').matches || isAdding) return
    const list = masterList.current
    const active = list?.querySelector('[aria-pressed="true"]')
    if (!active) return
    const area = list.getBoundingClientRect()
    const row = active.getBoundingClientRect()
    if (row.top < area.top) list.scrollTop += row.top - area.top - 4
    else if (row.bottom > area.bottom) list.scrollTop += row.bottom - area.bottom + 4
  }, [menu, selectedId, filter, isAdding])

  function bolehPindah() {
    if (saving.current) return false
    return !dirty || window.confirm('Perubahan belum disimpan. Buang perubahan?')
  }

  function resetEditor() {
    setMode('detail')
    setDirty(false)
    setStatus(null)
  }

  function resetListScroll() {
    const list = masterList.current
    if (!list) return
    list.scrollTop = 0
    if (window.matchMedia('(max-width: 1049px)').matches) {
      const panel = list.closest('.menu-master')
      const top = window.matchMedia('(max-width: 899px)').matches ? 76 : 16
      if (panel && panel.getBoundingClientRect().top < top) {
        panel.scrollIntoView({ block: 'start', behavior: 'instant' })
      }
    }
  }

  function ubahFilter(value) {
    if (value === filter) return
    setFilter(value)
    resetListScroll()
    // Saat mengedit, biarkan panel detail tetap terbuka agar draft tidak hilang.
    if (mode === 'detail') {
      const hasil = filterMenu(menu, cari, value)
      setSelectedId((id) => hasil.some((m) => m.id === id) ? id : hasil[0]?.id ?? null)
      setStatus(null)
    }
  }

  function ubahPencarian(value) {
    setCari(value)
    resetListScroll()
    if (mode === 'detail') {
      const hasil = filterMenu(menu, value, filter)
      setSelectedId((id) => hasil.some((m) => m.id === id) ? id : hasil[0]?.id ?? null)
      setStatus(null)
    }
  }

  function pilihMenu(id) {
    if (id === selectedId && !isAdding) {
      setMobileDetail(true)
      return
    }
    if (!bolehPindah()) return
    resetEditor()
    setSelectedId(id)
    setMobileDetail(true)
  }

  function kembali() {
    if (!bolehPindah()) return
    resetEditor()
    restoreListFocus.current = true
    setMobileDetail(false)
  }

  function bukaTambah() {
    if (!bolehPindah()) return
    setForm(kosongMenu)
    setDirty(false)
    setStatus(null)
    setMode('tambah')
    setMobileDetail(true)
  }

  function editHarga() {
    if (!selected || !bolehPindah()) return
    setHarga(selected.harga ?? '')
    setDirty(false)
    setStatus(null)
    setMode('harga')
  }

  function editResep() {
    if (!selected || !bolehPindah()) return
    setRows(selected.resep.map((r) => ({ bahan_id: r.bahan_id, jumlah: r.jumlah })))
    setDirty(false)
    setStatus(null)
    setMode('resep')
    muatBahan()
  }

  function batal() {
    if (!bolehPindah()) return
    resetEditor()
    if (!selected) {
      restoreListFocus.current = true
      setMobileDetail(false)
    }
  }

  async function simpan(aksi, pesan, after) {
    if (saving.current) return
    saving.current = true
    setStatus({ type: 'memuat', text: 'Menyimpan perubahan...' })
    try {
      const result = await aksi()
      // Metode, endpoint, dan validasi transaksi tetap sama.
      const data = await muat(true)
      if (!mounted.current) return
      after?.(result, data)
      setMode('detail')
      setDirty(false)
      setStatus(data
        ? { type: 'berhasil', text: pesan }
        : { type: 'peringatan', text: pesan + ' Daftar belum berhasil dimuat ulang.' })
    } catch (e) {
      if (mounted.current) setStatus({ type: 'gagal', text: ambilPesan(e) })
    } finally {
      saving.current = false
    }
  }

  function buatMenu(e) {
    e.preventDefault()
    simpan(
      () => api.post('/menu', { nama: form.nama, harga: form.harga ? Number(form.harga) : null }),
      'Menu berhasil disimpan.',
      (result) => {
        setSelectedId(result.data.data.id)
        setCari('')
        setFilter('belum')
        setForm(kosongMenu)
      }
    )
  }

  function simpanHarga(e) {
    e.preventDefault()
    if (!selected) return
    simpan(() => api.patch(`/menu/${selected.id}`, { harga: harga === '' ? null : Number(harga) }), 'Harga tersimpan.')
  }

  function simpanResep(e) {
    e.preventDefault()
    if (!selected) return
    // Jangan membuang baris yang belum lengkap secara diam-diam.
    if (rows.some((r) => !r.bahan_id || !Number.isFinite(Number(r.jumlah)) || Number(r.jumlah) <= 0)) {
      setStatus({ type: 'gagal', text: 'Isi bahan dan jumlah lebih dari nol pada setiap baris, atau hapus baris kosong.' })
      return
    }
    if (new Set(rows.map((r) => r.bahan_id)).size !== rows.length) {
      setStatus({ type: 'gagal', text: 'Gunakan satu baris untuk setiap bahan. Gabungkan jumlah bahan yang sama.' })
      return
    }
    simpan(() => api.put(`/menu/${selected.id}/resep`, {
      resep: rows.map((r) => ({ bahan_id: r.bahan_id, jumlah: Number(r.jumlah) })),
    }), 'Resep tersimpan.', () => {
      const tujuan = rows.length ? 'ada' : 'belum'
      setFilter(tujuan)
    })
  }

  function ubahRow(i, patch) {
    setRows((prev) => prev.map((r, index) => index === i ? { ...r, ...patch } : r))
    setDirty(true)
  }

  if (!menu && error) return <Galat pesan={error} onUlang={muatUlang}/>
  if (!menu) return <Memuat/>

  return <section className={'menu-page' + (mobileDetail ? ' menu-page-detail-open' : '')}>
    <PageTitle subjudul="Cari menu, kelola harga, dan perbarui komposisi resep dalam satu tampilan."
      aksi={<button className="button menu-add-button" type="button" disabled={busy} onClick={bukaTambah}><UiIcon name="plus" size={19}/> Tambah menu</button>}>
      Menu &amp; Resep
    </PageTitle>
    {error && <Galat pesan={error} onUlang={muatUlang}/>}

    <div className={'menu-workspace' + (mobileDetail ? ' mobile-detail-open' : '')}>
      <section className="card menu-master" aria-label="Daftar menu">
        <div className="menu-master-header">
          <div className="menu-master-heading"><h2>Daftar menu</h2><span className="menu-count" role="status">{cari.trim() ? `${visible.length} dari ${counts[filter]}` : counts[filter]} menu</span></div>
          <div className="menu-search">
            <UiIcon name="search" size={19}/>
            <input ref={searchInput} type="search" aria-label="Cari menu" placeholder="Cari nama menu…" value={cari} onChange={(e) => ubahPencarian(e.target.value)}/>
          </div>
          <div className="menu-filter" role="group" aria-label="Filter status resep">
            {[['ada', 'Ada resep', counts.ada], ['belum', 'Belum ada resep', counts.belum]].map(([value, label, count]) =>
              <button type="button" key={value} className={'menu-filter-button' + (filter === value ? ' selected' : '')}
                aria-pressed={filter === value} disabled={busy} onClick={() => ubahFilter(value)}>
                {label}<span className="menu-filter-count">{count}</span>
              </button>
            )}
          </div>
        </div>

        <div className="menu-list-scroll" ref={masterList}>
          {!visible.length ? <div className="menu-no-results">
            <UiIcon name="search" size={28}/>
            <p>{!counts.total ? 'Belum ada menu.' : !counts[filter] ? (filter === 'ada' ? 'Belum ada menu yang memiliki resep.' : 'Semua menu sudah memiliki resep.') : 'Tidak ada menu yang cocok.'}</p>
            {cari.trim() && counts[filter] > 0 && <button type="button" className="button secondary small-button" onClick={() => ubahPencarian('')}>Reset pencarian</button>}
          </div> : <ul className="menu-results">
            {visible.map((m) => {
              const active = !isAdding && m.id === selectedId
              return <li key={m.id}>
                <button type="button" className={'menu-result' + (active ? ' active' : '')}
                  aria-pressed={active} disabled={busy} onClick={() => pilihMenu(m.id)}>
                  <span className="menu-result-main"><strong>{m.nama}</strong><span className="menu-result-price">{rupiah(m.harga)}</span></span>
                  <span className="menu-result-side"><span className={'menu-result-badge' + (m.resep.length ? '' : ' missing')}>{m.resep.length ? m.resep.length + ' bahan' : 'Belum ada'}</span><UiIcon name="arrow" size={17}/></span>
                </button>
              </li>
            })}
          </ul>}
        </div>
      </section>

      <section className="card menu-detail" aria-label="Detail menu">
        <button type="button" className="button secondary menu-detail-back" onClick={kembali} disabled={busy}>
          <UiIcon name="arrow" size={17}/> Daftar menu
        </button>
        {isAdding ? <>
          <div className="menu-detail-header">
            <div><h2 ref={detailHeading} tabIndex={-1}>Tambah menu</h2><p className="muted">Isi nama dan harga jual menu.</p></div>
          </div>
          <form className="form-card menu-editor" onSubmit={buatMenu}>
            <label>Nama menu<input value={form.nama} disabled={busy} onChange={(e) => { setForm({ ...form, nama: e.target.value }); setDirty(true) }} required/></label>
            <label>Harga (Rp)<input type="number" inputMode="numeric" min="0" max="999999999999" step="1" placeholder="Belum diisi" value={form.harga} disabled={busy}
              onChange={(e) => { setForm({ ...form, harga: e.target.value }); setDirty(true) }}/></label>
            <div className="toolbar"><button className="button" disabled={busy}>Simpan menu</button><button className="button secondary" type="button" disabled={busy} onClick={batal}>Batal</button></div>
          </form>
        </> : !selected ? <div className="menu-detail-empty">
          <span className="menu-empty-icon"><UiIcon name="menu" size={31}/></span>
          <h2 ref={detailHeading} tabIndex={-1}>Pilih menu</h2>
          <p className="muted">{counts.total ? 'Pilih salah satu menu untuk melihat harga dan resepnya.' : 'Tambahkan menu terlebih dahulu untuk menyusun resep.'}</p>
          {!counts.total && <button className="button" type="button" onClick={bukaTambah}><UiIcon name="plus" size={18}/> Tambah menu</button>}
        </div> : <>
          <div className="menu-detail-header">
            <div className="menu-detail-name">
              <ResepBadge resep={selected.resep}/>
              <h2 ref={detailHeading} tabIndex={-1}>{selected.nama}</h2>
              <p className="menu-detail-price">{rupiah(selected.harga)}</p>
            </div>
            {mode === 'detail' && <div className="menu-detail-actions">
              <button type="button" className="button secondary" disabled={busy} onClick={editHarga}><UiIcon name="edit" size={17}/> Edit harga</button>
              <button type="button" className="button" disabled={busy} onClick={editResep}><UiIcon name="edit" size={17}/> Edit resep</button>
            </div>}
          </div>

          {!selectedInResults && <p className="menu-outside-filter">Menu terpilih tidak termasuk hasil filter saat ini.</p>}

          {mode === 'harga' ? <div className="menu-detail-section">
            <h3>Edit harga</h3>
            <form className="form-card menu-editor" onSubmit={simpanHarga}>
              <label>Harga (Rp)<input type="number" inputMode="numeric" min="0" max="999999999999" step="1" value={harga} disabled={busy}
                placeholder="Belum diisi" onChange={(e) => { setHarga(e.target.value); setDirty(true) }}/></label>
              <div className="toolbar"><button className="button" disabled={busy}>Simpan harga</button><button className="button secondary" type="button" onClick={batal} disabled={busy}>Batal</button></div>
            </form>
          </div> : mode === 'resep' ? <div className="menu-detail-section">
            <h3>Edit resep</h3>
            {bahanError ? <><Galat pesan={bahanError} onUlang={muatBahan}/><button className="button secondary" type="button" onClick={batal}>Batal</button></>
              : bahan === null ? <><Memuat teks="Memuat daftar bahan..."/><button className="button secondary" type="button" onClick={batal}>Batal</button></>
              : <form className="menu-editor" onSubmit={simpanResep}>
                {rows.length > 0 && <div className="menu-recipe-editor-head" aria-hidden="true"><span>Bahan</span><span>Jumlah</span><span/></div>}
                {rows.map((r, i) => <div className="menu-recipe-editor-row" key={i}>
                  <select aria-label={`Bahan resep ${i + 1}`} value={r.bahan_id} disabled={busy} required onChange={(e) => ubahRow(i, { bahan_id: e.target.value })}>
                    <option value="">Pilih bahan</option>
                    {bahan.map((b) => <option key={b.id} value={b.id}>{b.nama} ({b.satuan})</option>)}
                  </select>
                  <input type="number" aria-label={`Jumlah bahan ${i + 1}`} inputMode="decimal" min="0" step="any" required value={r.jumlah} disabled={busy}
                    onChange={(e) => ubahRow(i, { jumlah: e.target.value })}/>
                  <button type="button" className="icon-button menu-remove-button" aria-label={`Hapus bahan ${i + 1}`} disabled={busy}
                    onClick={() => { setRows((prev) => prev.filter((_, index) => index !== i)); setDirty(true) }}>×</button>
                </div>)}
                {!rows.length && <Kosong>Belum ada bahan. Tambahkan bahan untuk menyusun resep.</Kosong>}
                <button type="button" className="button secondary menu-add-ingredient" disabled={busy}
                  onClick={() => { setRows((prev) => [...prev, { bahan_id: '', jumlah: '' }]); setDirty(true) }}><UiIcon name="plus" size={17}/> Tambah bahan</button>
                <div className="toolbar menu-editor-footer">
                  <button className="button" disabled={busy}>Simpan resep</button>
                  <button className="button secondary" type="button" disabled={busy} onClick={batal}>Batal</button>
                </div>
              </form>}
          </div> : <div className="menu-detail-section">
            <div className="menu-composition-heading"><h3>Komposisi resep</h3><span className="muted">{selected.resep.length} bahan</span></div>
            {!selected.resep.length ? <div className="menu-empty-recipe">
              <span className="menu-empty-icon"><UiIcon name="menu" size={26}/></span>
              <p>Belum ada resep untuk menu ini.</p>
              <button type="button" className="button secondary" onClick={editResep}><UiIcon name="plus" size={17}/> Tambah resep</button>
            </div> : <div className="menu-composition-table" key={selected.id}>
              <table>
                <thead><tr><th scope="col">Bahan</th><th scope="col">Jumlah</th><th scope="col">Satuan</th></tr></thead>
                <tbody>{selected.resep.map((r, i) => <tr key={r.bahan_id ?? i}>
                  <td>{r.nama || 'Bahan belum ditemukan'}</td><td>{angka(r.jumlah)}</td><td>{r.satuan || '—'}</td>
                </tr>)}</tbody>
              </table>
            </div>}
          </div>}
        </>}
        <StatusAksi status={status}/>
      </section>
    </div>
  </section>
}
