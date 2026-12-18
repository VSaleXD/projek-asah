// Klasifikasi visual saja. Status/aturan stok di server tidak diubah.
export const stockLabels = { aman: 'Aman', menipis: 'Menipis', habis: 'Habis' }

export function statusStok(bahan) {
  if (Number(bahan.stok) <= 0) return 'habis'
  return bahan.status === 'menipis' ? 'menipis' : 'aman'
}

export function ringkasStok(bahan) {
  const aktif = bahan.filter((b) => b.aktif)
  const counts = { aman: 0, menipis: 0, habis: 0 }
  aktif.forEach((b) => { counts[statusStok(b)] += 1 })
  return { aktif, ...counts, total: aktif.length }
}
