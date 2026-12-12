import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { errorHandler } from "../http.js";

vi.mock("../db.js", () => ({
  query: vi.fn(),
  tx: vi.fn(),
}));

const { query } = await import("../db.js");
const { default: rutePenjualan } = await import("./penjualan.js");

function buatTestApp() {
  const app = express();
  app.use("/api/v1/penjualan", rutePenjualan);
  app.use(errorHandler);
  return app;
}

describe("GET /api/v1/penjualan/ringkasan", () => {
  beforeEach(() => {
    vi.mocked(query).mockResolvedValue({ rows: [{ transaksi: 53, porsi: 127 }] });
  });

  it("mengembalikan jumlah agregat tanpa membatasi transaksi ke daftar 50 terakhir", async () => {
    const response = await request(buatTestApp()).get("/api/v1/penjualan/ringkasan");

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ transaksi: 53, porsi: 127 });
    const [sql, params] = vi.mocked(query).mock.calls[0];
    expect(sql).toContain("count(distinct p.id)");
    expect(sql).toContain("sum(i.qty)");
    expect(sql.toLowerCase()).not.toContain("limit");
    expect(sql).toContain("(now() at time zone 'Asia/Jakarta')::date");
    expect(params).toEqual([null]);
  });

  it("menerima filter tanggal yang valid dan menolak tanggal kalender yang tidak valid", async () => {
    const app = buatTestApp();
    const response = await request(app).get("/api/v1/penjualan/ringkasan?tanggal=2026-12-10");

    expect(response.status).toBe(200);
    expect(query).toHaveBeenCalledWith(expect.any(String), ["2026-12-10"]);

    const invalid = await request(app).get("/api/v1/penjualan/ringkasan?tanggal=2026-02-30");
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.kode).toBe("VALIDASI");
  });
});
