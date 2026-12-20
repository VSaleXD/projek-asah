import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";

// DATABASE_URL_TEST wajib menunjuk PostgreSQL khusus pengujian (schema public direset).
const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)("Kasir dengan database PostgreSQL", () => {
  let app, pool, beras, ramen, gyoza, teh;
  const path = "/api/v1/kasir/transaksi";
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.KODE_AKSES = "";
    ({ pool } = await import("../db.js"));
    const { buatApp } = await import("../app.js");
    app = buatApp();
    await pool.query("drop schema public cascade; create schema public;");
    for (const migration of ["0001_init.sql", "0002_kasir.sql"]) {
      await pool.query(readFileSync(new URL(`../../migrations/${migration}`, import.meta.url), "utf8"));
    }
  });
  afterAll(async () => pool?.end());
  beforeEach(async () => {
    await pool.query("truncate table menu, bahan, penjualan cascade");
    beras = (await pool.query("insert into bahan (nama,satuan,stok_minimum,stok_target) values ('Beras','kg',2,10) returning id")).rows[0].id;
    await pool.query("insert into stok_movement (bahan_id,tipe,jumlah,tanggal) values ($1,'koreksi',10,current_date)", [beras]);
    const { rows } = await pool.query("insert into menu (nama,harga) values ('Ramen',30000),('Gyoza',25000),('Teh',null) returning id");
    [ramen, gyoza, teh] = rows.map((r) => r.id);
    await pool.query("insert into resep (menu_id,bahan_id,jumlah) values ($1,$2,0.2)", [ramen, beras]);
  });
  const post = (payload) => request(app).post(path).send(payload);
  const payload = () => ({
    request_id: randomUUID(),
    metode_bayar: "tunai",
    jumlah_bayar: 100000,
    items: [{ menu_id: ramen, harga_satuan: 30000, qty: 2 }],
  });
  const stok = async () => (await pool.query("select sum(jumlah) as stok from stok_movement where bahan_id = $1", [beras])).rows[0].stok;
  const jumlahTransaksi = async () => (await pool.query("select count(*)::int as n from penjualan")).rows[0].n;

  it("menyimpan pembayaran, snapshot struk, dan mengurangi stok sesuai BoM", async () => {
    const r = await post(payload());
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({
      total_harga: 60000, jumlah_bayar: 100000, kembalian: 40000, metode_bayar: "tunai",
      items: [{ nama_menu: "Ramen", qty: 2, harga_satuan: 30000, subtotal: 60000, resep_tercatat: true }],
      menu_tanpa_resep: [],
    });
    expect(await stok()).toBe(9.6);
    const ringkasan = await request(app).get("/api/v1/penjualan/ringkasan");
    expect(ringkasan.body.data).toEqual({ transaksi: 1, porsi: 2 });
    const history = await request(app).get(path);
    expect(history.body.data).toMatchObject([{ id: r.body.data.id, total_porsi: 2, total_harga: 60000 }]);
  });

  it("retry paralel tidak menggandakan stok atau omzet", async () => {
    const data = payload();
    const hasil = await Promise.all([post(data), post(data), post(data)]);
    expect(hasil.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    expect(new Set(hasil.map((r) => r.body.data.id)).size).toBe(1);
    expect(await jumlahTransaksi()).toBe(1);
    expect(await stok()).toBe(9.6);
    const perubahan = await post({ ...data, jumlah_bayar: 120000 });
    expect(perubahan.status).toBe(409);
    expect(perubahan.body.error.kode).toBe("REQUEST_BERBEDA");
  });

  it("menolak checkout saat stok resep tidak cukup tanpa menyimpan penjualan", async () => {
    await pool.query(
      "insert into stok_movement (bahan_id,tipe,jumlah,tanggal) values ($1,'koreksi',-9.8,current_date)",
      [beras],
    );
    const response = await post(payload());
    expect(response.status).toBe(409);
    expect(response.body.error.kode).toBe("STOK_TIDAK_CUKUP");
    expect(response.body.error.detail).toMatchObject([
      { nama: "Beras", stok_tersedia: 0.2, jumlah_dibutuhkan: 0.4 },
    ]);
    expect(await jumlahTransaksi()).toBe(0);
    expect(await stok()).toBe(0.2);
  });

  it("mencegah dua checkout berbeda menghabiskan stok bahan yang sama secara bersamaan", async () => {
    await pool.query(
      "insert into stok_movement (bahan_id,tipe,jumlah,tanggal) values ($1,'koreksi',-9.8,current_date)",
      [beras],
    );
    const buatPesanan = () => ({
      ...payload(),
      request_id: randomUUID(),
      items: [{ menu_id: ramen, harga_satuan: 30000, qty: 1 }],
    });
    const hasil = await Promise.all([post(buatPesanan()), post(buatPesanan())]);
    expect(hasil.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(hasil.find((response) => response.status === 409).body.error.kode).toBe("STOK_TIDAK_CUKUP");
    expect(await jumlahTransaksi()).toBe(1);
    expect(await stok()).toBe(0);
  });

  it("menolak pembayaran kurang, harga palsu, menu tanpa harga, dan item duplikat", async () => {
    const data = payload();
    expect((await post({ ...data, jumlah_bayar: 50000 })).status).toBe(422);
    const harga = await post({ ...data, items: [{ menu_id: ramen, harga_satuan: 1, qty: 2 }] });
    expect(harga.status).toBe(409);
    expect(harga.body.error.kode).toBe("HARGA_BERUBAH");
    expect((await post({ ...data, items: [{ menu_id: teh, harga_satuan: 0, qty: 1 }] })).status).toBe(422);
    expect((await post({ ...data, items: [...data.items, ...data.items] })).status).toBe(400);
    expect((await post({ ...data, items: [{ menu_id: randomUUID(), harga_satuan: 20000, qty: 1 }] })).status).toBe(422);
    expect(await jumlahTransaksi()).toBe(0);
    expect(await stok()).toBe(10);
  });

  it("meminta konfirmasi eksplisit untuk menu tanpa resep dan hanya mengurangi resep yang tersedia", async () => {
    const data = payload();
    data.items.push({ menu_id: gyoza, harga_satuan: 25000, qty: 1 });
    const ditolak = await post(data);
    expect(ditolak.body.error.kode).toBe("RESEP_BELUM_LENGKAP");
    expect(await jumlahTransaksi()).toBe(0);
    const diterima = await post({ ...data, konfirmasi_tanpa_resep: true });
    expect(diterima.status).toBe(201);
    expect(diterima.body.data.menu_tanpa_resep).toEqual(["Gyoza"]);
    expect(await stok()).toBe(9.6);
  });

  it("mencatat QRIS/debit manual senilai total dan tidak menerima nominal dari client", async () => {
    for (const metode_bayar of ["qris", "debit"]) {
      const data = { ...payload(), metode_bayar };
      expect((await post(data)).status).toBe(400);
      delete data.jumlah_bayar;
      const r = await post(data);
      expect(r.status).toBe(201);
      expect(r.body.data).toMatchObject({ metode_bayar, total_harga: 60000, jumlah_bayar: 60000, kembalian: 0 });
    }
  });

  it("snapshot struk dan retry tetap benar setelah harga/nama/resep menu berubah", async () => {
    const data = payload();
    const pertama = await post(data);
    expect(pertama.status).toBe(201);
    const ubahHarga = await request(app).patch(`/api/v1/menu/${ramen}`).send({ harga: 40000 });
    expect(ubahHarga.status).toBe(200);
    await pool.query("update menu set nama = 'Ramen baru' where id=$1", [ramen]);
    await pool.query("delete from resep where menu_id=$1", [ramen]);
    const detail = await request(app).get(`${path}/${pertama.body.data.id}`);
    expect(detail.body.data).toEqual(pertama.body.data);
    const retry = await post(data);
    expect(retry.status).toBe(200);
    expect(retry.body.data).toEqual(pertama.body.data);
    expect(await stok()).toBe(9.6);
  });

  it("rekap manual tetap berfungsi dan tidak muncul dalam riwayat kasir", async () => {
    const tgl = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
    const manual = await request(app).post("/api/v1/penjualan").send({
      tanggal: tgl, items: [{ menu_id: ramen, qty: 1 }],
    });
    expect(manual.status).toBe(201);
    expect(await stok()).toBe(9.8);
    const daftar = await request(app).get(path + "?tanggal=" + tgl);
    expect(daftar.body.data).toEqual([]);
    expect((await request(app).get(path + "/" + manual.body.data.penjualan_id)).status).toBe(404);
    expect((await request(app).get(path + "?tanggal=2026-02-30")).status).toBe(400);
  });

  it("melakukan rollback transaksi kasir jika penulisan stok gagal", async () => {
    await pool.query("alter table stok_movement add constraint test_tolak_penjualan check (tipe <> 'penjualan')");
    try {
      const response = await post(payload());
      expect(response.status).toBe(422);
      expect(await jumlahTransaksi()).toBe(0);
      expect(await stok()).toBe(10);
      expect((await pool.query("select count(*)::int as n from penjualan_item")).rows[0].n).toBe(0);
    } finally {
      await pool.query("alter table stok_movement drop constraint test_tolak_penjualan");
    }
  });
});
