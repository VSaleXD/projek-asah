import { Router } from "express";
import Joi from "joi";
import { query, tx } from "../db.js";
import {
  MODEL_VERSI_DS_DEFAULT,
  muatKamusBaselineDS,
  susunJadwalPrediksiDS,
} from "../domain/prediksi.js";
import { rekomendasiBelanja, statusStok } from "../domain/stok.js";
import { AppError, asyncHandler, validate } from "../http.js";
import { daftarBahanStok } from "../repo.js";
import {
  ML_INGREDIENTS,
  ML_PREDICTION_VERSION,
  requestForecast,
} from "../services/forecast.js";
import { registerInventoryInsight } from "./inventoryInsight.js";

const r = Router();
registerInventoryInsight(r, { Joi, query });
const polaTanggal = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .message("Tanggal harus berformat YYYY-MM-DD");

const itemPrediksi = Joi.object({
  tanggal: polaTanggal.required(),
  bahan_id: Joi.string().uuid(),
  nama_bahan: Joi.string().trim().min(1).max(100),
  jumlah_prediksi: Joi.number().min(0).required(),
})
  .or("bahan_id", "nama_bahan")
  .messages({
    "object.missing": "Setiap baris prediksi wajib menyertakan bahan_id (UUID) atau nama_bahan.",
  });

const skemaKirim = Joi.object({
  model_versi: Joi.string().trim().min(1).max(50).required(),
  data: Joi.array().items(itemPrediksi).min(1).max(5000).required(),
});

const skemaQuery = Joi.object({
  tanggal: polaTanggal,
  dari: polaTanggal,
  sampai: polaTanggal,
  bahan_id: Joi.string().uuid(),
  limit: Joi.number().integer().min(1).max(2000).default(500),
});

const skemaGenerate = Joi.object({
  tanggal_mulai: polaTanggal,
  hari: Joi.number().integer().min(1).max(30).default(7),
  buffer_pct: Joi.number().min(0).max(0.5).default(0),
  timpa_model_lain: Joi.boolean().default(false),
});

const skemaRingkasan = Joi.object({
  tanggal: polaTanggal,
});

const skemaGenerateML = Joi.object({
  prediction_date: polaTanggal
    .custom((value, helpers) => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
        ? value
        : helpers.error("date.base");
    })
    .required(),
  is_store_closed: Joi.number().integer().valid(0, 1).required(),
  is_ramadan_period: Joi.number().integer().valid(0, 1).required(),
  konfirmasi_histori_lengkap: Joi.boolean().valid(true).required(),
  konfirmasi_resep_dan_satuan: Joi.boolean().valid(true).required(),
  konfirmasi_tanpa_buffer: Joi.boolean().valid(true).required(),
});

async function muatPemetaanBahan(db) {
  const namaModel = ML_INGREDIENTS.map((item) => item.nama);
  const { rows } = await db.query(
    "select id, nama, satuan, aktif from bahan where upper(nama) = any($1::text[])",
    [namaModel],
  );
  const bahanByNama = new Map(rows.map((item) => [String(item.nama).trim().toUpperCase(), item]));
  const mapping = [];

  for (const ingredient of ML_INGREDIENTS) {
    const bahan = bahanByNama.get(ingredient.nama);
    if (!bahan || !bahan.aktif || String(bahan.satuan).trim().toLowerCase() !== "gram") {
      throw new AppError(
        409,
        "PEMETAAN_BAHAN_TIDAK_VALID",
        `Bahan model "${ingredient.nama}" harus tersedia, aktif, dan menggunakan satuan gram.`,
      );
    }
    mapping.push({ id_bahan: ingredient.id_bahan, bahan_id: bahan.id });
  }

  if (
    mapping.length !== ML_INGREDIENTS.length ||
    new Set(mapping.map((item) => item.bahan_id)).size !== ML_INGREDIENTS.length
  ) {
    throw new AppError(409, "PEMETAAN_BAHAN_TIDAK_VALID", "Pemetaan 17 bahan model tidak unik.");
  }
  return mapping;
}

async function muatHistoriML(db, tanggalTarget, mapping) {
  const { rows } = await db.query(
    `with mapping as (
       select * from jsonb_to_recordset($2::jsonb)
         as x(id_bahan integer, bahan_id uuid)
     ), kalender as (
       select ($1::date + n)::date as tanggal
         from generate_series(-28, -1) as g(n)
     )
     select k.tanggal::text as tanggal, m.id_bahan,
            coalesce(sum(-s.jumlah), 0)::float8 as total_pemakaian
       from mapping m
       cross join kalender k
       left join stok_movement s
         on s.bahan_id = m.bahan_id
        and s.tanggal = k.tanggal
        and s.tipe = 'penjualan'
        and s.jumlah < 0
      group by k.tanggal, m.id_bahan
      order by m.id_bahan, k.tanggal`,
    [tanggalTarget, JSON.stringify(mapping)],
  );

  const history = rows.map((row) => ({
    tanggal: row.tanggal,
    id_bahan: Number(row.id_bahan),
    total_pemakaian: Number(row.total_pemakaian),
    satuan_dasar: "gram",
  }));
  const kunciUnik = new Set(history.map((item) => `${item.tanggal}:${item.id_bahan}`));
  if (
    history.length !== ML_INGREDIENTS.length * 28 ||
    kunciUnik.size !== history.length ||
    history.some((item) => !Number.isFinite(item.total_pemakaian) || item.total_pemakaian < 0)
  ) {
    throw new AppError(409, "HISTORI_TIDAK_LENGKAP", "Histori 28 hari tidak lengkap atau tidak valid.");
  }
  return history;
}

export async function generateDanSimpanPrediksiDS(c, opsi = {}) {
  const {
    tanggal_mulai,
    hari = 7,
    buffer_pct = 0,
    timpa_model_lain = false,
  } = opsi;

  const tanggalMulai =
    tanggal_mulai ??
    (await c.query("select (now() at time zone 'Asia/Jakarta')::date::text as d")).rows[0].d;

  const { rows: daftarBahan } = await c.query(
    "select id, nama, satuan, aktif from bahan where aktif = true order by nama",
  );

  // Ambil rata-rata pemakaian aktual terbaru dari pergerakan penjualan 14 hari terakhir di DB (bila ada)
  const { rows: aktualRows } = await c.query(
    `select bahan_id, avg(pemakaian_harian)::numeric(12,3) as rata_harian
       from (
         select bahan_id, tanggal, sum(-jumlah) as pemakaian_harian
           from stok_movement
          where tipe = 'penjualan'
            and jumlah < 0
            and tanggal >= ($1::date - interval '14 days')
            and tanggal <= $1::date
          group by bahan_id, tanggal
       ) rekap
      group by bahan_id`,
    [tanggalMulai],
  );

  const rataAktualPerBahan = new Map(
    aktualRows.map((row) => [row.bahan_id, Number(row.rata_harian)]),
  );
  const { modelVersi, map: kamusBaseline } = muatKamusBaselineDS();

  const jadwal = susunJadwalPrediksiDS({
    daftarBahan,
    tanggalMulai,
    hari,
    kamusBaseline,
    rataAktualPerBahan,
    bufferWastePct: buffer_pct,
  });

  let disimpan = 0;
  for (const row of jadwal) {
    const res = await c.query(
      `insert into prediksi_pemakaian (tanggal, bahan_id, jumlah_prediksi, model_versi)
       values ($1, $2, $3, $4)
       on conflict (tanggal, bahan_id) do update
         set jumlah_prediksi = excluded.jumlah_prediksi,
             model_versi = excluded.model_versi,
             dibuat_pada = now()
       where $5::boolean
          or prediksi_pemakaian.model_versi is null
          or prediksi_pemakaian.model_versi like 'ds-%'`,
      [row.tanggal, row.bahan_id, row.jumlah_prediksi, modelVersi || MODEL_VERSI_DS_DEFAULT, timpa_model_lain],
    );
    disimpan += res.rowCount;
  }

  return {
    model_versi: modelVersi || MODEL_VERSI_DS_DEFAULT,
    tanggal_mulai: tanggalMulai,
    hari,
    bahan_aktif: daftarBahan.length,
    baris_dihitung: jadwal.length,
    baris_disimpan: disimpan,
  };
}

r.post("/", validate(skemaKirim), asyncHandler(async (req, res) => {
  const { model_versi, data } = req.body;

  const hasil = await tx(async (c) => {
    // Bila pengirim memakai nama_bahan (tanpa UUID bahan_id), petakan otomatis ke bahan.id
    const butuhLookup = data.some((d) => !d.bahan_id && d.nama_bahan);
    const petaNamaKeId = new Map();

    if (butuhLookup) {
      const { rows } = await c.query("select id, nama from bahan");
      for (const b of rows) {
        petaNamaKeId.set(String(b.nama).trim().toUpperCase(), b.id);
      }
    }

    const namaTidakDikenal = new Set();
    const siapSimpan = [];

    for (const d of data) {
      let idBahan = d.bahan_id;
      if (!idBahan && d.nama_bahan) {
        idBahan = petaNamaKeId.get(String(d.nama_bahan).trim().toUpperCase());
        if (!idBahan) {
          namaTidakDikenal.add(d.nama_bahan);
          continue;
        }
      }
      siapSimpan.push({
        tanggal: d.tanggal,
        bahan_id: idBahan,
        jumlah_prediksi: Math.round(Number(d.jumlah_prediksi) * 1000) / 1000,
      });
    }

    if (namaTidakDikenal.size > 0) {
      throw new AppError(
        422,
        "RELASI_TIDAK_VALID",
        "Sebagian nama_bahan tidak ditemukan pada master bahan.",
        [...namaTidakDikenal],
      );
    }

    for (const d of siapSimpan) {
      await c.query(
        `insert into prediksi_pemakaian (tanggal, bahan_id, jumlah_prediksi, model_versi)
         values ($1, $2, $3, $4)
         on conflict (tanggal, bahan_id) do update
           set jumlah_prediksi = excluded.jumlah_prediksi,
               model_versi = excluded.model_versi,
               dibuat_pada = now()`,
        [d.tanggal, d.bahan_id, d.jumlah_prediksi, model_versi],
      );
    }

    return { diterima: siapSimpan.length, model_versi };
  });

  res.status(201).json({ data: hasil });
}));

r.post("/generate", validate(skemaGenerate), asyncHandler(async (req, res) => {
  const hasil = await tx((c) => generateDanSimpanPrediksiDS(c, req.body));
  res.status(201).json({ data: hasil });
}));

r.post("/generate-ml", validate(skemaGenerateML), asyncHandler(async (req, res) => {
  const {
    prediction_date,
    is_store_closed,
    is_ramadan_period,
  } = req.body;
  const mapping = await muatPemetaanBahan({ query });
  const bahanIds = mapping.map((item) => item.bahan_id);

  const { rows: tersimpan } = await query(
    `select bahan_id, model_versi
       from prediksi_pemakaian
      where tanggal = $1::date and bahan_id = any($2::uuid[])`,
    [prediction_date, bahanIds],
  );
  if (
    tersimpan.length === ML_INGREDIENTS.length &&
    tersimpan.every((item) => item.model_versi === ML_PREDICTION_VERSION)
  ) {
    return res.json({
      data: { tanggal: prediction_date, model_versi: ML_PREDICTION_VERSION, diterima: tersimpan.length, digunakan_kembali: true },
    });
  }

  const history = await muatHistoriML({ query }, prediction_date, mapping);
  const forecast = await requestForecast(
    {
      prediction_date,
      is_store_closed,
      is_ramadan_period,
      history,
    },
    mapping,
  );

  const disimpan = await tx(async (c) => {
    let jumlah = 0;
    for (const item of forecast.data) {
      const result = await c.query(
        `insert into prediksi_pemakaian (tanggal, bahan_id, jumlah_prediksi, model_versi)
         values ($1, $2, $3, $4)
         on conflict (tanggal, bahan_id) do update
           set jumlah_prediksi = excluded.jumlah_prediksi,
               model_versi = excluded.model_versi,
               dibuat_pada = now()
         where prediksi_pemakaian.model_versi is null
            or prediksi_pemakaian.model_versi like 'ds-%'
            or prediksi_pemakaian.model_versi = $4`,
        [item.tanggal, item.bahan_id, item.jumlah_prediksi, forecast.model_versi],
      );
      jumlah += result.rowCount;
    }
    if (jumlah !== ML_INGREDIENTS.length) {
      throw new AppError(
        409,
        "PREDIKSI_MODEL_LAIN",
        "Prediksi untuk tanggal ini sudah berisi hasil dari model lain; hasil ML tidak disimpan.",
      );
    }
    return jumlah;
  });

  res.status(201).json({
    data: {
      tanggal: prediction_date,
      model_versi: forecast.model_versi,
      diterima: disimpan,
      digunakan_kembali: false,
    },
  });
}));

r.get("/ringkasan", validate(skemaRingkasan, "query"), asyncHandler(async (req, res) => {
  const targetTanggal =
    req.query.tanggal ??
    (await query("select ((now() at time zone 'Asia/Jakarta')::date + 1)::text as d")).rows[0].d;

  const bahanRows = await daftarBahanStok({ query }, targetTanggal);
  const bahanAktif = bahanRows.filter((b) => b.aktif);

  const rekomendasi = rekomendasiBelanja(
    bahanAktif.map((b) => ({
      bahan: b,
      stok: Number(b.stok),
      prediksi: Number(b.prediksi),
    })),
  );

  const { rows: infoModel } = await query(
    `select distinct model_versi
       from prediksi_pemakaian
      where tanggal = $1::date and model_versi is not null
      order by model_versi`,
    [targetTanggal],
  );

  const items = bahanAktif.map((b) => {
    const stok = Number(b.stok);
    const prediksi = Number(b.prediksi);
    const minimum = Number(b.stok_minimum);
    const proyeksiSisa = Math.round((stok - prediksi) * 1000) / 1000;
    return {
      bahan_id: b.id,
      nama: b.nama,
      satuan: b.satuan,
      kategori: b.kategori,
      stok,
      stok_minimum: minimum,
      stok_target: Number(b.stok_target),
      jumlah_prediksi: prediksi,
      proyeksi_sisa: proyeksiSisa,
      status_saat_ini: statusStok(stok, minimum),
      status_proyeksi_besok: statusStok(proyeksiSisa, minimum),
    };
  });

  const terprediksi = items.filter((i) => i.jumlah_prediksi > 0).length;

  res.json({
    data: {
      tanggal: targetTanggal,
      memakai_prediksi: terprediksi > 0,
      model_aktif: infoModel.map((m) => m.model_versi),
      total_bahan_aktif: items.length,
      total_bahan_terprediksi: terprediksi,
      total_rekomendasi_belanja: rekomendasi.length,
      rekomendasi_belanja: rekomendasi,
      items,
    },
  });
}));

r.get("/", validate(skemaQuery, "query"), asyncHandler(async (req, res) => {
  const { tanggal = null, dari = null, sampai = null, bahan_id = null, limit = 500 } = req.query;
  const { rows } = await query(
    `select p.tanggal::text as tanggal, p.bahan_id, b.nama, b.satuan, b.kategori,
            p.jumlah_prediksi::float8 as jumlah_prediksi, p.model_versi
       from prediksi_pemakaian p
       join bahan b on b.id = p.bahan_id
      where ($1::date is null or p.tanggal = $1::date)
        and ($2::date is null or p.tanggal >= $2::date)
        and ($3::date is null or p.tanggal <= $3::date)
        and ($4::uuid is null or p.bahan_id = $4::uuid)
      order by p.tanggal desc, b.nama
      limit $5`,
    [tanggal, dari, sampai, bahan_id, limit],
  );
  res.json({ data: rows });
}));

export default r;
