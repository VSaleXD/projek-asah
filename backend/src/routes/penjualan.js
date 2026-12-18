import { Router } from "express";
import Joi from "joi";
import { query, tx } from "../db.js";
import { asyncHandler, validate } from "../http.js";
import { pemakaianDariPenjualan } from "../domain/stok.js";

const r = Router();
const tanggal = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).message("Tanggal harus berformat YYYY-MM-DD");
const tanggalValid = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .custom((value, helpers) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
      ? value
      : helpers.error("date.base");
  })
  .messages({ "date.base": "Tanggal tidak valid." });
const skemaRingkasan = Joi.object({ tanggal: tanggalValid });

const buat = Joi.object({
  tanggal: tanggal.required(),
  buffer_pct: Joi.number().min(0).max(0.5).default(0),
  items: Joi.array()
    .items(Joi.object({ menu_id: Joi.string().uuid().required(), qty: Joi.number().integer().min(1).required() }))
    .min(1)
    .required(),
});

r.get("/", asyncHandler(async (_req, res) => {
  const { rows } = await query(
    `select p.id, p.tanggal, p.sumber, sum(i.qty)::int as total_porsi, count(*)::int as jumlah_menu
       from penjualan p join penjualan_item i on i.penjualan_id = p.id
      group by p.id order by p.tanggal desc, p.dibuat_pada desc limit 50`,
  );
  res.json({ data: rows });
}));

r.get("/ringkasan", validate(skemaRingkasan, "query"), asyncHandler(async (req, res) => {
  const { rows } = await query(
    `select count(distinct p.id)::int as transaksi,
            coalesce(sum(i.qty), 0)::int as porsi
       from penjualan p
       join penjualan_item i on i.penjualan_id = p.id
      where p.tanggal = coalesce($1::date, (now() at time zone 'Asia/Jakarta')::date)`,
    [req.query.tanggal ?? null],
  );
  res.json({ data: rows[0] });
}));

r.post("/", validate(buat), asyncHandler(async (req, res) => {
  const { tanggal: tgl, items, buffer_pct: bufferPct = 0 } = req.body;
  const hasil = await tx(async (c) => {
    const p = (await c.query("insert into penjualan (tanggal) values ($1) returning id", [tgl])).rows[0];
    for (const it of items) {
      await c.query("insert into penjualan_item (penjualan_id, menu_id, qty) values ($1,$2,$3)", [p.id, it.menu_id, it.qty]);
    }
    const resep = (
      await c.query("select menu_id, bahan_id, jumlah from resep where menu_id = any($1::uuid[])", [
        [...new Set(items.map((i) => i.menu_id))],
      ])
    ).rows;
    const { pemakaian, menuTanpaResep } = pemakaianDariPenjualan(items, resep, bufferPct);
    for (const u of pemakaian) {
      await c.query(
        "insert into stok_movement (bahan_id, tipe, jumlah, tanggal, referensi_id) values ($1,'penjualan',$2,$3,$4)",
        [u.bahan_id, -u.jumlah, tgl, p.id],
      );
    }
    let peringatanStokNegatif = [];
    if (pemakaian.length > 0) {
      const { rows: saldoSetelah } = await c.query(
        `select b.id as bahan_id, b.nama, b.satuan, coalesce(sum(s.jumlah), 0)::float8 as stok_setelah
           from bahan b
           left join stok_movement s on s.bahan_id = b.id
          where b.id = any($1::uuid[])
          group by b.id
         having coalesce(sum(s.jumlah), 0) < 0
          order by b.nama`,
        [pemakaian.map((u) => u.bahan_id)],
      );
      peringatanStokNegatif = saldoSetelah.map((row) => ({
        bahan_id: row.bahan_id,
        nama: row.nama,
        satuan: row.satuan,
        stok_setelah: Math.round(Number(row.stok_setelah) * 1000) / 1000,
      }));
    }
    return {
      penjualan_id: p.id,
      bahan_terpotong: pemakaian.length,
      menu_tanpa_resep: menuTanpaResep,
      peringatan_stok_negatif: peringatanStokNegatif,
    };
  });
  res.status(201).json({ data: hasil });
}));

export default r;
