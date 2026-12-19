# Paket Seed Integrasi Data Science (`A26-CS218`)

Folder ini berisi paket seed PostgreSQL resmi dari tim **Data Science** (`Afdha & Ziyad`) yang 100% patuh terhadap skema `backend/migrations/0001_init.sql`.

## Cara Menjalankan Seed ke Neon PostgreSQL
Pastikan variabel `DATABASE_URL` sudah terisi di `backend/.env`, lalu jalankan dari folder `backend`:

```bash
npm run migrate
npm run seed
```

Perintah `npm run seed` (`scripts/seed.js`) mengeksekusi `postgresql_seed_ds_v1.sql` secara idempotent (`ON CONFLICT DO UPDATE`):
- **178 bahan baku** (`bahan`) lengkap dengan `stok_minimum = Reorder Point (ROP)` dan `stok_target` berbasis historis NutaCloud 396 hari, serta memperbaiki **35 ketidaksesuaian satuan/ejaan** pada `bahanMakanan.normalized.csv` awal (rincian di `audit_perbandingan_bahan_fs_vs_ds.csv`).
- **194 menu jual** (`menu`) beserta jembatan menu website di `fs_crosswalk_menu_web_vs_dwh.csv`.
- **1.467 baris resep BoM** (`resep`) yang menghubungkan menu ke bahan baku.
- **178 mutasi saldo awal simulasi 7 hari** (`stok_movement`, hanya di-insert apabila tabel `stok_movement` masih kosong).
