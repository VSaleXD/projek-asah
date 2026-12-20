import Pagination from '../components/Pagination.jsx'
import usePagination from '../hooks/usePagination.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'
import '../style/kasir.css'

const PENDING_KEY = 'kasir_pending'
const metodeLabel = { tunai: 'Tunai', qris: 'QRIS', debit: 'Debit' }
const rupiah = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n))
const hariIni = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const waktuStruk = (value) => new Date(value).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' })
const idBaru = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}
async function ambilDataKasir() {
  const [menuResponse, stokResponse] = await Promise.all([
    api.get('/menu'),
    api.get('/bahan'),
  ])
  return {
    menu: menuResponse.data.data.filter((m) => m.aktif),
    bahan: stokResponse.data.data,
  }
}
function pendingTersimpan() {
  try { return JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null') } catch { return null }
}

export default function Kasir() {
  const [tab, setTab] = useState('kasir')
  const [menu, setMenu] = useState(null)
  const [stokBahan, setStokBahan] = useState(null)
  const [pencarian, setPencarian] = useState('')
  const [keranjang, setKeranjang] = useState({})
  const [metode, setMetode] = useState('tunai')
  const [uang, setUang] = useState('')
  const [konfirmasi, setKonfirmasi] = useState(false)
  const [nonTunai, setNonTunai] = useState(false)
  const [pending, setPending] = useState(pendingTersimpan)
  const [busy, setBusy] = useState(false)
  const [struk, setStruk] = useState(null)
  const [status, setStatus] = useState(null)
  const [error, setError] = useState('')
  const [stockError, setStockError] = useState('')
  const sedangKirim = useRef(false)

  const muat = useCallback(async ({ tenang = false } = {}) => {
    try {
      const data = await ambilDataKasir()
      setMenu(data.menu)
      setStokBahan(data.bahan)
      setError('')
      setStockError('')
      return true
    } catch (e) {
      if (tenang) setStockError(ambilPesan(e))
      else setError(ambilPesan(e))
      return false
    }
  }, [])
  useEffect(() => {
    let aktif = true
    ambilDataKasir().then((data) => {
      if (aktif) {
        setMenu(data.menu)
        setStokBahan(data.bahan)
      }
    }).catch((e) => {
      if (aktif) setError(ambilPesan(e))
    })
    return () => { aktif = false }
  }, [])

  const tampil = useMemo(() => (menu || []).filter((m) => m.nama.toLocaleLowerCase('id-ID').includes(pencarian.trim().toLocaleLowerCase('id-ID'))), [menu, pencarian])
  const stokPerBahan = useMemo(() => new Map((stokBahan || []).map((bahan) => [bahan.id, Number(bahan.stok)])), [stokBahan])
  const porsiMaksPerMenu = useMemo(() => new Map((menu || []).map((item) => {
    if (!item.resep.length) return [item.id, null]
    const kapasitas = item.resep.map((bahan) => {
      const stok = stokPerBahan.get(bahan.bahan_id)
      const jumlah = Number(bahan.jumlah)
      if (!Number.isFinite(stok) || !Number.isFinite(jumlah) || jumlah <= 0) return 0
      return Math.floor((stok + 1e-9) / jumlah)
    })
    return [item.id, Math.max(0, Math.min(...kapasitas))]
  })), [menu, stokPerBahan])
  const katalogRef = useRef(null)
  const items = Object.entries(keranjang).map(([id, qty]) => ({ menu: menu?.find((m) => m.id === id), id, qty }))
  const total = items.reduce((n, i) => n + Number(i.menu?.harga ?? 0) * i.qty, 0)
  const porsi = items.reduce((n, i) => n + i.qty, 0)
  const tanpaResep = items.filter((i) => i.menu && !i.menu.resep.length)
  const tidakTersedia = items.some((i) => !i.menu || i.menu.harga === null || i.menu.harga < 0)
  const bayar = uang === '' ? null : Number(uang)
  const tunaiValid = bayar !== null && Number.isSafeInteger(bayar) && bayar >= total && bayar <= 999999999999999
  const valid = items.length > 0 && items.length <= 100 && total <= 999999999999999 && !tidakTersedia
    && (!tanpaResep.length || konfirmasi) && (metode === 'tunai' ? tunaiValid : nonTunai)

  function ubahPencarian(value) {
    setPencarian(value)
    if (katalogRef.current) katalogRef.current.scrollTop = 0
  }

  function ubahQty(id, delta) {
    setKeranjang((prev) => {
      const next = { ...prev }
      const qty = (next[id] || 0) + delta
      if (qty <= 0) delete next[id]
      else if (qty <= 999 && (id in prev || Object.keys(prev).length < 100)) next[id] = qty
      return next
    })
    setKonfirmasi(false)
    setNonTunai(false)
    setStatus(null)
  }

  function reset() {
    setKeranjang({})
    setUang('')
    setMetode('tunai')
    setKonfirmasi(false)
    setNonTunai(false)
  }

  async function kirim(payload) {
    if (sedangKirim.current) return
    sedangKirim.current = true
    setBusy(true)
    setStatus({ type: 'memuat', text: 'Menyimpan transaksi dan memperbarui stok...' })
    try {
      // Simpan ID dan payload sebelum network request; retry setelah refresh tetap sama.
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(payload))
      setPending(payload)
      const r = await api.post('/kasir/transaksi', payload)
      sessionStorage.removeItem(PENDING_KEY)
      setPending(null)
      reset()
      setStruk(r.data.data)
      const stokTerbarui = await muat({ tenang: true })
      setStatus(stokTerbarui ? null : {
        type: 'berhasil',
        text: 'Transaksi berhasil, tetapi stok terbaru belum dapat dimuat. Coba muat ulang stok.',
      })
    } catch (e) {
      const kode = e.response?.data?.error?.kode
      if ([400, 409, 422].includes(e.response?.status) && kode !== 'REQUEST_BERBEDA') {
        // Penolakan validasi server berarti transaksi ini belum disimpan.
        sessionStorage.removeItem(PENDING_KEY)
        setPending(null)
        setKeranjang(Object.fromEntries(payload.items.map((i) => [i.menu_id, i.qty])))
        setMetode(payload.metode_bayar)
        setUang(payload.jumlah_bayar === undefined ? '' : String(payload.jumlah_bayar))
        setKonfirmasi(false)
        setNonTunai(false)
        if (['HARGA_BERUBAH', 'MENU_TIDAK_TERSEDIA', 'RESEP_BELUM_LENGKAP'].includes(kode)) muat({ tenang: true })
        if (kode === 'STOK_TIDAK_CUKUP') await muat({ tenang: true })
        setStatus({ type: 'gagal', text: ambilPesan(e) })
      } else {
        setStatus({ type: 'gagal', text: `${ambilPesan(e)} Jika transaksi belum terkonfirmasi, coba kirim ulang pesanan yang sama.` })
      }
    } finally {
      sedangKirim.current = false
      setBusy(false)
    }
  }

  function simpan(e) {
    e.preventDefault()
    if (pending || busy || !valid) return
    kirim({
      request_id: idBaru(),
      metode_bayar: metode,
      ...(metode === 'tunai' ? { jumlah_bayar: bayar } : {}),
      konfirmasi_tanpa_resep: konfirmasi,
      items: items.map((i) => ({ menu_id: i.id, qty: i.qty, harga_satuan: Number(i.menu.harga) })),
    })
  }

  return <section className="kasir-page">
    <div className="kasir-controls no-print">
      <PageTitle>Kasir</PageTitle>
      <div className="kasir-tabs" aria-label="Tampilan kasir">
        <button type="button" className={tab === 'kasir' ? 'selected' : ''} aria-pressed={tab === 'kasir'} onClick={() => { setTab('kasir'); setStruk(null) }}>Transaksi baru</button>
        <button type="button" className={tab === 'riwayat' ? 'selected' : ''} aria-pressed={tab === 'riwayat'} onClick={() => { setTab('riwayat'); setStruk(null) }}>Riwayat transaksi</button>
      </div>
      {tab === 'riwayat' ? <RiwayatKasir onStruk={setStruk} /> : pending ? <div className="card kasir-pending">
        <h2>Transaksi menunggu konfirmasi</h2>
        <p>Pesanan ini belum mendapat respons berhasil. Kirim ulang untuk memastikan transaksi tersimpan tanpa mengurangi stok dua kali.</p>
        <p><strong>{rupiah(pending.items.reduce((n, i) => n + i.harga_satuan * i.qty, 0))}</strong> · {metodeLabel[pending.metode_bayar]}</p>
        <button className="button" type="button" disabled={busy} onClick={() => kirim(pending)}>{busy ? 'Mengirim...' : 'Kirim ulang transaksi'}</button>
        <StatusAksi status={status} />
      </div> : error ? <Galat pesan={error} onUlang={muat} /> : !menu ? <Memuat /> : <div className="kasir-layout">
        <div className="card kasir-katalog">
          <div className="kasir-katalog-heading"><div><h2>Daftar menu</h2><span className="muted" role="status">{pencarian.trim() ? `${tampil.length} dari ${menu.length} menu` : `${menu.length} menu aktif`}</span></div><div className="kasir-katalog-actions"><button className="kasir-text-button" type="button" disabled={busy} onClick={() => muat({ tenang: true })}>Muat ulang stok</button><Link className="text-link" to="/menu">Kelola menu</Link></div></div>
          {stockError && <p className="kasir-stock-error" role="alert">Stok terbaru belum dapat dimuat: {stockError}</p>}
          <label>Cari menu<input type="search" value={pencarian} onChange={(e) => ubahPencarian(e.target.value)} placeholder="Cari nama makanan atau minuman..." /></label>
          {!tampil.length ? <Kosong>{menu.length ? 'Menu tidak ditemukan.' : 'Belum ada menu aktif.'}</Kosong> : <div ref={katalogRef} className="kasir-grid">
            {tampil.map((m) => {
              const tersedia = m.harga !== null && Number(m.harga) >= 0
              const porsiMaks = porsiMaksPerMenu.get(m.id)
              const stokHabis = porsiMaks !== null && porsiMaks <= (keranjang[m.id] || 0)
              return <button className="kasir-menu" type="button" key={m.id} disabled={busy || !tersedia || stokHabis || keranjang[m.id] >= 999 || (!(m.id in keranjang) && items.length >= 100)} onClick={() => ubahQty(m.id, 1)}>
                <span className="kasir-menu-name">{m.nama}</span>
                {porsiMaks === null
                  ? <span className="kasir-warning">Tanpa resep · stok perlu diperbarui manual</span>
                  : <span className={'kasir-stock-status' + (porsiMaks <= (keranjang[m.id] || 0) ? ' exhausted' : '')}>{porsiMaks > 0 ? `Maks. ${formatJumlah(porsiMaks)} porsi berdasarkan stok` : 'Stok bahan habis'}</span>}
                <span className="kasir-menu-bottom"><strong>{tersedia ? rupiah(m.harga) : 'Harga belum diisi'}</strong><span className="kasir-plus" aria-hidden="true">{keranjang[m.id] || '+'}</span></span>
              </button>
            })}
          </div>}
        </div>
        <form className="card kasir-cart" onSubmit={simpan}>
          <div className="kasir-cart-heading"><div><h2>Pesanan</h2><span className="muted">{porsi} porsi · {items.length} menu</span></div><button className="kasir-text-button" type="button" disabled={!items.length || busy} onClick={() => { reset(); setStatus(null) }}>Kosongkan</button></div>
          {!items.length ? <div className="kasir-empty"><strong>Keranjang masih kosong</strong><span>Pilih menu di daftar untuk membuat pesanan.</span></div> : <ul className="kasir-cart-list">
            {items.map((i) => {
              const porsiMaks = porsiMaksPerMenu.get(i.id)
              return <li key={i.id}><div><strong>{i.menu?.nama || 'Menu tidak tersedia'}</strong><small>{i.menu?.harga == null ? 'Harga belum diisi' : rupiah(i.menu.harga)}</small></div><div className="kasir-line-end"><div className="kasir-qty"><button type="button" aria-label={`Kurangi ${i.menu?.nama || 'menu'}`} disabled={busy} onClick={() => ubahQty(i.id, -1)}>−</button><span>{i.qty}</span><button type="button" aria-label={`Tambah ${i.menu?.nama || 'menu'}`} disabled={busy || i.qty >= 999 || !i.menu || (porsiMaks !== null && i.qty >= porsiMaks)} onClick={() => ubahQty(i.id, 1)}>+</button></div><strong>{rupiah((i.menu?.harga || 0) * i.qty)}</strong></div></li>
            })}
          </ul>}
          {tidakTersedia && <p className="kasir-warning">Hapus menu yang tidak tersedia atau belum memiliki harga.</p>}
          <div className="kasir-total"><span>Total pembayaran</span><strong>{rupiah(total)}</strong></div>
          <fieldset disabled={busy || !items.length} className="kasir-payment"><legend>Metode pembayaran</legend>
            <div className="kasir-methods">{Object.entries(metodeLabel).map(([key, label]) => <label key={key} className={key === metode ? 'selected' : ''}><input type="radio" name="metode" checked={key === metode} value={key} onChange={() => { setMetode(key); setNonTunai(false) }} />{label}</label>)}</div>
            {metode === 'tunai' ? <>
              <label>Uang diterima<input type="number" inputMode="numeric" min="0" step="1" max="999999999999999" value={uang} onChange={(e) => setUang(e.target.value)} placeholder="0" required /></label>
              <div className="kasir-cash-tools"><button className="button secondary small-button" type="button" onClick={() => setUang(String(total))}>Uang pas</button>{[50000, 100000].filter((n) => n > total).map((n) => <button key={n} className="button secondary small-button" type="button" onClick={() => setUang(String(n))}>{rupiah(n)}</button>)}</div>
              <div className="kasir-change"><span>{bayar !== null && bayar < total ? 'Uang kurang' : 'Kembalian'}</span><strong>{rupiah(bayar === null ? 0 : Math.abs(bayar - total))}</strong></div>
            </> : <label className="kasir-check"><input type="checkbox" checked={nonTunai} onChange={(e) => setNonTunai(e.target.checked)} />Pembayaran {metodeLabel[metode]} sudah diterima (pencatatan manual).</label>}
            {!!tanpaResep.length && <div className="kasir-recipe-warning"><p>Stok tidak terpotong untuk: {tanpaResep.map((i) => i.menu.nama).join(', ')}. Catat pemakaian bahan dan perbarui stok secara manual setelah pesanan.</p><label className="kasir-check"><input type="checkbox" checked={konfirmasi} onChange={(e) => setKonfirmasi(e.target.checked)} />Saya akan memperbarui stok bahan secara manual setelah transaksi</label></div>}
          </fieldset>
          <button className="button kasir-checkout" disabled={!valid || busy} type="submit">{busy ? 'Menyimpan...' : `Simpan pembayaran · ${rupiah(total)}`}</button>
          <StatusAksi status={status} />
        </form>
      </div>}
    </div>
    {struk && <Struk struk={struk} onTutup={() => setStruk(null)} />}
  </section>
}

const formatJumlah = (nilai) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(nilai)

function RiwayatKasir({ onStruk }) {
  const [tanggal, setTanggal] = useState(hariIni)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [memuatStruk, setMemuatStruk] = useState(null)
  const [status, setStatus] = useState(null)
  const [revisi, setRevisi] = useState(0)
  const listRef = useRef(null)
  const halaman = usePagination(data || [], { resetKey: tanggal })
  useEffect(() => {
    let aktif = true
    api.get('/kasir/transaksi', { params: { tanggal } }).then((r) => {
      if (aktif) setData(r.data.data)
    }).catch((e) => { if (aktif) setError(ambilPesan(e)) })
    return () => { aktif = false }
  }, [tanggal, revisi])

  async function buka(id) {
    setMemuatStruk(id)
    setStatus(null)
    try { const r = await api.get(`/kasir/transaksi/${id}`); onStruk(r.data.data) }
    catch (e) { setStatus({ type: 'gagal', text: ambilPesan(e) }) }
    finally { setMemuatStruk(null) }
  }

  return <div className="card kasir-history">
    <div className="kasir-katalog-heading"><div><h2>Riwayat transaksi kasir</h2><span className="muted">Maksimal 50 transaksi terakhir pada tanggal yang dipilih.</span></div><button className="button secondary small-button" type="button" onClick={() => { setData(null); setError(''); setRevisi((n) => n + 1) }}>Muat ulang</button></div>
    <label className="kasir-date">Tanggal<input type="date" value={tanggal} onChange={(e) => { if (e.target.value) { setTanggal(e.target.value); setData(null); setError('') } }} /></label>
    {error ? <Galat pesan={error} onUlang={() => { setError(''); setRevisi((n) => n + 1) }} /> : !data ? <Memuat /> : !data.length ? <Kosong>Belum ada transaksi kasir pada tanggal ini.</Kosong> : <div ref={listRef} className="table-wrap pagination-scroll-target"><table><thead><tr><th>Waktu (WIB)</th><th>Metode</th><th>Porsi</th><th>Total</th><th>Struk</th></tr></thead><tbody>{halaman.items.map((p) => <tr key={p.id}><td>{waktuStruk(p.dibuat_pada)}</td><td>{metodeLabel[p.metode_bayar]}</td><td>{p.total_porsi}</td><td>{rupiah(p.total_harga)}</td><td><button type="button" className="button secondary small-button" disabled={Boolean(memuatStruk)} onClick={() => buka(p.id)}>{memuatStruk === p.id ? 'Memuat...' : 'Lihat'}</button></td></tr>)}</tbody></table></div>}
    {!error && data && <Pagination pagination={halaman} label="Riwayat transaksi kasir" unit="transaksi" scrollRef={listRef}/>}
    <StatusAksi status={status} />
  </div>
}

function Struk({ struk, onTutup }) {
  const dialog = useRef(null)
  useEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog className="kasir-dialog" aria-label="Struk pembayaran" ref={dialog} onCancel={(e) => { e.preventDefault(); onTutup() }}>
    <div className="kasir-receipt">
      <header><h2>Ale's Place Cipoho</h2><p>Struk pembayaran · LUNAS</p><small>{waktuStruk(struk.dibuat_pada)} WIB</small><small className="kasir-receipt-id">ID: {struk.id}</small></header>
      <ul>{struk.items.map((i) => <li key={i.menu_id}><div><strong>{i.nama_menu}</strong><small>{i.qty} × {rupiah(i.harga_satuan)}</small></div><span>{rupiah(i.subtotal)}</span></li>)}</ul>
      <dl><div className="kasir-receipt-total"><dt>Total</dt><dd>{rupiah(struk.total_harga)}</dd></div><div><dt>Metode</dt><dd>{metodeLabel[struk.metode_bayar]}</dd></div><div><dt>Dibayar</dt><dd>{rupiah(struk.jumlah_bayar)}</dd></div><div><dt>Kembalian</dt><dd>{rupiah(struk.kembalian)}</dd></div></dl>
      <p className="kasir-thanks">Terima kasih!</p>
    </div>
    {!!struk.menu_tanpa_resep.length && <div className="kasir-recipe-warning no-print" role="alert"><p>Stok tidak terpotong untuk: {struk.menu_tanpa_resep.join(', ')}. Catat pemakaian bahan dan perbarui stok secara manual setelah pesanan.</p><Link to="/bahan">Perbarui stok bahan</Link></div>}
    <div className="toolbar no-print"><button className="button secondary" type="button" onClick={onTutup}>Tutup</button><button className="button" type="button" onClick={() => window.print()}>Cetak struk</button></div>
  </dialog>
}
