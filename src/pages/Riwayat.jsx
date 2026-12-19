import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { Galat, Kosong, Memuat, PageTitle, ambilPesan } from '../components/PageState.jsx'
import '../style/riwayat.css'

const BATAS_RIWAYAT = 500 // Batas parameter limit yang sudah didukung API.
const PILIHAN_BARIS = [10, 25, 50]
const FILTER_AWAL = { bahan_id: '', dari: '', sampai: '' }

function nomorHalaman(aktif, total) {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1)
  if (aktif <= 3) return [1, 2, 3, 4, 'akhir', total]
  if (aktif >= total - 2) return [1, 'awal', total - 3, total - 2, total - 1, total]
  return [1, 'awal', aktif - 1, aktif, aktif + 1, 'akhir', total]
}

export default function Riwayat() {
  const [bahan, setBahan] = useState([])
  const [rows, setRows] = useState(null)
  const [filter, setFilter] = useState(FILTER_AWAL)
  const [error, setError] = useState('')
  const [errorBahan, setErrorBahan] = useState('')
  const [ulang, setUlang] = useState(0)
  const [ulangBahan, setUlangBahan] = useState(0)
  const [halaman, setHalaman] = useState(1)
  const [perHalaman, setPerHalaman] = useState(10)
  const tableRef = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    api.get('/bahan', { signal: controller.signal })
      .then((r) => { if (!controller.signal.aborted) setBahan(r.data.data) })
      .catch((e) => { if (!controller.signal.aborted) setErrorBahan(ambilPesan(e)) })
    return () => controller.abort()
  }, [ulangBahan])

  useEffect(() => {
    const controller = new AbortController()
    // Filter kosong tidak dikirim agar tetap sesuai validasi UUID/tanggal backend.
    const params = {
      ...Object.fromEntries(Object.entries(filter).filter(([, value]) => value !== '')),
      limit: BATAS_RIWAYAT,
    }
    api.get('/stok/pergerakan', { params, signal: controller.signal })
      .then((r) => { if (!controller.signal.aborted) setRows(r.data.data) })
      .catch((e) => { if (!controller.signal.aborted) setError(ambilPesan(e)) })
    return () => controller.abort()
  }, [filter, ulang])

  const total = rows?.length ?? 0
  const totalHalaman = Math.max(1, Math.ceil(total / perHalaman))
  const aktif = Math.min(halaman, totalHalaman)
  const awal = (aktif - 1) * perHalaman
  const terakhir = Math.min(awal + perHalaman, total)
  const tampil = rows?.slice(awal, terakhir) ?? []

  function ubahFilter(nama, nilai) {
    if (filter[nama] === nilai) return
    setFilter((prev) => ({ ...prev, [nama]: nilai }))
    setHalaman(1)
    setError('')
    setRows(null)
  }

  function pindahHalaman(nomor) {
    const berikutnya = Math.max(1, Math.min(totalHalaman, nomor))
    setHalaman(berikutnya)
    kembaliKeAtasTabel()
  }

  function kembaliKeAtasTabel() {
    const tabel = tableRef.current
    if (!tabel) return
    tabel.scrollTop = 0
    const batasAtas = window.matchMedia('(max-width: 899px)').matches
      ? document.querySelector('.sidebar-header')?.getBoundingClientRect().height ?? 76
      : 0
    if (tabel.getBoundingClientRect().top < batasAtas) {
      tabel.scrollIntoView({ block: 'start', behavior: 'auto' })
    }
  }

  function ubahJumlahBaris(e) {
    setPerHalaman(Number(e.target.value))
    setHalaman(1)
    kembaliKeAtasTabel()
  }

  function cobaLagi() {
    setError('')
    setRows(null)
    setHalaman(1)
    setUlang((prev) => prev + 1)
  }

  return <section className="riwayat-page">
    <PageTitle>Riwayat stok</PageTitle>
    <div className="card filters">
      <label>Bahan
        <select aria-label="Bahan" value={filter.bahan_id} onChange={(e) => ubahFilter('bahan_id', e.target.value)}>
          <option value="">Semua bahan</option>
          {bahan.map((b) => <option key={b.id} value={b.id}>{b.nama}</option>)}
        </select>
      </label>
      <label>Dari<input type="date" value={filter.dari} onChange={(e) => ubahFilter('dari', e.target.value)}/></label>
      <label>Sampai<input type="date" value={filter.sampai} onChange={(e) => ubahFilter('sampai', e.target.value)}/></label>
    </div>

    {errorBahan && <Galat pesan={errorBahan} onUlang={() => {
      setErrorBahan('')
      setUlangBahan((prev) => prev + 1)
    }}/>}

    {error ? <Galat pesan={error} onUlang={cobaLagi}/>
      : rows === null ? <Memuat/>
      : !total ? <Kosong>Tidak ada pergerakan pada filter ini.</Kosong>
      : <div className="card">
        <p className="riwayat-scroll-hint">Gulir tabel untuk melihat baris dan kolom lainnya.</p>
        <div ref={tableRef} className="table-wrap refined-table riwayat-table" role="region" aria-label="Tabel riwayat stok" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Tanggal</th>
                <th scope="col">Bahan</th>
                <th scope="col">Jenis</th>
                <th scope="col">Jumlah</th>
                <th scope="col">Catatan</th>
              </tr>
            </thead>
            <tbody>
              {tampil.map((r) => <tr key={r.id}>
                <td>{r.tanggal}</td>
                <td>{r.nama}</td>
                <td>{r.tipe}</td>
                <td>{r.jumlah} {r.satuan}</td>
                <td>{r.catatan || '-'}</td>
              </tr>)}
            </tbody>
          </table>
        </div>

        <div className="riwayat-pagination">
          <div className="riwayat-page-info">
            <p role="status" aria-live="polite">Menampilkan <strong>{awal + 1}–{terakhir}</strong> dari {total} data</p>
            <label className="riwayat-page-size">Baris per halaman
              <select aria-label="Baris per halaman" value={perHalaman} onChange={ubahJumlahBaris}>
                {PILIHAN_BARIS.map((jumlah) => <option key={jumlah} value={jumlah}>{jumlah}</option>)}
              </select>
            </label>
          </div>
          {totalHalaman > 1 && <nav className="riwayat-page-nav" aria-label="Navigasi halaman riwayat">
            <button type="button" className="riwayat-page-button" aria-label="Halaman sebelumnya"
              disabled={aktif === 1} onClick={() => pindahHalaman(aktif - 1)}><span aria-hidden="true">‹</span></button>
            <div className="riwayat-page-numbers">
              {nomorHalaman(aktif, totalHalaman).map((nomor) => typeof nomor === 'number'
                ? <button key={nomor} type="button"
                  className={'riwayat-page-button' + (nomor === aktif ? ' active' : '')}
                  aria-label={'Halaman ' + nomor} aria-current={nomor === aktif ? 'page' : undefined}
                  onClick={() => pindahHalaman(nomor)}>{nomor}</button>
                : <span className="riwayat-page-ellipsis" key={nomor} aria-hidden="true">…</span>)}
            </div>
            <span className="riwayat-page-indicator">Halaman {aktif} dari {totalHalaman}</span>
            <button type="button" className="riwayat-page-button" aria-label="Halaman selanjutnya"
              disabled={aktif === totalHalaman} onClick={() => pindahHalaman(aktif + 1)}><span aria-hidden="true">›</span></button>
          </nav>}
        </div>
        {total === BATAS_RIWAYAT && <p className="riwayat-limit-note">Menampilkan hingga 500 catatan terbaru sesuai filter. Persempit rentang tanggal untuk melihat catatan yang lebih lama.</p>}
      </div>}
  </section>
}
