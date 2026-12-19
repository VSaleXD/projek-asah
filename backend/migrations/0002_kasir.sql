-- Data kasir ditambahkan tanpa mengubah penjualan rekap/manual yang sudah ada.
alter table penjualan
  add column kasir_request_id uuid unique,
  add column kasir_request_hash text,
  add column metode_bayar text,
  add column total_harga numeric(15,0),
  add column jumlah_bayar numeric(15,0),
  add constraint detail_kasir_valid check (
    sumber <> 'kasir' or (
      kasir_request_id is not null and kasir_request_hash is not null
      and metode_bayar is not null and metode_bayar in ('tunai', 'qris', 'debit')
      and total_harga is not null and total_harga >= 0
      and jumlah_bayar is not null and jumlah_bayar >= total_harga
      and (metode_bayar = 'tunai' or jumlah_bayar = total_harga)
    )
  );

alter table penjualan_item
  add column nama_menu text,
  add column harga_satuan numeric(12,0) check (harga_satuan >= 0),
  add column resep_tercatat boolean;

create index penjualan_kasir_tanggal on penjualan (tanggal desc, dibuat_pada desc)
  where sumber = 'kasir';
