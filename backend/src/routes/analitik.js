import { Router } from "express";
import Joi from "joi";
import { query } from "../db.js";
import { muatKamusBaselineDS } from "../domain/prediksi.js";
import { asyncHandler, validate } from "../http.js";
import { daftarBahanStok } from "../repo.js";

const r = Router();
const bulatkan = (n) => Math.round(n * 1000) / 1000;

const skemaAnalitik = Joi.object({
  basis: Joi.string().valid("mean", "weekday", "weekend").default("mean"),
  z_score: Joi.number().min(0.5).max(3.0).default(1.65),
  buffer_pct: Joi.number().min(0).max(0.3).default(0.05),
});

export function hitungAnalitikPersediaan(bahanRows, profilMap, opsi = {}) {
  const { basis = "mean", z_score: zScore = 1.65, buffer_pct: bufferPct = 0.05 } = opsi;
  const faktorWaste = 1 + bufferPct;

  const items = bahanRows
    .filter((b) => b.aktif !== false)
    .map((b) => {
      const namaKey = String(b.nama).trim().toUpperCase();
      const prof = profilMap?.get(namaKey);
      const stok = Number(b.stok ?? 0);
      const ukuranKemasan = Math.max(0.001, Number(b.ukuran_kemasan ?? prof?.ukuran_kemasan ?? 1));
      const hargaKemasan = Number(prof?.harga_kemasan ?? 0);
      const leadTime = Number(prof?.lead_time_hari ?? 2);

      const stokMinDb = Number(b.stok_minimum ?? 0);
      const stokTargetDb = Number(b.stok_target ?? 0);
      // Jika file baseline tidak tersedia atau bahan baru (mis. bahan DUMMY), turunkan burn rate dari (stok_target - stok_minimum) / 2
      const fallbackBurnMean = !prof && stokTargetDb > stokMinDb ? bulatkan((stokTargetDb - stokMinDb) / 2) : 0;
      const fallbackWeekday = bulatkan(fallbackBurnMean * 0.78);
      const fallbackWeekend = bulatkan(fallbackBurnMean * 1.38);

      const brRaw = prof
        ? basis === "weekend"
          ? Number(prof.burn_rate_weekend ?? prof.burn_rate_mean ?? 0)
          : basis === "weekday"
            ? Number(prof.burn_rate_weekday ?? prof.burn_rate_mean ?? 0)
            : Number(prof.burn_rate_mean ?? 0)
        : basis === "weekend"
          ? fallbackWeekend
          : basis === "weekday"
            ? fallbackWeekday
            : fallbackBurnMean;
      const burnRate = bulatkan(brRaw * faktorWaste);
      const stdDev = (prof ? Number(prof.burn_rate_std ?? 0) : fallbackBurnMean * 0.35) * faktorWaste;

      const safetyStock = prof
        ? bulatkan(zScore * stdDev * Math.sqrt(leadTime))
        : bulatkan(Math.max(0, stokMinDb - fallbackBurnMean * leadTime));
      const rop = prof
        ? bulatkan(burnRate * leadTime + safetyStock)
        : bulatkan(stokMinDb);
      const stokTarget = prof
        ? bulatkan(Math.max(rop, burnRate * (leadTime + 2) + safetyStock))
        : bulatkan(Math.max(rop, stokTargetDb));

      const doi = burnRate > 0 ? bulatkan(Math.max(0, stok) / burnRate) : null;

      let statusAnalitik = "AMAN";
      if (stok < 0) {
        statusAnalitik = "MINUS";
      } else if (burnRate <= 0 && stokMinDb <= 0) {
        statusAnalitik = "TIDAK_AKTIF";
      } else if (stok < safetyStock) {
        statusAnalitik = "KRITIS";
      } else if (stok < rop) {
        statusAnalitik = "MENIPIS";
      }

      const kekurangan = stok < rop ? bulatkan(Math.max(0, stokTarget - stok)) : 0;
      const saranKemasan = kekurangan > 0 ? Math.ceil(kekurangan / ukuranKemasan) : 0;
      const estimasiBiaya = Math.round(saranKemasan * hargaKemasan);

      return {
        bahan_id: b.id,
        nama: b.nama,
        kategori: b.kategori || prof?.kategori || "Tanpa kategori",
        satuan: b.satuan,
        stok: bulatkan(stok),
        stok_minimum_db: bulatkan(stokMinDb),
        ukuran_kemasan: bulatkan(ukuranKemasan),
        daily_burn_rate: burnRate,
        burn_rate_weekday: bulatkan((prof ? Number(prof.burn_rate_weekday ?? 0) : fallbackWeekday) * faktorWaste),
        burn_rate_weekend: bulatkan((prof ? Number(prof.burn_rate_weekend ?? 0) : fallbackWeekend) * faktorWaste),
        lead_time_hari: leadTime,
        safety_stock: safetyStock,
        reorder_point: rop,
        stok_target: stokTarget,
        days_of_inventory: doi,
        status_analitik: statusAnalitik,
        kekurangan_unit: kekurangan,
        saran_kemasan_beli: saranKemasan,
        estimasi_biaya_rp: estimasiBiaya,
      };
    });

  const prioritasUrutan = { MINUS: 0, KRITIS: 1, MENIPIS: 2, AMAN: 3, TIDAK_AKTIF: 4 };
  items.sort((a, b) => {
    const p = (prioritasUrutan[a.status_analitik] ?? 9) - (prioritasUrutan[b.status_analitik] ?? 9);
    if (p !== 0) return p;
    return b.daily_burn_rate - a.daily_burn_rate;
  });

  const ringkasan = {
    total_bahan: items.length,
    minus: items.filter((i) => i.status_analitik === "MINUS").length,
    kritis: items.filter((i) => i.status_analitik === "KRITIS").length,
    menipis: items.filter((i) => i.status_analitik === "MENIPIS").length,
    aman: items.filter((i) => i.status_analitik === "AMAN").length,
    tidak_aktif: items.filter((i) => i.status_analitik === "TIDAK_AKTIF").length,
    total_item_perlu_beli: items.filter((i) => i.saran_kemasan_beli > 0).length,
    estimasi_total_belanja_rp: items.reduce((acc, i) => acc + i.estimasi_biaya_rp, 0),
  };

  const topBurnRate = [...items]
    .filter((i) => i.daily_burn_rate > 0)
    .sort((a, b) => b.daily_burn_rate - a.daily_burn_rate)
    .slice(0, 10)
    .map((i) => ({
      nama: i.nama,
      satuan: i.satuan,
      daily_burn_rate: i.daily_burn_rate,
      burn_rate_weekday: i.burn_rate_weekday,
      burn_rate_weekend: i.burn_rate_weekend,
      kenaikan_weekend_pct:
        i.burn_rate_weekday > 0
          ? Math.round(((i.burn_rate_weekend - i.burn_rate_weekday) / i.burn_rate_weekday) * 1000) / 10
          : 0,
    }));

  const kategoriDaftar = [...new Set(items.map((i) => i.kategori))].sort();

  return {
    parameter: { basis, z_score: zScore, buffer_pct: bufferPct },
    ringkasan,
    top_burn_rate: topBurnRate,
    kategori: kategoriDaftar,
    items,
  };
}

r.get("/ringkasan", validate(skemaAnalitik, "query"), asyncHandler(async (req, res) => {
  const bahanRows = await daftarBahanStok({ query });
  let profilMap = new Map();
  let modelVersi = "db-fallback";
  let sumberBaselineTersedia = false;
  try {
    const loaded = muatKamusBaselineDS();
    profilMap = loaded.map;
    modelVersi = loaded.modelVersi;
    sumberBaselineTersedia = true;
  } catch {
    // Tetap berfungsi dengan metrik stok_minimum/stok_target dari DB jika file baseline belum dipasang
  }

  const analitik = hitungAnalitikPersediaan(bahanRows, profilMap, req.query);
  res.json({
    data: {
      model_versi: modelVersi,
      sumber_baseline_ds_tersedia: sumberBaselineTersedia,
      transparansi_data: {
        cakupan_resep_primer_pct: 59.02,
        cakupan_resep_sintetis_crispdm_pct: 40.54,
        cakupan_total_fnb_pct: 99.55,
        catatan: "Burn Rate & Safety Stock dihitung dari 13 bulan data primer NutaCloud x BoM Hibrida (59% resep primer 2018 + 41% resep sintetis CRISP-DM). Saldo awal sebelum Stock Opname pertama bersifat simulasi.",
      },
      ...analitik,
    },
  });
}));

export default r;
