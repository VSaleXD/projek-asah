import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, pesanError } from '../api/client.js'
import { PageTitle, StatusAksi } from '../components/PageState.jsx'
import UiIcon from '../components/UiIcon.jsx'
import '../style/login.css'

export default function Login() {
  const [kode, setKode] = useState(sessionStorage.getItem('kode_akses') || '')
  const [status, setStatus] = useState(null)
  const [tampilkanKode, setTampilkanKode] = useState(false)
  const navigate = useNavigate()
  const labelVisibilitas = tampilkanKode ? 'Sembunyikan kode akses' : 'Tampilkan kode akses'

  const masuk = async (e) => {
    e.preventDefault()
    sessionStorage.setItem('kode_akses', kode)
    setStatus({ type: 'memuat', text: 'Memeriksa kode akses...' })
    try {
      await api.get('/bahan')
      setStatus({ type: 'berhasil', text: 'Kode akses diterima.' })
      setTimeout(() => navigate('/'), 400)
    } catch (err) {
      sessionStorage.removeItem('kode_akses')
      setStatus({ type: 'gagal', text: pesanError(err) })
    }
  }

  return (
    <div className="tengah">
      <section>
        <form className="card form-card narrow" onSubmit={masuk}>
          <PageTitle>Masuk staf</PageTitle>
          <div className="access-code-field">
            <label htmlFor="kode-akses">Kode akses</label>
            <div className="access-code-input">
              <input
                id="kode-akses"
                type={tampilkanKode ? 'text' : 'password'}
                value={kode}
                onChange={(e) => setKode(e.target.value)}
                autoComplete="current-password"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
              <button
                type="button"
                className="access-code-toggle"
                aria-label={labelVisibilitas}
                aria-controls="kode-akses"
                title={labelVisibilitas}
                onClick={() => setTampilkanKode((terlihat) => !terlihat)}
              >
                <UiIcon name={tampilkanKode ? 'eyeOff' : 'eye'} size={22} />
              </button>
            </div>
          </div>
          <button className="button" type="submit">Masuk</button>
          <StatusAksi status={status} />
        </form>
      </section>
    </div>
  )
}
