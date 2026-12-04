import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ML_INGREDIENTS,
  ML_MODEL_VERSION,
  ML_PREDICTION_VERSION,
  requestForecast,
} from "./forecast.js";

const mapping = ML_INGREDIENTS.map((item, index) => ({
  id_bahan: item.id_bahan,
  bahan_id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
}));

const payload = {
  prediction_date: "2026-12-10",
  is_store_closed: 0,
  is_ramadan_period: 0,
  history: Array.from({ length: 476 }, (_, index) => ({
    tanggal: "2026-11-12",
    id_bahan: ML_INGREDIENTS[index % ML_INGREDIENTS.length].id_bahan,
    total_pemakaian: 0,
    satuan_dasar: "gram",
  })),
};

const responsValid = () => ({
  model_version: ML_MODEL_VERSION,
  predictions: ML_INGREDIENTS.map((item, index) => ({
    tanggal: payload.prediction_date,
    id_bahan: item.id_bahan,
    nama_bahan: item.nama,
    satuan_dasar: "gram",
    predicted_usage: index,
  })),
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("requestForecast", () => {
  it("mengirim kontrak dan kredensial Modal lalu memetakan UUID hasil", async () => {
    vi.stubEnv("ML_API_URL", "https://ml.example.test/");
    vi.stubEnv("ML_MODAL_KEY", "test-key");
    vi.stubEnv("ML_MODAL_SECRET", "test-secret");
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => responsValid(),
    }));

    const result = await requestForecast(payload, mapping, fetchImpl);
    const [url, options] = fetchImpl.mock.calls[0];

    expect(String(url)).toBe("https://ml.example.test/predict");
    expect(options.headers).toMatchObject({
      "Modal-Key": "test-key",
      "Modal-Secret": "test-secret",
    });
    expect(JSON.parse(options.body)).toEqual(payload);
    expect(result.model_versi).toBe(ML_PREDICTION_VERSION);
    expect(result.data).toHaveLength(17);
    expect(result.data[0]).toMatchObject({
      tanggal: payload.prediction_date,
      bahan_id: mapping[0].bahan_id,
      jumlah_prediksi: 0,
    });
  });

  it("menolak respons model yang tidak memuat seluruh prediksi valid", async () => {
    vi.stubEnv("ML_API_URL", "https://ml.example.test");
    vi.stubEnv("ML_MODAL_KEY", "test-key");
    vi.stubEnv("ML_MODAL_SECRET", "test-secret");
    const body = responsValid();
    body.predictions.pop();

    await expect(
      requestForecast(payload, mapping, async () => ({ ok: true, json: async () => body })),
    ).rejects.toMatchObject({ status: 502, kode: "ML_RESPONS_TIDAK_VALID" });
  });

  it("tidak mencoba request bila kredensial belum dikonfigurasi", async () => {
    vi.stubEnv("ML_API_URL", "https://ml.example.test");
    vi.stubEnv("ML_MODAL_KEY", "");
    vi.stubEnv("ML_MODAL_SECRET", "test-secret");
    const fetchImpl = vi.fn();

    await expect(requestForecast(payload, mapping, fetchImpl)).rejects.toMatchObject({
      status: 503,
      kode: "ML_TIDAK_TERKONFIGURASI",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
