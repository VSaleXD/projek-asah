import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import {
  apakahAkhirPekan,
  hitungPrediksiHarianBahan,
  muatKamusBaselineDS,
  susunJadwalPrediksiDS,
  tambahHari,
} from "./prediksi.js";

describe("prediksi pemakaian Data Science", () => {
  it("membedakan hari kerja (Senin-Kamis) dan akhir pekan (Jumat-Minggu)", () => {
    expect(apakahAkhirPekan("2026-12-03")).toBe(false); // Kamis
    expect(apakahAkhirPekan("2026-12-04")).toBe(true);  // Jumat
    expect(apakahAkhirPekan("2026-12-05")).toBe(true);  // Sabtu
    expect(apakahAkhirPekan("2026-12-06")).toBe(true);  // Minggu
    expect(tambahHari("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("menghitung prediksi lebih tinggi pada akhir pekan sesuai profil historis", () => {
    const profil = {
      burn_rate_mean: 100,
      burn_rate_30d: 90,
      burn_rate_weekday: 80,
      burn_rate_weekend: 140,
    };
    const kamis = hitungPrediksiHarianBahan({ tanggal: "2026-12-03", profilHistoris: profil });
    const sabtu = hitungPrediksiHarianBahan({ tanggal: "2026-12-05", profilHistoris: profil });
    // Kamis: 0.7*80 + 0.3*90 = 83; Sabtu: 0.7*140 + 0.3*90 = 125
    expect(kamis).toBe(83);
    expect(sabtu).toBe(125);
    expect(sabtu).toBeGreaterThan(kamis);
  });

  it("memadukan rata-rata aktual terbaru dengan baseline historis dan mendukung buffer waste", () => {
    const profil = { burn_rate_weekday: 100, burn_rate_30d: 100, burn_rate_weekend: 100 };
    const gabung = hitungPrediksiHarianBahan({
      tanggal: "2026-12-03",
      profilHistoris: profil,
      rataAktualTerbaru: 140,
      bufferWastePct: 0.05,
    });
    // (0.5*140 + 0.5*100) * 1.05 = 120 * 1.05 = 126
    expect(gabung).toBe(126);
  });

  it("memuat baseline dari path yang diberikan dan menyusun jadwal multi-hari", () => {
    const { modelVersi, map } = muatKamusBaselineDS(
      fileURLToPath(new URL("./__fixtures__/baseline.test.json", import.meta.url)),
    );
    expect(modelVersi).toBe("ds-burnrate-v1");
    expect(map.size).toBe(1);
    expect(map.get("BERAS").burn_rate_weekend).toBeGreaterThan(map.get("BERAS").burn_rate_weekday);

    const jadwal = susunJadwalPrediksiDS({
      daftarBahan: [
        { id: "u1", nama: "BERAS", aktif: true },
        { id: "u2", nama: "BAKING POWDER", aktif: true }, // burn rate 0
        { id: "u3", nama: "AIR GALON", aktif: false },    // nonaktif
      ],
      tanggalMulai: "2026-12-04",
      hari: 3,
      kamusBaseline: map,
    });
    expect(jadwal).toHaveLength(3); // 3 hari hanya untuk BERAS yang aktif & > 0
    expect(jadwal.map((j) => j.tanggal)).toEqual(["2026-12-04", "2026-12-05", "2026-12-06"]);
  });

  it("memberi galat konfigurasi yang jelas ketika file baseline tidak tersedia", () => {
    let galat;
    try {
      muatKamusBaselineDS(
        fileURLToPath(new URL("./__fixtures__/baseline-tidak-ada.json", import.meta.url)),
      );
    } catch (error) {
      galat = error;
    }

    expect(galat).toMatchObject({
      status: 503,
      kode: "BASELINE_DS_TIDAK_TERSEDIA",
    });
  });
});
