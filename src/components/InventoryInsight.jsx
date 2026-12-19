import { useState } from 'react'
import { api } from '../api/client.js'
import { ambilPesan, Kosong } from './PageState.jsx'

const angka = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
const formatTanggal = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' })
const gayaPoinStok = { padding: 0, borderBottom: 0 }

function pesanCadangan(alasan) {
  switch (alasan) {
    case 'AI_RATE_LIMIT':
      return 'Batas permintaan atau kuota Gemini tercapai. Coba perbarui insight nanti.'
    case 'AI_TIMEOUT':
      return 'Gemini terlalu lama merespons. Coba perbarui insight beberapa saat lagi.'
    case 'AI_CONNECTION_ERROR':
      return 'Server tidak dapat terhubung ke Gemini. Coba perbarui insight nanti.'
    case 'EMPTY_AI_RESPONSE':
    case 'INVALID_AI_RESPONSE':
      return 'Jawaban Gemini kosong atau tidak sesuai dengan data stok. Coba perbarui insight.'
    case 'GENAI_DISABLED':
      return 'Gemini belum diaktifkan.'
    case 'MISSING_API_KEY':
    case 'AI_AUTH_ERROR':
      return 'Akses ke Gemini belum tersedia.'
    default:
      return 'Gemini sedang tidak tersedia. Coba perbarui insight nanti.'
  }
}

function PrioritasBahan({ item }) {
  const jumlah = (nilai) => `${angka.format(nilai)} ${item.satuan}`
  const kritis = item.tingkat_urgensi === 'KRITIS'

  return (
    <li>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <strong>{item.nama}</strong>
        <span
          className="chip"
          style={
            kritis
              ? { background: '#fce5e2', color: 'var(--enji-gelap)' }
              : { background: 'var(--washi-gelap)', color: '#774309' }
          }
        >
          {kritis ? 'Kritis' : 'Peringatan'}
        </span>
      </div>
      <p style={{ margin: '6px 0' }}>
        {item.masalah} {item.tindakan}
      </p>
      <ul className="muted" style={{ margin: '0 0 4px', paddingInlineStart: 20, listStyle: 'disc' }}>
        <li style={gayaPoinStok}>Stok {jumlah(item.stok)}</li>
        <li style={gayaPoinStok}>Minimum {jumlah(item.stok_minimum)}</li>
        {item.prediksi_tersedia ? (
          <>
            <li style={gayaPoinStok}>Prediksi pemakaian {jumlah(item.jumlah_prediksi)}</li>
            <li style={gayaPoinStok}>Proyeksi sisa {jumlah(item.proyeksi_sisa)}</li>
          </>
        ) : (
          <li style={gayaPoinStok}>Prediksi belum tersedia</li>
        )}
      </ul>
      {item.rekomendasi_belanja != null && (
        <strong style={{ color: 'var(--enji-gelap)' }}>
          Rekomendasi beli {jumlah(item.rekomendasi_belanja)}
        </strong>
      )}
    </li>
  )
}

function HasilInsight({ hasil }) {
  const [semua, setSemua] = useState(false)
  const { ringkasan, prioritas } = hasil
  const sumber = hasil.source === 'GENERATIVE_AI' ? 'Gemini' : 'Aturan persediaan'
  const batas = 5

  if (ringkasan.total_bahan === 0) {
    return <Kosong>Prediksi ML untuk besok belum tersedia. Buat prediksi ML untuk tanggal besok, lalu perbarui insight.</Kosong>
  }

  return (
    <>
      <div className="recipe-summary" role="status">
        <span>
          <strong>{ringkasan.total_bahan}</strong> bahan dengan prediksi ML
        </span>
        <span>
          <strong>{ringkasan.perlu_perhatian}</strong> perlu perhatian
        </span>
        <span>
          <strong>{ringkasan.proyeksi_aman}</strong> diproyeksikan aman
        </span>
      </div>
      <p className="muted">
        Sumber analisis · {sumber}
        {hasil.model && ` (${hasil.model})`}
      </p>
      {hasil.fallback_used ? (
        <p className="muted" role="status">
          {pesanCadangan(hasil.fallback_reason)} Insight ini tetap dihitung dengan aturan persediaan.
        </p>
      ) : (
        hasil.catatan && <p>{hasil.catatan}</p>
      )}
      {prioritas.length === 0 ? (
        <Kosong>Tidak ada bahan yang perlu diprioritaskan.</Kosong>
      ) : (
        <ol className="shopping-list" aria-label="Prioritas bahan">
          {(semua ? prioritas : prioritas.slice(0, batas)).map((item) => (
            <PrioritasBahan key={item.nama} item={item} />
          ))}
        </ol>
      )}
      {prioritas.length > batas && (
        <button
          className="button secondary small-button"
          type="button"
          aria-expanded={semua}
          onClick={() => setSemua(!semua)}
        >
          {semua ? 'Tampilkan lebih sedikit' : `Lihat semua ${prioritas.length} prioritas`}
        </button>
      )}
    </>
  )
}

export default function InventoryInsight({ tanggalBesok }) {
  const [hasil, setHasil] = useState(null)
  const [memuat, setMemuat] = useState(false)
  const [galat, setGalat] = useState('')
  const tanggal = hasil?.tanggal_prediksi ?? tanggalBesok()

  async function buatInsight() {
    setMemuat(true)
    setGalat('')
    setHasil(null)
    try {
      const respons = await api.post(
        '/prediksi/inventory-insight',
        { tanggal: tanggalBesok() },
        { timeout: 60_000 },
      )
      setHasil(respons.data.data)
    } catch (error) {
      setGalat(
        error.response?.status >= 500
          ? 'Server belum bisa memuat insight stok. Coba lagi nanti.'
          : ambilPesan(error),
      )
    } finally {
      setMemuat(false)
    }
  }

  return (
    <section
      className="card"
      aria-labelledby="judul-insight"
      style={{ marginTop: 20, scrollMarginTop: 112, overflowWrap: 'anywhere' }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <h2 id="judul-insight" style={{ margin: '0 0 4px' }}>
            Insight stok besok
          </h2>
          <span className="muted">
            Khusus 17 bahan model ML untuk {formatTanggal.format(new Date(tanggal))} (WIB)
          </span>
        </div>
        <button className="button" type="button" onClick={buatInsight} disabled={memuat}>
          {memuat ? 'Menganalisis stok…' : galat ? 'Coba lagi' : hasil ? 'Perbarui insight' : 'Buat insight'}
        </button>
      </div>
      {galat && (
        <p className="error" role="alert">
          {galat}
        </p>
      )}
      {hasil && <HasilInsight hasil={hasil} />}
    </section>
  )
}
