import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, StatusAksi, ambilPesan } from '../components/PageState.jsx'

const hariIni = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })

export default function Opname() {
  const [bahan, setBahan] = useState(null)
  const [tanggal, setTanggal] = useState(hariIni())
  const [items, setItems] = useState([])
  const [pencarian, setPencarian] = useState('')
  const [catatan, setCatatan] = useState('')
  const [status, setStatus] = useState(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  const muat = useCallback(() => {
    setError('')
    return api.get('/bahan')
      .then((response) => {
        const bahanAktif = response.data.data.filter((item) => item.aktif)
        setBahan(bahanAktif)
        setItems(bahanAktif.map((item) => ({ bahan_id: item.id, jumlah_aktual: '' })))
      })
      .catch((e) => setError(ambilPesan(e)))
  }, [])

  useEffect(() => { muat() }, [muat])

  const itemTerisi = useMemo(
    () => items.filter((item) => item.jumlah_aktual !== ''),
    [items],
  )
  const bahanTampil = useMemo(() => {
    const kataKunci = pencarian.trim().toLocaleLowerCase('id-ID')
    return (bahan || []).filter((item) => item.nama.toLocaleLowerCase('id-ID').includes(kataKunci))
  }, [bahan, pencarian])

  const ubahJumlah = (bahanId, jumlah) => {
    setItems((sebelumnya) => sebelumnya.map((item) => (
      item.bahan_id === bahanId ? { ...item, jumlah_aktual: jumlah } : item
    )))
  }

  const simpan = async (event) => {
    event.preventDefault()
    const terisi = items.filter((item) => item.jumlah_aktual !== '')
    if (!terisi.length) {
      setStatus({ type: 'gagal', text: 'Isi jumlah fisik minimal satu bahan sebelum menyimpan.' })
      return
    }

    const tidakValid = terisi.some((item) => (
      !Number.isFinite(Number(item.jumlah_aktual)) || Number(item.jumlah_aktual) < 0
    ))
    if (tidakValid) {
      setStatus({ type: 'gagal', text: 'Pastikan jumlah fisik yang diisi berupa angka nol atau lebih.' })
      return
    }

    setStatus({ type: 'memuat', text: 'Menyimpan cek stok...' })
    try {
      await api.post('/opname', {
        tanggal,
        catatan,
        items: terisi.map((item) => ({ ...item, jumlah_aktual: Number(item.jumlah_aktual) })),
      })
      setStatus({ type: 'berhasil', text: 'Cek stok tersimpan. Mengarahkan ke Belanja...' })
      setTimeout(() => navigate(`/belanja?tanggal=${tanggal}`), 500)
    } catch (err) {
      setStatus({ type: 'gagal', text: ambilPesan(err) })
    }
  }

  if (error) return <Galat pesan={error} onUlang={muat} />
  if (!bahan) return <Memuat />
  if (!bahan.length) return <Kosong>Belum ada bahan aktif.</Kosong>

  return (
    <section>
      <PageTitle>Cek stok malam</PageTitle>
      <form className="card form-card" onSubmit={simpan}>
        <label>
          Tanggal cek
          <input type="date" value={tanggal} onChange={(event) => setTanggal(event.target.value)} required />
        </label>

        <p className="muted">
          Isi hanya bahan yang sudah dihitung. Bahan yang kosong tidak ikut disimpan.
          Jika menyimpan ulang tanggal yang sama, cek sebelumnya untuk tanggal tersebut akan diganti.
        </p>
        <label>
          Cari bahan
          <input
            type="search"
            value={pencarian}
            onChange={(event) => setPencarian(event.target.value)}
            placeholder="Ketik nama bahan"
          />
        </label>
        <p className="muted">{itemTerisi.length} dari {bahan.length} bahan sudah diisi.</p>

        {!bahanTampil.length ? (
          <Kosong>Bahan tidak ditemukan.</Kosong>
        ) : (
          <div className="opname-list">
            {bahanTampil.map((itemBahan) => {
              const item = items.find((row) => row.bahan_id === itemBahan.id)
              const jumlah = item?.jumlah_aktual ?? ''
              const menipis = jumlah !== '' && Number(jumlah) < Number(itemBahan.stok_minimum)
              return (
                <label className={menipis ? 'is-low' : ''} key={itemBahan.id}>
                  <span>
                    {itemBahan.nama}
                    <small>Perkiraan {itemBahan.stok} {itemBahan.satuan} · minimum {itemBahan.stok_minimum}</small>
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={jumlah}
                    onChange={(event) => ubahJumlah(itemBahan.id, event.target.value)}
                    placeholder="Jumlah fisik"
                  />
                  {menipis && <em>▲ Di bawah minimum</em>}
                </label>
              )
            })}
          </div>
        )}

        <label>
          Catatan (opsional)
          <textarea value={catatan} onChange={(event) => setCatatan(event.target.value)} rows="3" />
        </label>
        <button className="button" type="submit">Simpan cek stok ({itemTerisi.length})</button>
        <StatusAksi status={status} />
      </form>
    </section>
  )
}
