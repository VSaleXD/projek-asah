import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AppError } from "../http.js";

const bulatkan = (n) => Math.round(n * 1000) / 1000;

const URL_BASELINE = new URL("../../database/ds_seed/ds_burn_rate_baseline.json", import.meta.url);
const PATH_BASELINE_DEFAULT = fileURLToPath(URL_BASELINE);
let cacheBaseline = null;
let pathBaselineCache = null;

export const MODEL_VERSI_DS_DEFAULT = "ds-burnrate-v1";

export function muatKamusBaselineDS(pathBaseline = process.env.DS_BASELINE_PATH || PATH_BASELINE_DEFAULT) {
  const resolvedPath = path.resolve(pathBaseline);
  if (!cacheBaseline || pathBaselineCache !== resolvedPath) {
    if (!fs.existsSync(resolvedPath)) {
      throw new AppError(
        503,
        "BASELINE_DS_TIDAK_TERSEDIA",
        "File baseline Data Science tidak ditemukan. Atur DS_BASELINE_PATH ke lokasi file baseline yang disediakan tim Data Science.",
      );
    }

    let mentah;
    try {
      mentah = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new AppError(503, "BASELINE_DS_TIDAK_VALID", "File baseline Data Science bukan JSON yang valid.");
      }
      throw error;
    }
    const map = new Map();
    for (const item of mentah.profil_bahan ?? []) {
      map.set(String(item.nama).trim().toUpperCase(), item);
    }
    cacheBaseline = { modelVersi: mentah.model_versi ?? MODEL_VERSI_DS_DEFAULT, map };
    pathBaselineCache = resolvedPath;
  }
  return cacheBaseline;
}

/**
 * Pola operasional Ale's Place Cipoho (EDA NutaCloud 395 hari):
 * Jumat (5), Sabtu (6), dan Minggu (0) adalah periode puncak akhir pekan.
 */
export function apakahAkhirPekan(tanggalStr) {
  const [thn, bln, tgl] = String(tanggalStr).slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(thn, bln - 1, tgl));
  const hari = dt.getUTCDay();
  return hari === 0 || hari === 5 || hari === 6;
}

export function tambahHari(tanggalStr, offsetHari) {
  const [thn, bln, tgl] = String(tanggalStr).slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(thn, bln - 1, tgl + offsetHari));
  return dt.toISOString().slice(0, 10);
}

/**
 * Menghitung estimasi pemakaian harian satu bahan baku:
 * - Memakai rata-rata musiman hari kerja (Senin-Kamis) vs akhir pekan (Jumat-Minggu)
 *   yang dipadukan dengan tren 30 hari terakhir (bobot 70% pola hari + 30% tren 30d).
 * - Bila tersedia data aktual penjualan terbaru dari tabel `stok_movement` (mis. 14 hari terakhir),
 *   dipadukan secara adaptif (50% aktual terbaru + 50% baseline historis DS).
 */
export function hitungPrediksiHarianBahan({
  tanggal,
  profilHistoris = null,
  rataAktualTerbaru = null,
  bufferWastePct = 0,
}) {
  const weekend = apakahAkhirPekan(tanggal);
  let estimasiHistoris = 0;

  if (profilHistoris) {
    const lajuPolaHari = weekend
      ? Number(profilHistoris.burn_rate_weekend ?? 0)
      : Number(profilHistoris.burn_rate_weekday ?? 0);
    const laju30d = Number(profilHistoris.burn_rate_30d ?? 0);
    const lajuMean = Number(profilHistoris.burn_rate_mean ?? 0);

    if (lajuPolaHari > 0 && laju30d > 0) {
      estimasiHistoris = 0.7 * lajuPolaHari + 0.3 * laju30d;
    } else {
      estimasiHistoris = lajuPolaHari || laju30d || lajuMean || 0;
    }
  }

  const aktual = Number(rataAktualTerbaru);
  let dasar = estimasiHistoris;
  if (Number.isFinite(aktual) && aktual > 0) {
    dasar = estimasiHistoris > 0 ? 0.5 * aktual + 0.5 * estimasiHistoris : aktual;
  }

  const faktorBuffer = 1 + Math.max(0, Number(bufferWastePct) || 0);
  return bulatkan(Math.max(0, dasar * faktorBuffer));
}

/**
 * Menyusun daftar baris prediksi siap simpan ke tabel `prediksi_pemakaian`
 * untuk rentang `hari` ke depan mulai `tanggalMulai`.
 */
export function susunJadwalPrediksiDS({
  daftarBahan,
  tanggalMulai,
  hari = 7,
  kamusBaseline = null,
  rataAktualPerBahan = new Map(),
  bufferWastePct = 0,
  sertakanNol = false,
}) {
  const kamus = kamusBaseline ?? muatKamusBaselineDS().map;
  const hasil = [];

  for (let d = 0; d < hari; d += 1) {
    const tanggal = tambahHari(tanggalMulai, d);
    for (const b of daftarBahan) {
      if (b.aktif === false) continue;
      const kunciNama = String(b.nama ?? "").trim().toUpperCase();
      const profilHistoris = kamus.get(kunciNama) ?? null;
      const rataAktualTerbaru = rataAktualPerBahan.get(b.id) ?? null;

      const jumlah_prediksi = hitungPrediksiHarianBahan({
        tanggal,
        profilHistoris,
        rataAktualTerbaru,
        bufferWastePct,
      });

      if (jumlah_prediksi > 0 || sertakanNol) {
        hasil.push({
          tanggal,
          bahan_id: b.id,
          nama: b.nama,
          jumlah_prediksi,
        });
      }
    }
  }

  return hasil;
}
