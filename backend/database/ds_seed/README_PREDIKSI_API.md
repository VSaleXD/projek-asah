# Dokumentasi Endpoint API & Pipeline Prediksi Pemakaian (`A26-CS218`)

Dokumen ini menjelaskan implementasi fitur **"Prediksi pemakaian disiapkan untuk tim melalui endpoint API"** pada `backend/src/routes/prediksi.js`.

---

## 1. Ringkasan Endpoint `/api/v1/prediksi`

Seluruh endpoint berada di bawah prefix `/api/v1/prediksi` (mengikuti proteksi header `x-kode-akses` bila variabel `KODE_AKSES` diaktifkan di server).

### A. `POST /api/v1/prediksi/generate` *(Pengisi Prediksi Harian Otomatis dari Baseline DS)*
Menghitung dan menyimpan prediksi pemakaian bahan baku (`1..30` hari ke depan) secara otomatis menggunakan:
- **Profil Historis Data Science (`ds_burn_rate_baseline.json`):** Laju pemakaian *Weekday* (Senin–Kamis) vs *Weekend* (Jumat–Minggu) yang dipadukan dengan tren 30 hari terakhir dari 395 hari data transaksi NutaCloud.
- **Adaptasi Penjualan Terbaru Database:** Jika sudah ada transaksi `penjualan` dalam 14 hari terakhir di tabel `stok_movement`, nilainya dipadukan secara adaptif (50% aktual terbaru + 50% baseline historis DS).
- **Aman untuk Kolaborasi dengan AI Engineer (`timpa_model_lain = false`):** Secara bawaan tidak menimpa baris prediksi yang sudah diisi oleh model ML Tim AI Engineer (seperti `gbr-v1.0` atau `sarimax-v1.0`).

**Contoh Request:**
```json
{
  "tanggal_mulai": "2026-12-04",
  "hari": 14,
  "buffer_pct": 0.05,
  "timpa_model_lain": false
}
```

### B. `POST /api/v1/prediksi` *(Unggah Batch Prediksi dari Pipeline Python DS / Model ML AE)*
Mendukung pengiriman menggunakan **`bahan_id` (UUID)** maupun langsung menggunakan **`nama_bahan`** (otomatis dipetakan *case-insensitive* ke UUID `bahan.id` di PostgreSQL, kapasitas hingga `5.000` baris per request).

**Contoh Request (menggunakan `nama_bahan`):**
```json
{
  "model_versi": "gbr-v1.0",
  "data": [
    { "tanggal": "2026-12-05", "nama_bahan": "BERAS", "jumlah_prediksi": 1350.5 },
    { "tanggal": "2026-12-05", "nama_bahan": "CHICKEN KATSU", "jumlah_prediksi": 1820.0 }
  ]
}
```

### C. `GET /api/v1/prediksi/ringkasan?tanggal=YYYY-MM-DD`
Mengambil ringkasan proyeksi stok esok hari (`proyeksi_sisa = stok - jumlah_prediksi`), status aman/menipis esok hari, model yang sedang aktif, serta pratinjau `rekomendasi_belanja` sebelum staf melakukan *Cek Stok Malam* (`opname`).

### D. `GET /api/v1/prediksi?tanggal=YYYY-MM-DD&dari=...&sampai=...&bahan_id=...`
Mengambil daftar data mentah `prediksi_pemakaian` dengan filter tanggal tunggal maupun rentang tanggal.

### E. `POST /api/v1/prediksi/generate-ml`
Memanggil model XGBoost Modal untuk satu tanggal target, memetakan 17 ID bahan model ke bahan database berdasarkan nama yang harus aktif dan bersatuan gram, lalu menyimpan hasil tervalidasi. Jika seluruh 17 hasil versi `ae-daily17-2.1.0` sudah ada untuk tanggal itu, hasil tersimpan digunakan kembali tanpa inference baru. Prediksi model selain `ds-*` tidak akan ditimpa.

Backend memerlukan `ML_API_URL`, `ML_MODAL_KEY`, dan `ML_MODAL_SECRET` pada `backend/.env` atau environment deployment. Salin nama variabel dari `backend/.env.example`; jangan meletakkan token di frontend atau version control.

**Contoh request:**
```json
{
  "prediction_date": "2026-12-05",
  "is_store_closed": 0,
  "is_ramadan_period": 0,
  "konfirmasi_histori_lengkap": true,
  "konfirmasi_resep_dan_satuan": true,
  "konfirmasi_tanpa_buffer": true
}
```

Konfirmasi histori diperlukan karena aplikasi belum memiliki penanda bahwa seluruh penjualan harian sudah tercatat dan tidak menyimpan riwayat `buffer_pct`. Backend menyusun 476 baris dari pergerakan `stok_movement` tipe `penjualan`, untuk 28 tanggal kalender sebelum target. Nama bahan yang tidak cocok, bahan nonaktif/non-gram, histori tidak valid, atau respons ML yang tidak sesuai kontrak akan menghentikan proses tanpa menyimpan hasil.

---

## 2. Cara Mengisi Prediksi ke Database / Server

### Opsi 1 — Lewat NPM Script di Folder `backend` (Langsung ke Neon PostgreSQL)
```bash
npm run seed:prediksi
```

### Opsi 2 — Lewat Script Klien Python (Menembak Endpoint HTTP API Lokal / Produksi)
```bash
# Memicu kalkulasi otomatis 14 hari ke depan di server:
python backend/scripts/push_prediksi_api.py --api-url http://localhost:3000/api/v1 --kode-akses AdminSuperAman123! --mode generate --hari 14

# Mengunggah hasil prediksi file CSV model ML Tim AI Engineer:
python backend/scripts/push_prediksi_api.py --api-url http://localhost:3000/api/v1 --kode-akses AdminSuperAman123! --mode csv --csv hasil_forecast_ae.csv --model-versi gbr-v1.0
```
