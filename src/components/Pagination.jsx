import '../style/pagination.css'

const PILIHAN_BARIS = [10, 25, 50]

function nomorHalaman(aktif, total) {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1)
  if (aktif <= 3) return [1, 2, 3, 4, 'akhir', total]
  if (aktif >= total - 2) return [1, 'awal', total - 3, total - 2, total - 1, total]
  return [1, 'awal', aktif - 1, aktif, aktif + 1, 'akhir', total]
}

export default function Pagination({
  pagination, label = 'Navigasi halaman', unit = 'data',
  compact = false, showSize = !compact, disabled = false, scrollRef, onChange,
}) {
  const { page, total, totalPages, pageSize, start, end, goTo, setPageSize } = pagination
  if (!total) return null
  if (!showSize && totalPages === 1) return null

  function scrollToStart() {
    const list = scrollRef?.current
    if (!list) return
    list.scrollTo({ top: 0, left: list.scrollLeft, behavior: 'auto' })
    const margin = window.matchMedia('(max-width: 899px)').matches ? 86 : 12
    if (list.getBoundingClientRect().top < margin) {
      list.scrollIntoView({ block: 'start', behavior: 'auto' })
    }
  }

  function gantiHalaman(nomor) {
    if (nomor === page || disabled) return
    goTo(nomor)
    onChange?.(nomor, pageSize)
    scrollToStart()
  }

  function gantiUkuran(e) {
    const size = Number(e.target.value)
    setPageSize(size)
    onChange?.(1, size)
    scrollToStart()
  }

  return <div className={'pagination no-print' + (compact ? ' pagination-compact' : '')}>
    <div className="pagination-info">
      <p role="status">Menampilkan <strong>{start + 1}–{end}</strong> dari {total} {unit}</p>
      {showSize && <label className="pagination-size">Baris per halaman
        <select aria-label={label + ' — baris per halaman'} value={pageSize} disabled={disabled} onChange={gantiUkuran}>
          {PILIHAN_BARIS.map((jumlah) => <option key={jumlah} value={jumlah}>{jumlah}</option>)}
        </select>
      </label>}
    </div>
    {totalPages > 1 && <nav className="pagination-nav" aria-label={label}>
      <button type="button" className="pagination-button" aria-label="Halaman sebelumnya"
        disabled={disabled || page === 1} onClick={() => gantiHalaman(page - 1)}><span aria-hidden="true">‹</span></button>
      {!compact && <div className="pagination-numbers">
        {nomorHalaman(page, totalPages).map((nomor) => typeof nomor === 'number'
          ? <button key={nomor} type="button" className={'pagination-button' + (nomor === page ? ' active' : '')}
            aria-label={'Halaman ' + nomor} aria-current={nomor === page ? 'page' : undefined} disabled={disabled}
            onClick={() => gantiHalaman(nomor)}>{nomor}</button>
          : <span className="pagination-ellipsis" key={nomor} aria-hidden="true">…</span>)}
      </div>}
      <span className="pagination-indicator">Halaman {page} dari {totalPages}</span>
      <button type="button" className="pagination-button" aria-label="Halaman selanjutnya"
        disabled={disabled || page === totalPages} onClick={() => gantiHalaman(page + 1)}><span aria-hidden="true">›</span></button>
    </nav>}
  </div>
}
