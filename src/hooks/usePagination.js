import { useState } from 'react'

// Paginasi hanya menyaring tampilan: data penuh tetap dimiliki halaman induk.
export default function usePagination(items, { defaultSize = 10, resetKey = '' } = {}) {
  const [state, setState] = useState({ page: 1, size: defaultSize, key: resetKey })
  // Perubahan konteks (misalnya tanggal dari URL) mengembalikan halaman ke awal.
  if (state.key !== resetKey) setState({ ...state, page: 1, key: resetKey })
  const total = items.length
  const totalPages = Math.max(1, Math.ceil(total / state.size))
  const page = Math.max(1, Math.min(state.key === resetKey ? state.page : 1, totalPages))
  const start = (page - 1) * state.size
  const end = Math.min(start + state.size, total)
  const goTo = (next) => setState((prev) => ({ ...prev, page: Math.max(1, next), key: resetKey }))
  const setPageSize = (size) => setState({ page: 1, size, key: resetKey })

  return {
    page, pageSize: state.size, total, totalPages, start, end,
    items: items.slice(start, end),
    goTo, setPageSize, reset: () => goTo(1),
  }
}
