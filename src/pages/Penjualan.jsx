import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'

const hariIni = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
export default function Penjualan() {
  const [menu, setMenu] = useState(null); const [items, setItems] = useState([]); const [tanggal, setTanggal] = useState(hariIni()); const [pencarian, setPencarian] = useState(''); const [status, setStatus] = useState(null); const [error, setError] = useState('')
  const muat = useCallback(() => api.get('/menu').then((r) => { setMenu(r.data.data); setItems(r.data.data.map((m) => ({ menu_id: m.id, qty: '' }))) }).catch((e) => setError(ambilPesan(e))), [])
  useEffect(() => { muat() }, [muat])
  const menuTampil = useMemo(() => {
    const kataKunci = pencarian.trim().toLocaleLowerCase('id-ID')
    return (menu || []).filter((item) => item.nama.toLocaleLowerCase('id-ID').includes(kataKunci))
  }, [menu, pencarian])
  const jumlahMenuTerisi = items.filter((item) => Number(item.qty) > 0).length
  const simpan = async (e) => {
    e.preventDefault()
    const pilih = items.filter((i) => Number(i.qty) > 0).map((i) => ({ ...i, qty: Number(i.qty) }))
    if (!pilih.length) { setStatus({ type: 'gagal', text: 'Isi jumlah porsi minimal satu menu.' }); return }
    setStatus({ type: 'memuat', text: 'Menyimpan penjualan...' })
    try {
      const r = await api.post('/penjualan', { tanggal, items: pilih })
      const { menu_tanpa_resep: tanpa = [], peringatan_stok_negatif: negatif = [] } = r.data.data
      const namaTanpaResep = tanpa.map((id) => menu.find((itemMenu) => itemMenu.id === id)?.nama ?? id)
      const pesan = []
      if (tanpa.length) pesan.push(`Stok tidak terpotong untuk menu tanpa resep: ${namaTanpaResep.join(', ')}.`)
      if (negatif.length) pesan.push(`Anomali stok minus pada: ${negatif.map((x) => `${x.nama} (${x.stok_setelah} ${x.satuan})`).join(', ')}. Segera periksa jumlah porsi atau lakukan Cek Stok Malam.`)
      setStatus({
        type: pesan.length ? 'peringatan' : 'berhasil',
        text: pesan.length ? `Penjualan tersimpan dengan catatan — ${pesan.join(' ')}` : 'Penjualan tersimpan dan stok diperbarui.',
      })
      setItems(menu.map((m) => ({ menu_id: m.id, qty: '' })))
    } catch (err) { setStatus({ type: 'gagal', text: ambilPesan(err) }) }
  }
  if (error) return <Galat pesan={error} onUlang={muat} />; if (!menu) return <Memuat />
  return <section><PageTitle>Penjualan</PageTitle><form className="card form-card narrow" onSubmit={simpan}><label>Tanggal<input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} required /></label>{!menu.length ? <Kosong>Belum ada menu. Tambahkan menu terlebih dahulu.</Kosong> : <><label>Cari menu<input type="search" value={pencarian} onChange={(e) => setPencarian(e.target.value)} placeholder="Ketik nama menu" /></label><p className="muted">Isi jumlah hanya untuk menu yang terjual. {jumlahMenuTerisi} menu dipilih.</p><div className="sales-list">{menuTampil.map((itemMenu) => { const index = items.findIndex((item) => item.menu_id === itemMenu.id); const item = items[index]; return <label key={item.menu_id}>{itemMenu.nama}<span className="muted">{itemMenu.resep.length ? `${itemMenu.resep.length} bahan resep` : 'Belum ada resep'}</span><input type="number" inputMode="decimal" min="0" step="1" value={item.qty} onChange={(e) => { const next = [...items]; next[index] = { ...next[index], qty: e.target.value }; setItems(next) }} placeholder="0" /></label> })}</div></>}<button className="button" disabled={!jumlahMenuTerisi}>Simpan penjualan ({jumlahMenuTerisi} menu)</button><StatusAksi status={status} /></form></section>
}
