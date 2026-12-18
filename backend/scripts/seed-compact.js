/**
 * Compact JSON Seeder & Anomaly Cleaner (Pengganti SQL Dump 481 KB).
 * Membaca `ds_seed_bundle_compact.json` (~116 KB) untuk:
 *  1. Menonaktifkan 11 baris bahan legacy/duplikat (mixed-case) secara aman (aktif = false)
 *  2. Upsert 178 bahan baku bersih (gram/ml/pcs) + ROP & stok_target terbaru hasil CRISP-DM
 *  3. Upsert 194 menu jual (129 primer 2018 + 65 sintetis CRISP-DM) & 2.437 baris resep BoM
 *  4. Opsional (`--reset-anomali`): mencatat koreksi audit agar stok minus kembali ke saldo awal wajar
 *
 * Cara pakai:
 *   node scripts/seed-compact.js
 *   node scripts/seed-compact.js --reset-anomali
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tx, pool } from "../src/db.js";

const DEFAULT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../database/ds_seed/ds_seed_bundle_compact.json",
);

export function loadCompactBundle(bundlePath = process.env.DS_SEED_BUNDLE_PATH || DEFAULT_PATH) {
  const resolved = path.resolve(bundlePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`File seed compact tidak ditemukan: ${resolved}`);
  }
  return JSON.parse(fs.readFileSync(resolved, "utf8"));
}

export async function seedCompact(options = {}) {
  const { bundlePath, resetAnomali = false, seedInitialStock = false } = options;
  const bundle = loadCompactBundle(bundlePath);

  return tx(async (c) => {
    // 1. Nonaktifkan baris legacy/duplikat agar tidak bercampur dengan 178 bahan kanonikal
    let legacyDeactivated = 0;
    if (Array.isArray(bundle.legacy_bahan_to_deactivate) && bundle.legacy_bahan_to_deactivate.length > 0) {
      const res = await c.query(
        "update bahan set aktif = false where nama = any($1::text[]) and aktif = true",
        [bundle.legacy_bahan_to_deactivate],
      );
      legacyDeactivated = res.rowCount;
    }

    // 2. Upsert 178 bahan kanonikal
    const bahanIds = [];
    for (const b of bundle.bahan) {
      const { rows } = await c.query(
        `insert into bahan (nama, satuan, kategori, stok_minimum, stok_target, ukuran_kemasan, aktif)
         values ($1, $2, $3, $4, $5, $6, true)
         on conflict (lower(nama)) do update set
           nama = excluded.nama,
           satuan = excluded.satuan,
           kategori = excluded.kategori,
           stok_minimum = excluded.stok_minimum,
           stok_target = greatest(excluded.stok_target, excluded.stok_minimum),
           ukuran_kemasan = greatest(excluded.ukuran_kemasan, 0.001),
           aktif = true
         returning id`,
        [b.nama, b.satuan, b.kategori, b.stok_minimum, b.stok_target, b.ukuran_kemasan],
      );
      bahanIds.push(rows[0].id);
    }

    // 3. Upsert 194 menu jual (100% terisi resep)
    const menuIds = [];
    for (const m of bundle.menu) {
      const { rows } = await c.query(
        `insert into menu (nama, harga, aktif)
         values ($1, $2, true)
         on conflict (lower(nama)) do update set
           harga = coalesce(nullif(excluded.harga, 0), menu.harga),
           aktif = true
         returning id`,
        [m.nama, m.harga ?? 0],
      );
      menuIds.push(rows[0].id);
    }

    // 4. Upsert 2.437 baris resep BoM (dari tuple ringkas [menu_idx, bahan_idx, jumlah])
    let resepUpserted = 0;
    for (const [mIdx, bIdx, jumlah] of bundle.resep) {
      const mid = menuIds[mIdx];
      const bid = bahanIds[bIdx];
      if (!mid || !bid || !(jumlah > 0)) continue;
      await c.query(
        `insert into resep (menu_id, bahan_id, jumlah)
         values ($1, $2, $3)
         on conflict (menu_id, bahan_id) do update set jumlah = excluded.jumlah`,
        [mid, bid, jumlah],
      );
      resepUpserted += 1;
    }

    // 5. Opsional: koreksi saldo minus / inisialisasi saldo awal simulasi (audit-safe via koreksi)
    let anomaliDiperbaiki = 0;
    if (resetAnomali || seedInitialStock) {
      const { rows: saldoRows } = await c.query(
        `select b.id, b.nama, coalesce(sum(s.jumlah), 0)::float8 as stok
           from bahan b
           left join stok_movement s on s.bahan_id = b.id
          where b.aktif = true
          group by b.id`,
      );
      const saldoById = new Map(saldoRows.map((r) => [r.id, Number(r.stok)]));
      const tgl = (await c.query("select (now() at time zone 'Asia/Jakarta')::date::text as d")).rows[0].d;

      for (let i = 0; i < bundle.bahan.length; i += 1) {
        const bid = bahanIds[i];
        const b = bundle.bahan[i];
        const current = saldoById.get(bid) ?? 0;
        const needFix = (resetAnomali && current < 0) || (seedInitialStock && current === 0 && b.stok_awal_simulasi > 0);
        if (needFix) {
          const delta = Math.round((b.stok_awal_simulasi - current) * 1000) / 1000;
          await c.query(
            `insert into stok_movement (bahan_id, tipe, jumlah, tanggal, catatan)
             values ($1, 'koreksi', $2, $3, $4)`,
            [
              bid,
              delta,
              tgl,
              current < 0
                ? "Koreksi otomatis anomali stok minus ke saldo baseline SIMULASI_7_HARI_HISTORIS"
                : "Inisialisasi saldo awal SIMULASI_7_HARI_HISTORIS (CRISP-DM v2)",
            ],
          );
          anomaliDiperbaiki += 1;
        }
      }
    }

    return {
      schema_version: bundle.schema_version,
      legacy_deactivated: legacyDeactivated,
      bahan_upserted: bahanIds.length,
      menu_upserted: menuIds.length,
      resep_upserted: resepUpserted,
      anomali_diperbaiki: anomaliDiperbaiki,
    };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const resetAnomali = process.argv.includes("--reset-anomali");
  const seedInitialStock = process.argv.includes("--seed-initial");
  seedCompact({ resetAnomali, seedInitialStock })
    .then((res) => {
      console.log("Seed compact selesai:", JSON.stringify(res, null, 2));
    })
    .finally(() => pool.end());
}
