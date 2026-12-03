import "dotenv/config";
import { pool } from "../src/db.js";
import { generateDanSimpanPrediksiDS } from "../src/routes/prediksi.js";

const args = process.argv.slice(2);
const hariArg = Number(args.find((a) => !a.startsWith("--")) ?? 14);
const hari = Number.isFinite(hariArg) && hariArg >= 1 && hariArg <= 30 ? Math.trunc(hariArg) : 14;
const timpa = args.includes("--force");

const client = await pool.connect();
try {
  await client.query("begin");
  const hasil = await generateDanSimpanPrediksiDS(client, {
    hari,
    timpa_model_lain: timpa,
  });
  await client.query("commit");
  console.log("Seed prediksi pemakaian Data Science selesai:", hasil);
} catch (err) {
  await client.query("rollback");
  throw err;
} finally {
  client.release();
  await pool.end();
}
