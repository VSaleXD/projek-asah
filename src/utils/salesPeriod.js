// Kalender operasional WIB, bukan zona waktu perangkat.
export function hariJakarta() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const get = (type) => parts.find((p) => p.type === type).value
  return get('year') + '-' + get('month') + '-' + get('day')
}

export const geserTanggal = (tanggal, offset) => {
  const date = new Date(tanggal + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}
export const formatTanggal = (tanggal, options = { day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat('id-ID', { ...options, timeZone: 'UTC' }).format(new Date(tanggal + 'T00:00:00Z'))

export function tanggalPeriode(periode, hari) {
  const date = new Date(hari + 'T00:00:00Z')
  const panjang = periode === 'bulan' ? date.getUTCDate() : periode === 'minggu' ? (date.getUTCDay() + 6) % 7 + 1 : 1
  return Array.from({ length: panjang }, (_, i) => geserTanggal(hari, i - panjang + 1))
}

export function kelompokPenjualan(rows, periode) {
  if (periode !== 'bulan') return rows.map((row) => ({ ...row, key: row.tanggal, label: formatTanggal(row.tanggal, { weekday: 'short' }), detail: formatTanggal(row.tanggal, { weekday: 'long', day: 'numeric', month: 'short' }) }))
  const groups = []
  for (let i = 0; i < rows.length; i += 7) {
    const week = rows.slice(i, i + 7)
    const first = week[0].tanggal
    const last = week.at(-1).tanggal
    groups.push({
      key: first, label: first.slice(-2).replace(/^0/, '') + '–' + last.slice(-2).replace(/^0/, ''),
      detail: formatTanggal(first) + ' – ' + formatTanggal(last),
      porsi: week.reduce((n, row) => n + row.porsi, 0),
      transaksi: week.reduce((n, row) => n + row.transaksi, 0),
    })
  }
  return groups
}
