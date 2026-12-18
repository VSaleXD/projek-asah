import { describe, expect, it } from "vitest";
import { hitungAnalitikPersediaan } from "./analitik.js";

describe("analitik persediaan DS (integrasi dasbor Streamlit -> web)", () => {
  const profilMap = new Map([
    [
      "TOMAT",
      {
        nama: "TOMAT",
        kategori: "SAYUR",
        burn_rate_mean: 120,
        burn_rate_weekday: 90,
        burn_rate_weekend: 165,
        burn_rate_std: 40,
        lead_time_hari: 1,
        harga_kemasan: 15000,
        ukuran_kemasan: 1000,
      },
    ],
    [
      "DAGING SAPI",
      {
        nama: "DAGING SAPI",
        kategori: "MITRA DAGING",
        burn_rate_mean: 700,
        burn_rate_weekday: 500,
        burn_rate_weekend: 980,
        burn_rate_std: 200,
        lead_time_hari: 1,
        harga_kemasan: 105000,
        ukuran_kemasan: 1000,
      },
    ],
  ]);

  it("menandai stok negatif sebagai MINUS dan mengurutkannya paling atas", () => {
    const res = hitungAnalitikPersediaan(
      [
        { id: "1", nama: "DAGING SAPI", satuan: "gram", kategori: "MITRA DAGING", stok: 5000, stok_minimum: 1500, stok_target: 3000, ukuran_kemasan: 1000, aktif: true },
        { id: "2", nama: "TOMAT", satuan: "gram", kategori: "SAYUR", stok: -8081.18, stok_minimum: 291, stok_target: 525, ukuran_kemasan: 1000, aktif: true },
      ],
      profilMap,
      { basis: "mean", z_score: 1.65, buffer_pct: 0.05 },
    );

    expect(res.ringkasan.minus).toBe(1);
    expect(res.ringkasan.aman).toBe(1);
    expect(res.items[0].nama).toBe("TOMAT");
    expect(res.items[0].status_analitik).toBe("MINUS");
    expect(res.items[0].saran_kemasan_beli).toBeGreaterThan(0);
    expect(res.items[1].status_analitik).toBe("AMAN");
    expect(res.items[1].days_of_inventory).toBeGreaterThan(5);
  });

  it("menaikkan burn rate saat basis weekend dipilih", () => {
    const wk = hitungAnalitikPersediaan(
      [{ id: "1", nama: "DAGING SAPI", satuan: "gram", stok: 2000, ukuran_kemasan: 1000, aktif: true }],
      profilMap,
      { basis: "weekday", z_score: 1.65, buffer_pct: 0.05 },
    );
    const we = hitungAnalitikPersediaan(
      [{ id: "1", nama: "DAGING SAPI", satuan: "gram", stok: 2000, ukuran_kemasan: 1000, aktif: true }],
      profilMap,
      { basis: "weekend", z_score: 1.65, buffer_pct: 0.05 },
    );
    expect(we.items[0].daily_burn_rate).toBeGreaterThan(wk.items[0].daily_burn_rate);
    expect(we.top_burn_rate[0].kenaikan_weekend_pct).toBeGreaterThan(50);
  });
});
