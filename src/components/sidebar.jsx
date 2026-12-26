import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import logo from '../assets/Logo.jpg'
import UiIcon from './UiIcon.jsx'

const groups = [
  {
    title: '',
    links: [['/', 'Dashboard', 'dashboard']],
  },
  {
    title: 'Data utama',
    links: [
      ['/bahan', 'Bahan', 'box'],
      ['/menu', 'Menu & resep', 'menu'],
    ],
  },
  {
    title: 'Operasional',
    links: [
      ['/kasir', 'Kasir', 'cashier'],
      // ['/penjualan', 'Rekap penjualan', 'chart'],
      ['/opname', 'Cek stok', 'check'],
      ['/belanja', 'Belanja', 'bag'],
      ['/prediksi', 'Prediksi pemakaian', 'forecast'],
      ['/riwayat', 'Riwayat', 'history'],
    ],
  },
]

export default function Sidebar() {
  const [menuOpen, setMenuOpen] = useState(false)
  const toggleRef = useRef(null)

  // Mobile: drawer terbuka menjadi area scroll yang terpisah.
  // Desktop: konten utama tetap dapat di-scroll seperti biasa.
  useEffect(() => {
    if (!menuOpen) return

    const mobile = window.matchMedia('(max-width: 899px)')
    const main = document.querySelector('.app-layout > main')
    const initialInert = main?.inert ?? false

    const sync = () => {
      document.body.classList.toggle('mobile-nav-open', mobile.matches)
      if (main) main.inert = mobile.matches || initialInert
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && mobile.matches) {
        setMenuOpen(false)
        toggleRef.current?.focus()
      }
    }

    sync()
    mobile.addEventListener('change', sync)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.classList.remove('mobile-nav-open')
      if (main) main.inert = initialInert
      mobile.removeEventListener('change', sync)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [menuOpen])

  return (
    <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
      <header className="sidebar-header">
        <NavLink
          className="sidebar-brand"
          to="/"
          onClick={() => setMenuOpen(false)}
        >
          <img src={logo} alt="" className="sidebar-logo" />
          <span className="sidebar-brand-text">
            <strong>Stok Dapur</strong>
            <small>Ale's Place Cipoho</small>
          </span>
        </NavLink>
        <button
          ref={toggleRef}
          type="button"
          className="menu-toggle"
          aria-label={menuOpen ? 'Tutup navigasi' : 'Buka navigasi'}
          aria-expanded={menuOpen}
          aria-controls="navigasi-utama"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
          <span />
        </button>
      </header>

      <nav id="navigasi-utama" className="sidebar-nav" aria-label="Navigasi utama">
        {groups.map((group) => (
          <div className="nav-group" key={group.title}>
            {group.title && <div className="nav-group-title">{group.title}</div>}
            {group.links.map(([path, label, icon]) => (
              <NavLink
                key={path}
                to={path}
                end={path === '/'}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) => (isActive ? 'active' : '')}
              >
                <UiIcon name={icon} />
                <span className="nav-label">{label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  )
}
