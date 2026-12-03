import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../http.js";

const mockRows = {
  bahan: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      nama: "BERAS",
      satuan: "gram",
      kategori: "SAYUR",
      stok_minimum: 3573.15,
      stok_target: 6102.011,
      ukuran_kemasan: 25000,
      aktif: true,
    },
  ],
  prediksi: [],
};

vi.mock("../db.js", () => {
  const jalankanQuery = async (sql, params = []) => {
    const teks = sql.toLowerCase();
    if (teks.includes("from bahan b") && teks.includes("left join prediksi_pemakaian")) {
      const tgl = params[0];
      return {
        rows: mockRows.bahan.map((b) => {
          const pred = mockRows.prediksi.find((p) => p.bahan_id === b.id && p.tanggal === tgl);
          return { ...b, stok: 4000, prediksi: pred ? pred.jumlah_prediksi : 0 };
        }),
      };
    }
    if (teks.includes("select id, nama") && teks.includes("from bahan")) {
      return { rows: mockRows.bahan };
    }
    if (teks.includes("from stok_movement") && teks.includes("tipe = 'penjualan'")) {
      return { rows: [] };
    }
    if (teks.includes("insert into prediksi_pemakaian")) {
      const [tanggal, bahan_id, jumlah_prediksi, model_versi, timpa] = params;
      const idx = mockRows.prediksi.findIndex((p) => p.tanggal === tanggal && p.bahan_id === bahan_id);
      if (idx >= 0) {
        const eksisting = mockRows.prediksi[idx];
        // Jika dari generate (5 parameter) dan timpa=false serta bukan model ds-*, lewati
        if (
          params.length === 5 &&
          !timpa &&
          eksisting.model_versi &&
          !eksisting.model_versi.startsWith("ds-")
        ) {
          return { rowCount: 0, rows: [] };
        }
        mockRows.prediksi[idx] = { tanggal, bahan_id, jumlah_prediksi, model_versi };
      } else {
        mockRows.prediksi.push({ tanggal, bahan_id, jumlah_prediksi, model_versi });
      }
      return { rowCount: 1, rows: [] };
    }
    if (teks.includes("select distinct model_versi")) {
      const tgl = params[0];
      const setModel = [...new Set(mockRows.prediksi.filter((p) => p.tanggal === tgl).map((p) => p.model_versi))];
      return { rows: setModel.map((m) => ({ model_versi: m })) };
    }
    if (teks.includes("from prediksi_pemakaian p") && teks.includes("join bahan b")) {
      const [tanggal] = params;
      const cocok = mockRows.prediksi
        .filter((p) => !tanggal || p.tanggal === tanggal)
        .map((p) => {
          const b = mockRows.bahan.find((x) => x.id === p.bahan_id);
          return { ...p, nama: b?.nama, satuan: b?.satuan, kategori: b?.kategori };
        });
      return { rows: cocok };
    }
    return { rows: [{ d: "2026-12-05" }], rowCount: 1 };
  };

  return {
    query: jalankanQuery,
    tx: async (fn) => fn({ query: jalankanQuery }),
  };
});

const { default: rutePrediksi } = await import("./prediksi.js");

function buatTestApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/prediksi", rutePrediksi);
  app.use(errorHandler);
  return app;
}

describe("Endpoint API /api/v1/prediksi", () => {
  beforeEach(() => {
    mockRows.prediksi = [];
  });

  it("menerima pengiriman prediksi menggunakan nama_bahan (tanpa perlu UUID)", async () => {
    const app = buatTestApp();
    const res = await request(app)
      .post("/api/v1/prediksi")
      .send({
        model_versi: "gbr-v1.0",
        data: [{ tanggal: "2026-12-05", nama_bahan: "beras", jumlah_prediksi: 1450.5 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ diterima: 1, model_versi: "gbr-v1.0" });

    const getRes = await request(app).get("/api/v1/prediksi?tanggal=2026-12-05");
    expect(getRes.status).toBe(200);
    expect(getRes.body.data[0]).toMatchObject({
      nama: "BERAS",
      jumlah_prediksi: 1450.5,
      model_versi: "gbr-v1.0",
    });
  });

  it("menolak nama_bahan yang tidak terdaftar dengan status 422", async () => {
    const app = buatTestApp();
    const res = await request(app)
      .post("/api/v1/prediksi")
      .send({
        model_versi: "ds-burnrate-v1",
        data: [{ tanggal: "2026-12-05", nama_bahan: "BAHAN FIKTIF", jumlah_prediksi: 100 }],
      });

    expect(res.status).toBe(422);
    expect(res.body.error.kode).toBe("RELASI_TIDAK_VALID");
  });

  it("menjalankan POST /prediksi/generate dari baseline DS dan menjaga prediksi model AI bila timpa_model_lain=false", async () => {
    const app = buatTestApp();
    // 1. Generate prediksi DS untuk 2 hari
    const gen1 = await request(app)
      .post("/api/v1/prediksi/generate")
      .send({ tanggal_mulai: "2026-12-05", hari: 2 });

    expect(gen1.status).toBe(201);
    expect(gen1.body.data.model_versi).toBe("ds-burnrate-v1");
    expect(gen1.body.data.baris_disimpan).toBe(2);

    // 2. Tim AI mengunggah prediksi ML (gbr-v1.0) pada tanggal 2026-12-05
    await request(app)
      .post("/api/v1/prediksi")
      .send({
        model_versi: "gbr-v1.0",
        data: [{ tanggal: "2026-12-05", nama_bahan: "BERAS", jumlah_prediksi: 2200 }],
      });

    // 3. Generate ulang DS dengan timpa_model_lain=false -> tanggal 2026-12-05 tetap memakai gbr-v1.0!
    const gen2 = await request(app)
      .post("/api/v1/prediksi/generate")
      .send({ tanggal_mulai: "2026-12-05", hari: 2, timpa_model_lain: false });

    expect(gen2.status).toBe(201);
    expect(gen2.body.data.baris_disimpan).toBe(1); // Hanya 2026-12-06 yang diupdate DS

    // 4. Cek endpoint GET /prediksi/ringkasan
    const ringkasan = await request(app).get("/api/v1/prediksi/ringkasan?tanggal=2026-12-05");
    expect(ringkasan.status).toBe(200);
    expect(ringkasan.body.data.memakai_prediksi).toBe(true);
    expect(ringkasan.body.data.model_aktif).toEqual(["gbr-v1.0"]);
    // Stok 4000 - prediksi 2200 = sisa 1800 (< minimum 3573.15 -> memicu rekomendasi belanja!)
    expect(ringkasan.body.data.total_rekomendasi_belanja).toBe(1);
    expect(ringkasan.body.data.rekomendasi_belanja[0].alasan).toBe("prediksi_pemakaian");
  });
});
