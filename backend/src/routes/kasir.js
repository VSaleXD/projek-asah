import { createHash } from "node:crypto";
import { Router } from "express";
import Joi from "joi";
import { query, tx } from "../db.js";
import { AppError, asyncHandler, validate } from "../http.js";
import { daftarStokTidakCukup, pemakaianDariPenjualan } from "../domain/stok.js";

const r = Router();
const MAX_HARGA = 999999999999;
const MAX_TOTAL = 999999999999999;
const id = Joi.string().uuid().lowercase();
const metode = Joi.string().valid("tunai", "qris", "debit");
const checkout = Joi.object({
  request_id: id.required(),
  metode_bayar: metode.required(),
  jumlah_bayar: Joi.number().integer().min(0).max(MAX_TOTAL).when("metode_bayar", {
    is: "tunai", then: Joi.required(), otherwise: Joi.forbidden(),
  }),
  konfirmasi_tanpa_resep: Joi.boolean().default(false),
  items: Joi.array().items(Joi.object({
    menu_id: id.required(),
    qty: Joi.number().integer().min(1).max(999).required(),
    harga_satuan: Joi.number().integer().min(0).max(MAX_HARGA).required(),
  })).min(1).max(100).unique("menu_id").required(),
});
const filter = Joi.object({
  tanggal: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom((value, helpers) => {
    const d = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value
      ? value : helpers.error("date.base");
  }),
});

const kolomStruk = "id, tanggal, dibuat_pada, metode_bayar, total_harga, jumlah_bayar";

async function ambilStruk(db, penjualanId) {
  const { rows: [p] } = await db.query(
    `select ${kolomStruk} from penjualan where sumber = 'kasir' and id = $1`,
    [penjualanId],
  );
  if (!p) throw new AppError(404, "TIDAK_DITEMUKAN", "Transaksi kasir tidak ditemukan.");
  const { rows: items } = await db.query(
    `select menu_id, nama_menu, harga_satuan, qty, resep_tercatat,
            harga_satuan * qty as subtotal
       from penjualan_item where penjualan_id = $1 order by nama_menu, menu_id`,
    [p.id],
  );
  return {
    ...p,
    kembalian: p.jumlah_bayar - p.total_harga,
    items,
    menu_tanpa_resep: items.filter((i) => !i.resep_tercatat).map((i) => i.nama_menu),
  };
}

r.get("/transaksi", validate(filter, "query"), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `select p.id, p.tanggal, p.dibuat_pada, p.metode_bayar, p.total_harga,
            sum(i.qty)::int as total_porsi
       from penjualan p join penjualan_item i on i.penjualan_id = p.id
      where p.sumber = 'kasir'
        and p.tanggal = coalesce($1::date, (now() at time zone 'Asia/Jakarta')::date)
      group by p.id order by p.dibuat_pada desc, p.id desc limit 50`,
    [req.query.tanggal ?? null],
  );
  res.json({ data: rows });
}));

r.get("/transaksi/:id", validate(Joi.object({ id: id.required() }), "params"), asyncHandler(async (req, res) => {
  res.json({ data: await ambilStruk({ query }, req.params.id) });
}));

r.post("/transaksi", validate(checkout), asyncHandler(async (req, res) => {
  const { request_id, metode_bayar, jumlah_bayar, konfirmasi_tanpa_resep } = req.body;
  const items = [...req.body.items].sort((a, b) => a.menu_id.localeCompare(b.menu_id));
  const hash = createHash("sha256").update(JSON.stringify({
    metode_bayar, jumlah_bayar: jumlah_bayar ?? null, konfirmasi_tanpa_resep,
    items: items.map(({ menu_id, qty, harga_satuan }) => [menu_id, qty, harga_satuan]),
  })).digest("hex");

  const hasil = await tx(async (c) => {
    // Serialisasi retry untuk ID yang sama. Transaksi paralel tidak bisa menggandakan stok.
    await c.query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))", [request_id]);
    const { rows: [lama] } = await c.query(
      "select id, kasir_request_hash from penjualan where kasir_request_id = $1", [request_id],
    );
    if (lama) {
      if (lama.kasir_request_hash !== hash) {
        throw new AppError(409, "REQUEST_BERBEDA", "ID transaksi sudah digunakan untuk pesanan berbeda.");
      }
      return { struk: await ambilStruk(c, lama.id), dibuat: false };
    }

    // Harga dan status diambil dari database, bukan dipercaya dari frontend.
    const menuIds = items.map((i) => i.menu_id);
    const { rows: menus } = await c.query(
      "select id, nama, harga, aktif from menu where id = any($1::uuid[]) order by id for share",
      [menuIds],
    );
    const perMenu = new Map(menus.map((m) => [m.id, m]));
    let total = 0;
    for (const item of items) {
      const m = perMenu.get(item.menu_id);
      if (!m?.aktif || m.harga === null || m.harga < 0) {
        throw new AppError(422, "MENU_TIDAK_TERSEDIA", "Ada menu tidak aktif, tidak ditemukan, atau belum memiliki harga.");
      }
      if (m.harga !== item.harga_satuan) {
        throw new AppError(409, "HARGA_BERUBAH", `Harga ${m.nama} berubah. Muat ulang menu sebelum membayar.`);
      }
      total += m.harga * item.qty;
      if (!Number.isSafeInteger(total) || total > MAX_TOTAL) {
        throw new AppError(422, "TOTAL_TERLALU_BESAR", "Total transaksi melebihi batas.");
      }
    }
    const bayar = metode_bayar === "tunai" ? jumlah_bayar : total;
    if (bayar < total) throw new AppError(422, "PEMBAYARAN_KURANG", "Uang diterima kurang dari total transaksi.");

    const { rows: resep } = await c.query(
      "select menu_id, bahan_id, jumlah from resep where menu_id = any($1::uuid[])", [menuIds],
    );
    const { pemakaian, menuTanpaResep } = pemakaianDariPenjualan(items, resep);
    if (menuTanpaResep.length && !konfirmasi_tanpa_resep) {
      throw new AppError(422, "RESEP_BELUM_LENGKAP", "Ada menu belum memiliki resep. Konfirmasi sebelum melanjutkan.", menuTanpaResep);
    }
    if (pemakaian.length) {
      const bahanIds = pemakaian.map((item) => item.bahan_id).sort();
      const { rows: bahanTerkunci } = await c.query(
        "select id from bahan where id = any($1::uuid[]) order by id for update",
        [bahanIds],
      );
      if (bahanTerkunci.length !== bahanIds.length) {
        throw new AppError(422, "ATURAN_DATA", "Resep merujuk bahan yang tidak tersedia.");
      }
      const { rows: stokBahan } = await c.query(
        `select b.id, b.nama, b.satuan, coalesce(sum(s.jumlah), 0)::float8 as stok
           from bahan b
           left join stok_movement s on s.bahan_id = b.id
          where b.id = any($1::uuid[])
          group by b.id
          order by b.id`,
        [bahanIds],
      );
      const kekurangan = daftarStokTidakCukup(pemakaian, stokBahan);
      if (kekurangan.length) {
        const rincian = kekurangan
          .map((item) => `${item.nama}: tersedia ${item.stok_tersedia} ${item.satuan}, dibutuhkan ${item.jumlah_dibutuhkan} ${item.satuan}`)
          .join("; ");
        throw new AppError(
          409,
          "STOK_TIDAK_CUKUP",
          `Stok bahan tidak cukup untuk menyelesaikan pesanan. ${rincian}.`,
          kekurangan,
        );
      }
    }
    const { rows: [p] } = await c.query(
      `insert into penjualan (tanggal, sumber, kasir_request_id, kasir_request_hash, metode_bayar, total_harga, jumlah_bayar)
       values ((now() at time zone 'Asia/Jakarta')::date, 'kasir', $1, $2, $3, $4, $5)
       returning id, tanggal`,
      [request_id, hash, metode_bayar, total, bayar],
    );

    for (const item of items) {
      await c.query(
        `insert into penjualan_item (penjualan_id, menu_id, qty, nama_menu, harga_satuan, resep_tercatat)
         values ($1, $2, $3, $4, $5, $6)`,
        [p.id, item.menu_id, item.qty, perMenu.get(item.menu_id).nama, item.harga_satuan, !menuTanpaResep.includes(item.menu_id)],
      );
    }
    for (const u of pemakaian) {
      await c.query(
        "insert into stok_movement (bahan_id, tipe, jumlah, tanggal, referensi_id) values ($1,'penjualan',$2,$3,$4)",
        [u.bahan_id, -u.jumlah, p.tanggal, p.id],
      );
    }
    return { struk: await ambilStruk(c, p.id), dibuat: true };
  });
  res.status(hasil.dibuat ? 201 : 200).json({ data: hasil.struk });
}));

export default r;
