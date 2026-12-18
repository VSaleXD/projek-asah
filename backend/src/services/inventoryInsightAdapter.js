import { rekomendasiBelanja } from "../domain/stok.js";
import { ML_INGREDIENTS, ML_PREDICTION_VERSION } from "./forecast.js";

export async function loadInventoryInsightSnapshot(db, tanggal) {
  const { rows } = await db.query(
    `
    with kalender as (select (now() at time zone 'Asia/Jakarta')::date as hari),
    saldo as (select bahan_id, sum(jumlah) as stok from stok_movement group by bahan_id),
    bahan_prediksi as (
      select b.id, b.nama, b.satuan, b.aktif, b.stok_minimum, b.stok_target,
             b.ukuran_kemasan, p.jumlah_prediksi
        from kalender k
        join prediksi_pemakaian p on p.tanggal = k.hari + 1 and p.model_versi = $1
        join bahan b on b.id = p.bahan_id
       where b.aktif = true and upper(b.nama) = any($2::text[])
    )
    select k.hari::text as tanggal_stok, (k.hari + 1)::text as tanggal_prediksi,
           b.id, b.nama, b.satuan, b.aktif, b.stok_minimum, b.stok_target,
           b.ukuran_kemasan, coalesce(s.stok, 0) as stok, b.jumlah_prediksi
      from kalender k left join bahan_prediksi b on true
      left join saldo s on s.bahan_id = b.id
     order by b.nama, b.id`,
    [ML_PREDICTION_VERSION, ML_INGREDIENTS.map(({ nama }) => nama)],
  );
  const first = rows[0];
  const fail = (code) => Object.assign(new Error(code), { code });
  if (!first) throw fail("INVALID_SNAPSHOT");
  if (tanggal !== first.tanggal_prediksi) throw fail("INVALID_TARGET_DATE");
  const active = rows.filter((b) => b.id !== null);
  const seen = new Set();
  for (const b of active) {
    if (
      seen.has(b.id) ||
      ![b.stok, b.stok_minimum, b.stok_target, b.ukuran_kemasan].every(Number.isFinite) ||
      b.stok_minimum < 0 ||
      b.stok_target < 0 ||
      b.ukuran_kemasan <= 0 ||
      !Number.isFinite(b.jumlah_prediksi) ||
      b.jumlah_prediksi < 0
    )
      throw fail("INVALID_SNAPSHOT");
    seen.add(b.id);
  }
  const purchases = new Map(
    rekomendasiBelanja(
      active.map((b) => ({ bahan: b, stok: b.stok, prediksi: b.jumlah_prediksi })),
    ).map((b) => [b.bahan_id, b.jumlah_beli]),
  );
  const snapshot = {
    tanggal_stok: first.tanggal_stok,
    tanggal_prediksi: first.tanggal_prediksi,
    is_simulated: false,
    bahan_baku: active.map((b) => ({
      nama: b.nama,
      satuan: b.satuan,
      stok: b.stok,
      stok_minimum: b.stok_minimum,
      prediksi_tersedia: true,
      jumlah_prediksi: b.jumlah_prediksi,
      proyeksi_sisa: Math.round((b.stok - b.jumlah_prediksi) * 1000) / 1000,
      rekomendasi_belanja: purchases.get(b.id) ?? 0,
    })),
  };
  return snapshot;
}
