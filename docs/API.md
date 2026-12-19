# Kontrak API v1

Basis: `/api/v1`. Format tanggal `YYYY-MM-DD`. Sukses `{ "data": ... }`. Galat `{ "error": { "kode", "pesan", "detail" } }`.
Header `x-kode-akses` wajib bila server memakai `KODE_AKSES`.

| Kode galat | HTTP | Arti |
|---|---|---|
| VALIDASI | 400 | Data tidak sesuai aturan (rincian di `detail`) |
| FORMAT_SALAH | 400 | ID atau angka berformat salah |
| TIDAK_BERHAK | 401 | Kode akses salah |
| TIDAK_DITEMUKAN | 404 | Data atau alamat tidak ada |
| DUPLIKAT | 409 | Nama atau tanggal sudah dipakai |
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
| POST | `/opname` | `{tanggal, catatan?, items:[{bahan_id, jumlah_aktual}]}` → koreksi stok + daftar belanja untuk hari berikutnya |
| GET | `/belanja?tanggal=` | Daftar belanja dari cek stok pada tanggal itu (default: terakhir) |
| PATCH | `/belanja/:id` | `{sudah_dibeli: true/false}` → stok bertambah/dikembalikan |
| GET | `/stok/pergerakan?bahan_id&dari&sampai&limit` | Riwayat pergerakan stok |
| POST | `/prediksi` | Untuk tim DS: `{model_versi, data:[{tanggal, bahan_id, jumlah_prediksi}]}` (upsert per tanggal+bahan) |
| GET | `/prediksi?tanggal=` | Lihat prediksi yang tersimpan |

## Kesepakatan dengan tim Data Science (usulan, perlu disetujui)
- Satuan `jumlah_prediksi` = satuan bahan (kg, liter, lembar, dst.), yaitu total pemakaian bahan pada `tanggal` itu.
- Tim DS mengirim prediksi hari berikutnya setiap malam sebelum cek stok, atau sekali untuk beberapa hari ke depan.
- Bila prediksi belum ada, sistem tetap bekerja dengan aturan batas minimum.
- Opsi lanjutan: tim DS menyediakan layanan model (FastAPI/Flask) dan backend memanggilnya. Kontraknya perlu didiskusikan
  terpisah; untuk MVP, pengiriman lewat `POST /prediksi` sudah cukup.
