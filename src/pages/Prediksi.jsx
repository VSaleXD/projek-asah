import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, ambilPesan, StatusAksi } from '../components/PageState.jsx'

const versiML = 'ae-daily17-2.1.0'
const angka = (nilai) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(nilai))
const tanggalBesok = () => {
  const hariIni = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
  const tanggal = new Date(`${hariIni}T00:00:00Z`)
  tanggal.setUTCDate(tanggal.getUTCDate() + 1)
  return tanggal.toISOString().slice(0, 10)
}

export default function Prediksi() {
  const [tanggal, setTanggal] = useState(tanggalBesok)
  const [isStoreClosed, setIsStoreClosed] = useState(false)
  const [isRamadan, setIsRamadan] = useState(false)
  const [konfirmasi, setKonfirmasi] = useState({ histori: false, resep: false, buffer: false })
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(null)
  const [memproses, setMemproses] = useState(false)

  const muat = useCallback(() => {
    return api.get('/prediksi', { params: { tanggal } })
      .then((response) => {
        setError('')
        setRows(response.data.data)
      })
      .catch((e) => setError(ambilPesan(e)))
  }, [tanggal])

  useEffect(() => { muat() }, [muat])

  const barisML = useMemo(() => (rows || []).filter((row) => row.model_versi === versiML), [rows])
  const siapGenerate = Object.values(konfirmasi).every(Boolean) && !memproses

  const generate = async (event) => {
    event.preventDefault()
    setMemproses(true)
    setStatus({ type: 'memuat', text: 'Meminta prediksi ML...' })
    try {
      const response = await api.post('/prediksi/generate-ml', {
        prediction_date: tanggal,
        is_store_closed: Number(isStoreClosed),
        is_ramadan_period: Number(isRamadan),
        konfirmasi_histori_lengkap: konfirmasi.histori,
        konfirmasi_resep_dan_satuan: konfirmasi.resep,
        konfirmasi_tanpa_buffer: konfirmasi.buffer,
      }, { timeout: 125_000 })
      const { diterima, digunakan_kembali: digunakanKembali } = response.data.data
      setStatus({
        type: 'berhasil',
        text: digunakanKembali
          ? `Prediksi ML yang sudah tersimpan digunakan kembali (${diterima} bahan).`
          : `Prediksi ML berhasil disimpan untuk ${diterima} bahan.`,
      })
      await muat()
    } catch (e) {
      setStatus({ type: 'gagal', text: ambilPesan(e) })
    } finally {
      setMemproses(false)
    }
  }

  if (error) return <Galat pesan={error} onUlang={muat} />

  return (
    <section>
      <PageTitle>Prediksi pemakaian</PageTitle>
      <div className="card forecast-card">
        <p>Model memperkirakan pemakaian 17 bahan untuk satu hari dalam gram. Hasilnya bukan jumlah belanja.</p>
        <form className="forecast-form" onSubmit={generate}>
          <label>
            Tanggal target
            <input type="date" required value={tanggal} onChange={(event) => {
              setRows(null)
              setError('')
              setStatus(null)
              setIsStoreClosed(false)
              setIsRamadan(false)
              setKonfirmasi({ histori: false, resep: false, buffer: false })
              setTanggal(event.target.value)
            }} />
          </label>
          <label className="confirmation">
            <input type="checkbox" checked={isStoreClosed} onChange={(event) => setIsStoreClosed(event.target.checked)} />
            <span>Restoran tutup pada tanggal target</span>
          </label>
          <label className="confirmation">
            <input type="checkbox" checked={isRamadan} onChange={(event) => setIsRamadan(event.target.checked)} />
            <span>Tanggal target berada dalam periode Ramadan</span>
          </label>
          <fieldset>
            <legend>Konfirmasi kualitas histori 28 hari sebelum tanggal target</legend>
            <label className="confirmation">
              <input type="checkbox" checked={konfirmasi.histori} onChange={(event) => setKonfirmasi({ ...konfirmasi, histori: event.target.checked })} />
              <span>Semua 28 hari sudah dicatat; hari tanpa pergerakan memang tidak ada pemakaian.</span>
            </label>
            <label className="confirmation">
              <input type="checkbox" checked={konfirmasi.resep} onChange={(event) => setKonfirmasi({ ...konfirmasi, resep: event.target.checked })} />
              <span>Resep dan satuan pemakaian 17 bahan sesuai data training dan menggunakan gram.</span>
            </label>
            <label className="confirmation">
              <input type="checkbox" checked={konfirmasi.buffer} onChange={(event) => setKonfirmasi({ ...konfirmasi, buffer: event.target.checked })} />
              <span>Penjualan pada histori tidak memakai buffer tambahan.</span>
            </label>
          </fieldset>
          <button className="button" type="submit" disabled={!siapGenerate}>
            {memproses ? 'Memproses...' : 'Buat prediksi ML'}
          </button>
          <StatusAksi status={status} />
        </form>
      </div>

      <div className="card forecast-results">
        <h2>Hasil untuk {tanggal}</h2>
        {!rows ? <Memuat /> : !barisML.length ? (
          <Kosong>Prediksi ML belum tersedia untuk tanggal ini. Hasil model lain tidak ditampilkan sebagai prediksi ML.</Kosong>
        ) : (
          <>
            <p className="muted">Sumber model: {versiML} · {barisML.length} dari 17 bahan · satuan gram</p>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Bahan</th><th>Estimasi pemakaian</th><th>Tanggal</th></tr></thead>
                <tbody>{barisML.map((row) => (
                  <tr key={row.bahan_id}>
                    <td>{row.nama}</td>
                    <td>{angka(row.jumlah_prediksi)} {row.satuan}</td>
                    <td>{row.tanggal}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
