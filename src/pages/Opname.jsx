import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'
import Pagination from '../components/Pagination.jsx'
import usePagination from '../hooks/usePagination.js'

const hariIni = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })

export default function Opname() {
  const [bahan, setBahan] = useState(null)
  const [tanggal, setTanggal] = useState(hariIni)
  const [items, setItems] = useState([])
  const [catatan, setCatatan] = useState('')
  const [status, setStatus] = useState(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const listRef = useRef(null)
  const halaman = usePagination(items)
  const busy = status?.type === 'memuat' || status?.type === 'berhasil'

  const muat = useCallback(() => {
    api.get('/bahan').then((r) => {
      const aktif = r.data.data.filter((b) => b.aktif)
      setBahan(aktif)
      setItems(aktif.map((b) => ({ bahan_id: b.id, jumlah_aktual: '' })))
    }).catch((e) => setError(ambilPesan(e)))
  }, [])
  useEffect(() => { muat() }, [muat])

  const valid = (item) => item.jumlah_aktual !== '' && Number.isFinite(Number(item.jumlah_aktual)) && Number(item.jumlah_aktual) >= 0
  const terisi = items.filter(valid).length

  const simpan = async (e) => {
    e.preventDefault()
    if (busy) return
    const tidakValid = items.findIndex((i) => i.jumlah_aktual !== '' && !valid(i))
    if (tidakValid !== -1) {
      halaman.goTo(Math.floor(tidakValid / halaman.pageSize) + 1)
      setStatus({ type: 'gagal', text: 'Periksa jumlah fisik yang diisi. Jumlah harus berupa angka nol atau lebih.' })
      return
    }
    if (!terisi) {
      setStatus({ type: 'gagal', text: 'Isi minimal satu jumlah fisik sebelum menyimpan.' })
      return
    }
    setStatus({ type: 'memuat', text: 'Menyimpan cek stok...' })
    try {
      await api.post('/opname', { tanggal, catatan, items: items.filter(valid).map((i) => ({ ...i, jumlah_aktual: Number(i.jumlah_aktual) })) })
      setStatus({ type: 'berhasil', text: 'Cek stok tersimpan. Mengarahkan ke Belanja...' })
      setTimeout(() => navigate(`/belanja?tanggal=${tanggal}`), 500)
    } catch (err) {
      setStatus({ type: 'gagal', text: ambilPesan(err) })
    }
  }

  if (error) return <Galat pesan={error} onUlang={() => { setError(''); muat() }}/>
  if (!bahan) return <Memuat/>
  if (!bahan.length) return <Kosong>Belum ada bahan aktif.</Kosong>

  return <section>
    <PageTitle>Cek stok malam</PageTitle>
    <form className="card form-card" onSubmit={simpan}>
      <label>Tanggal cek<input type="date" value={tanggal} disabled={busy} onChange={(e) => setTanggal(e.target.value)} required/></label>
      <div className="opname-progress">
        <p className="muted" role="status"><strong>{terisi} dari {items.length} bahan</strong> dicatat. Isi hanya stok yang ingin diperbarui.</p>
        <progress aria-label="Progres pengisian stok" max={items.length} value={terisi}/>
      </div>
      <div className="opname-list pagination-scroll-target" ref={listRef}>
        {halaman.items.map((item, i) => {
          const index = halaman.start + i
          const b = bahan[index]
          const menipis = item.jumlah_aktual !== '' && Number(item.jumlah_aktual) < Number(b.stok_minimum)
          return <label className={menipis ? 'is-low' : ''} key={item.bahan_id}>
            <span>{b.nama}<small>Perkiraan {b.stok} {b.satuan} · minimum {b.stok_minimum}</small></span>
            <input type="number" inputMode="decimal" min="0" step="any" value={item.jumlah_aktual} disabled={busy}
              aria-label={`Jumlah fisik ${b.nama}`} placeholder="Jumlah fisik"
              onChange={(e) => {
                const nilai = e.target.value
                setItems((prev) => prev.map((row, j) => j === index ? { ...row, jumlah_aktual: nilai } : row))
              }}/>
            {menipis && <em>▲ Di bawah minimum</em>}
          </label>
        })}
      </div>
      <Pagination pagination={halaman} label="Daftar bahan cek stok" unit="bahan" scrollRef={listRef} disabled={busy}/>
      <label>Catatan (opsional)<textarea value={catatan} disabled={busy} onChange={(e) => setCatatan(e.target.value)} rows="3"/></label>
      <button className="button" type="submit" disabled={busy}>Simpan cek stok</button>
      <StatusAksi status={status}/>
    </form>
  </section>
}
