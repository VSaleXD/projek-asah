import { AppError } from "../http.js";

export const ML_MODEL_VERSION = "2.1.0";
export const ML_PREDICTION_VERSION = `ae-daily17-${ML_MODEL_VERSION}`;

export const ML_INGREDIENTS = [
  { id_bahan: 7, nama: "BAWANG BOMBAY" },
  { id_bahan: 8, nama: "BAWANG DAUN" },
  { id_bahan: 9, nama: "BAWANG PUTIH" },
  { id_bahan: 27, nama: "CENGEK DOMBA" },
  { id_bahan: 43, nama: "DAUN JERUK" },
  { id_bahan: 44, nama: "DAUN MINT" },
  { id_bahan: 64, nama: "JAGUNG MANIS" },
  { id_bahan: 66, nama: "JAHE" },
  { id_bahan: 78, nama: "KOL" },
  { id_bahan: 84, nama: "LETTUCE" },
  { id_bahan: 91, nama: "MENTIMUN" },
  { id_bahan: 101, nama: "PAKCOY HIDROPONIK" },
  { id_bahan: 103, nama: "PAPRIKA" },
  { id_bahan: 143, nama: "SELADA" },
  { id_bahan: 144, nama: "SELEDRI" },
  { id_bahan: 169, nama: "TOMAT" },
  { id_bahan: 176, nama: "WORTEL" },
];

export async function requestForecast(payload, mapping, fetchImpl = fetch) {
  const uuidById = new Map(mapping.map((item) => [item.id_bahan, item.bahan_id]));
  if (
    mapping.length !== ML_INGREDIENTS.length ||
    uuidById.size !== ML_INGREDIENTS.length ||
    new Set(uuidById.values()).size !== ML_INGREDIENTS.length ||
    payload.history.length !== ML_INGREDIENTS.length * 28
  ) {
    throw new AppError(422, "HISTORI_TIDAK_LENGKAP", "Pemetaan bahan atau histori prediksi belum lengkap.");
  }

  const { ML_API_URL, ML_MODAL_KEY, ML_MODAL_SECRET } = process.env;
  if (!ML_API_URL || !ML_MODAL_KEY || !ML_MODAL_SECRET) {
    throw new AppError(503, "ML_TIDAK_TERKONFIGURASI", "Konfigurasi layanan prediksi ML belum tersedia di backend.");
  }

  let endpoint;
  try {
    endpoint = new URL(ML_API_URL);
  } catch {
    throw new AppError(503, "ML_TIDAK_TERKONFIGURASI", "URL layanan prediksi ML tidak valid.");
  }
  if (!["http:", "https:"].includes(endpoint.protocol)) {
    throw new AppError(503, "ML_TIDAK_TERKONFIGURASI", "URL layanan prediksi ML tidak valid.");
  }
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, "")}/predict`;

  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Modal-Key": ML_MODAL_KEY,
        "Modal-Secret": ML_MODAL_SECRET,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw new AppError(503, "ML_TIMEOUT", "Layanan prediksi ML tidak merespons tepat waktu.");
    }
    if (error instanceof TypeError) {
      throw new AppError(503, "ML_TIDAK_TERSEDIA", "Layanan prediksi ML tidak dapat dihubungi.");
    }
    throw error;
  }

  if (!response.ok) {
    throw new AppError(502, "ML_GAGAL", `Layanan prediksi ML merespons HTTP ${response.status}.`);
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new AppError(502, "ML_RESPONS_TIDAK_VALID", "Layanan prediksi ML mengirim respons yang tidak valid.");
    }
    throw error;
  }

  const rows = result?.predictions;
  if (
    result?.model_version !== ML_MODEL_VERSION ||
    !Array.isArray(rows) ||
    rows.length !== ML_INGREDIENTS.length ||
    new Set(rows.map((item) => item?.id_bahan)).size !== ML_INGREDIENTS.length ||
    rows.some((item) =>
      !uuidById.has(item?.id_bahan) ||
      item.tanggal !== payload.prediction_date ||
      item.satuan_dasar !== "gram" ||
      !Number.isFinite(item.predicted_usage) ||
      item.predicted_usage < 0
    )
  ) {
    throw new AppError(502, "ML_RESPONS_TIDAK_VALID", "Respons prediksi ML tidak sesuai kontrak.");
  }

  return {
    model_versi: ML_PREDICTION_VERSION,
    data: rows.map((item) => ({
      tanggal: item.tanggal,
      bahan_id: uuidById.get(item.id_bahan),
      jumlah_prediksi: item.predicted_usage,
    })),
  };
}
