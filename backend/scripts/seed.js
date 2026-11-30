import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "../src/db.js";

const seedSqlPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "database",
      "ds_seed",
      "postgresql_seed_ds_v1.sql",
    );

if (!fs.existsSync(seedSqlPath)) {
  throw new Error(`File SQL seed Data Science tidak ditemukan: ${seedSqlPath}`);
}

const sql = fs.readFileSync(seedSqlPath, "utf8");
const client = await pool.connect();
try {
  console.log("Menjalankan seed integrasi Data Science:", seedSqlPath);
  await client.query(sql);
  const { rows } = await client.query(`
    select
      (select count(*)::int from bahan) as total_bahan,
      (select count(*)::int from menu) as total_menu,
      (select count(*)::int from resep) as total_resep,
      (select count(*)::int from stok_movement) as total_stok_movement
  `);
  console.log("Seed Data Science selesai:", rows[0]);
} finally {
  client.release();
  await pool.end();
}
