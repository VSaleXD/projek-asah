# Kontrak API v1

Basis: `/api/v1`. Format tanggal `YYYY-MM-DD`. Sukses `{ "data": ... }`. Galat `{ "error": { "kode", "pesan", "detail" } }`.
Header `x-kode-akses` wajib bila server memakai `KODE_AKSES`.

| Kode galat | HTTP | Arti |
|---|---|---|
| VALIDASI | 400 | Data tidak sesuai aturan (rincian di `detail`) |
| FORMAT_SALAH | 400 | ID atau angka berformat salah |
| TIDAK_BERHAK | 401 | Kode akses salah |
| TIDAK_DITEMUKAN | 404 | Data atau alamat tidak ada |
| DUPLIKAT, STOK_TIDAK_CUKUP | 409 | Nama atau tanggal sudah dipakai; stok bahan tidak cukup untuk checkout POS |
| RELASI_TIDAK_VALID, ATURAN_DATA | 422 | Merujuk data yang tidak ada, atau melanggar aturan |
| SERVER | 500 | Kesalahan server |

## Endpoint
| Metode | Alamat | Fungsi |
|---|---|---|
| GET | `/health` | Cek server hidup (tanpa kode akses) |
| GET | `/bahan` | Bahan + `stok` saat ini + `status` (`aman`/`menipis`) |
| POST | `/bahan` | `{nama, satuan, kategori?, stok_minimum, stok_target, ukuran_kemasan?}` |
| PATCH | `/bahan/:id` | Ubah sebagian field (termasuk `aktif`) |
| GET | `/menu` | Menu + resep |
| POST | `/menu` | `{nama, harga?}` |
| PUT | `/menu/:id/resep` | `{resep:[{bahan_id, jumlah}]}` — mengganti seluruh resep |
| GET | `/penjualan` | 50 penjualan terakhir |
| GET | `/penjualan/ringkasan?tanggal=` | Jumlah transaksi dan porsi pada tanggal yang dipilih (default: hari ini, Asia/Jakarta) |
| POST | `/penjualan` | `{tanggal, items:[{menu_id, qty}]}` → stok bahan terpotong; respons memuat `menu_tanpa_resep` |
| POST | `/opname` | `{tanggal, catatan?, items:[{bahan_id, jumlah_aktual}]}` (satu atau lebih bahan; saat menyimpan ulang tanggal yang sama, bahan yang tidak dikirim tetap seperti sebelumnya) → koreksi stok + daftar belanja untuk hari berikutnya |
| GET | `/belanja?tanggal=` | Daftar belanja dari cek stok pada tanggal itu (default: terakhir) |
| PATCH | `/belanja/:id` | `{sudah_dibeli: true/false}` → stok bertambah/dikembalikan |
| GET | `/stok/pergerakan?bahan_id&dari&sampai&limit` | Riwayat pergerakan stok |
| POST | `/prediksi` | Untuk tim DS: `{model_versi, data:[{tanggal, bahan_id, jumlah_prediksi}]}` (upsert per tanggal+bahan) |
| GET | `/prediksi?tanggal=` | Lihat prediksi yang tersimpan |
| GET | `/prediksi/inventory-insight/status` | Cek konfigurasi Gemini yang dibaca backend (`enabled`, `api_key_configured`, `model`, `status`). Tidak memanggil Gemini; `configured_not_verified` hanya berarti variabel konfigurasi tersedia, bukan validitas key atau koneksi provider |
| POST | `/prediksi/inventory-insight` | Buat insight stok besok menggunakan Gemini jika aktif; jika tidak, gunakan aturan persediaan |

## Kesepakatan dengan tim Data Science (usulan, perlu disetujui)
- Satuan `jumlah_prediksi` = satuan bahan (kg, liter, lembar, dst.), yaitu total pemakaian bahan pada `tanggal` itu.
- Tim DS mengirim prediksi hari berikutnya setiap malam sebelum cek stok, atau sekali untuk beberapa hari ke depan.
- Bila prediksi belum ada, sistem tetap bekerja dengan aturan batas minimum.
- Opsi lanjutan: tim DS menyediakan layanan model (FastAPI/Flask) dan backend memanggilnya. Kontraknya perlu didiskusikan
  terpisah; untuk MVP, pengiriman lewat `POST /prediksi` sudah cukup.

## Kasir (POS)
Kasir memakai master menu dan buku besar stok yang sama dengan rekap manual.
Jalankan migrasi `0002_kasir.sql` sebelum mengaktifkan fitur.

| Metode | Alamat | Fungsi |
|---|---|---|
| PATCH | `/menu/:id` | `{harga: 30000}` atau null untuk menghapus harga |
| POST | `/kasir/transaksi` | Simpan pembayaran, struk, dan potong stok secara atomik |
| GET | `/kasir/transaksi?tanggal=` | Maksimal 50 transaksi kasir terbaru pada tanggal (default hari ini, WIB) |
| GET | `/kasir/transaksi/:id` | Detail struk sesuai snapshot saat penjualan |

Contoh checkout tunai (ID UUID contoh, ganti dengan ID menu terdaftar dan UUID unik):
```json
{
  "request_id": "5137bc8a-5cfb-4998-8ec5-73d1541c0121",
  "metode_bayar": "tunai",
  "jumlah_bayar": 100000,
  "konfirmasi_tanpa_resep": false,
  "items": [
    {"menu_id": "bf64bc38-18c5-4e29-a43f-5e0e71eb5129", "qty": 2, "harga_satuan": 30000}
  ]
}
```

- `request_id`: UUID unik per pesanan. Retry payload persis sama mengembalikan struk lama (200), tanpa potong stok ulang. Checkout baru mengembalikan 201. ID sama dengan payload berbeda ditolak (409).
- Checkout menghitung kebutuhan dari resep, mengunci bahan terkait dalam urutan konsisten, lalu memeriksa saldo ledger di transaksi yang sama. Bila stok bahan kurang, transaksi ditolak dengan HTTP 409 dan kode `STOK_TIDAK_CUKUP`; transaksi bersamaan untuk bahan yang sama tidak dapat menghabiskan stok yang sama dua kali.
- Backend memverifikasi harga yang ditampilkan terhadap harga master dan menghitung ulang total dari harga database. Harga berubah menghasilkan 409 `HARGA_BERUBAH`.
- Untuk `qris` atau `debit`, jangan kirim `jumlah_bayar`. Pembayaran dicatat sebagai sudah diterima sesuai konfirmasi staf (bukan integrasi penyedia pembayaran).
- Menu nonaktif, tidak ditemukan, atau harga null ditolak. Menu tanpa resep memerlukan `konfirmasi_tanpa_resep: true`, dan masuk peringatan dalam struk.
- Menu tanpa resep tetap dapat dijual setelah konfirmasi, tetapi pemakaian bahannya tidak dapat dihitung dan stok tidak terpotong. Staf harus mencatat pemakaian serta memperbarui stok bahan secara manual setelah pesanan.
- Respons `data` berisi `id`, `tanggal`, `dibuat_pada`, `metode_bayar`, `total_harga`, `jumlah_bayar`, `kembalian`, `items` (snapshot nama, harga, qty, subtotal, resep_tercatat), serta `menu_tanpa_resep` (nama).
- Tanggal checkout dihitung backend di zona Asia/Jakarta; `sumber` penjualan = `kasir`, dan semua stok movement memakai referensi ID penjualan yang sama dengan penjualan item.
- Proteksi stok cukup berlaku pada checkout POS. Pencatatan penjualan manual dan proses stok lain tetap mengikuti alur masing-masing.
- Jangan input kembali transaksi POS sebagai rekap penjualan manual; keduanya masuk riwayat stok dan ringkasan penjualan yang sama.
