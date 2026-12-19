import Pagination from '../components/Pagination.jsx'
import usePagination from '../hooks/usePagination.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'

const hariIni = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })

export default function Penjualan() {
  const [menu, setMenu] = useState(null)
  const [items, setItems] = useState([])
  const [tanggal, setTanggal] = useState(hariIni())
  const [pencarian, setPencarian] = useState('')
  const [status, setStatus] = useState(null)
  const [error, setError] = useState('')

  const muat = useCallback(() => api.get('/menu').then((r) => {
    setMenu(r.data.data)
    setItems(r.data.data.map((m) => ({ menu_id: m.id, qty: '' })))
  }).catch((e) => setError(ambilPesan(e))), [])

  useEffect(() => { muat() }, [muat])

  const menuTampil = useMemo(() => {
    const kataKunci = pencarian.trim().toLocaleLowerCase('id-ID')
    return (menu || []).filter((m) => m.nama.toLocaleLowerCase('id-ID').includes(kataKunci))
  }, [menu, pencarian])
  const listRef = useRef(null)
  const halaman = usePagination(menuTampil)
  const jumlahMenuTerisi = items.filter((i) => Number(i.qty) > 0).length

  const simpan = async (e) => {
    e.preventDefault()
    // Input pada halaman lain tidak lagi tersedia untuk validasi native form.
    const tidakValid = items.find((i) => i.qty !== '' && (!Number.isSafeInteger(Number(i.qty)) || Number(i.qty) < 0))
    if (tidakValid) {
      const index = menu.findIndex((m) => m.id === tidakValid.menu_id)
      setPencarian('')
      halaman.goTo(Math.floor(index / halaman.pageSize) + 1)
      setStatus({ type: 'gagal', text: 'Jumlah porsi harus berupa bilangan bulat, nol atau lebih.' })
      return
    }
    const pilih = items.filter((i) => Number(i.qty) > 0).map((i) => ({ ...i, qty: Number(i.qty) }))
    if (!pilih.length) {
      setStatus({ type: 'gagal', text: 'Isi jumlah porsi minimal satu menu.' })
      return
    }
    setStatus({ type: 'memuat', text: 'Menyimpan penjualan...' })
    try {
      const r = await api.post('/penjualan', { tanggal, items: pilih })
      const tanpa = r.data.data.menu_tanpa_resep
      setStatus({
        type: tanpa.length ? 'gagal' : 'berhasil',
        text: tanpa.length
          ? `Penjualan tersimpan, tetapi menu tanpa resep: ${tanpa.join(', ')}. Tambahkan resep agar stok terpotong.`
          : 'Penjualan tersimpan dan stok diperbarui.',
      })
      setItems(menu.map((m) => ({ menu_id: m.id, qty: '' })))
    } catch (err) {
      setStatus({ type: 'gagal', text: ambilPesan(err) })
    }
  }

  if (error) return <Galat pesan={error} onUlang={muat} />
  if (!menu) return <Memuat />

  return (
    <section>
      <PageTitle>Rekap penjualan</PageTitle>
      <form className="card form-card narrow" onSubmit={simpan}>
        <label>
          Tanggal
          <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} required />
        </label>
        {!menu.length ? (
          <Kosong>Belum ada menu. Tambahkan menu terlebih dahulu.</Kosong>
        ) : (
          <>
            <label>
              Cari menu
              <input
                type="search"
                value={pencarian}
                onChange={(e) => { setPencarian(e.target.value); halaman.reset() }}
                placeholder="Ketik nama menu"
              />
            </label>
            <p className="muted">Isi jumlah hanya untuk menu yang terjual. {jumlahMenuTerisi} menu dipilih.</p>
            <div ref={listRef} className="sales-list pagination-scroll-target">
              {halaman.items.map((itemMenu) => {
                const index = items.findIndex((item) => item.menu_id === itemMenu.id)
                const item = items[index]
                return (
                  <label key={item.menu_id}>
                    {itemMenu.nama}
                    <span className="muted">
                      {itemMenu.resep.length ? `${itemMenu.resep.length} bahan resep` : 'Belum ada resep'}
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="1"
                      value={item.qty}
                      onChange={(e) => {
                        const next = [...items]
                        next[index] = { ...next[index], qty: e.target.value }
                        setItems(next)
                      }}
                      placeholder="0"
                    />
                  </label>
                )
              })}
            </div>
            {!menuTampil.length && <Kosong>Tidak ada menu yang cocok.</Kosong>}
            <Pagination pagination={halaman} label="Daftar menu penjualan" unit="menu" scrollRef={listRef}/>
          </>
        )}
        <button className="button" disabled={!jumlahMenuTerisi}>
          Simpan penjualan ({jumlahMenuTerisi} menu)
        </button>
        <StatusAksi status={status} />
      </form>
    </section>
  )
}
