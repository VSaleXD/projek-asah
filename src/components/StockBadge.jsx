import { statusStok, stockLabels } from '../utils/stockStatus.js'

export default function StockBadge({ bahan }) {
  const status = statusStok(bahan)
  return <span className={'chip ' + status}><span aria-hidden="true" className="chip-dot"/>{stockLabels[status]}</span>
}
