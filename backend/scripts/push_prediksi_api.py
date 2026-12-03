#!/usr/bin/env python3
"""
Script Klien API Prediksi Pemakaian Bahan Baku (Tim Data Science & AI Engineer - A26-CS218)
Tanpa dependensi library eksternal (murni Python Standard Library).

Contoh Penggunaan:
1. Memicu kalkulasi otomatis baseline Data Science langsung di endpoint server (14 hari ke depan):
   python backend/scripts/push_prediksi_api.py --api-url http://localhost:3000/api/v1 --kode-akses AdminSuperAman123! --mode generate --hari 14

2. Mengirim prediksi dari perhitungan lokal baseline DS (menggunakan nama_bahan ke POST /api/v1/prediksi):
   python backend/scripts/push_prediksi_api.py --api-url https://stok.alesplacecipoho.web.id/api/v1 --kode-akses AdminSuperAman123! --mode baseline --hari 7

3. Mengirim hasil model ML Tim AI Engineer dari file CSV (kolom: tanggal,nama_bahan,jumlah_prediksi):
   python backend/scripts/push_prediksi_api.py --api-url http://localhost:3000/api/v1 --mode csv --csv forecast_gbr.csv --model-versi gbr-v1.0
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import urllib.error
import urllib.request
from pathlib import Path

DEFAULT_BASELINE_PATH = (
    Path(__file__).resolve().parents[1] / "database" / "ds_seed" / "ds_burn_rate_baseline.json"
)


def is_weekend_ales_place(date_obj: dt.date) -> bool:
    # Jumat (4), Sabtu (5), Minggu (6) pada Python weekday() (Senin=0 .. Minggu=6)
    return date_obj.weekday() in (4, 5, 6)


def http_json(method: str, url: str, payload: dict | None = None, kode_akses: str = "") -> dict:
    headers = {"Accept": "application/json"}
    body_bytes = None
    if payload is not None:
        headers["Content-Type"] = "application/json; charset=utf-8"
        body_bytes = json.dumps(payload).encode("utf-8")
    if kode_akses:
        headers["x-kode-akses"] = kode_akses

    req = urllib.request.Request(url, data=body_bytes, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_text = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {exc.code} dari {url}: {err_text}") from exc


def build_local_baseline_rows(start_date: dt.date, days: int, buffer_pct: float = 0.0) -> tuple[str, list[dict]]:
    raw = json.loads(DEFAULT_BASELINE_PATH.read_text(encoding="utf-8"))
    model_versi = raw.get("model_versi", "ds-burnrate-v1")
    rows = []

    for offset in range(days):
        tgl = start_date + dt.timedelta(days=offset)
        tgl_str = tgl.isoformat()
        weekend = is_weekend_ales_place(tgl)

        for p in raw.get("profil_bahan", []):
            laju_hari = float(p["burn_rate_weekend"] if weekend else p["burn_rate_weekday"])
            laju_30d = float(p["burn_rate_30d"])
            laju_mean = float(p["burn_rate_mean"])

            if laju_hari > 0 and laju_30d > 0:
                est = 0.7 * laju_hari + 0.3 * laju_30d
            else:
                est = laju_hari or laju_30d or laju_mean or 0.0

            nilai = round(est * (1.0 + max(0.0, buffer_pct)), 3)
            if nilai > 0:
                rows.append({
                    "tanggal": tgl_str,
                    "nama_bahan": p["nama"],
                    "jumlah_prediksi": nilai,
                })

    return model_versi, rows


def load_csv_rows(csv_path: Path) -> list[dict]:
    rows = []
    with csv_path.open("r", encoding="utf-8-sig") as f:
        for line_no, r in enumerate(csv.DictReader(f), start=2):
            tgl = (r.get("tanggal") or "").strip()
            jml = float(r.get("jumlah_prediksi") or 0)
            bahan_id = (r.get("bahan_id") or "").strip()
            nama_bahan = (r.get("nama_bahan") or r.get("nama_bahan_postgresql") or "").strip()
            if not tgl or (not bahan_id and not nama_bahan):
                raise ValueError(f"Baris CSV {line_no} wajib punya tanggal serta bahan_id atau nama_bahan.")
            item = {"tanggal": tgl, "jumlah_prediksi": round(max(0.0, jml), 3)}
            if bahan_id:
                item["bahan_id"] = bahan_id
            else:
                item["nama_bahan"] = nama_bahan
            rows.append(item)
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description="Pengirim Prediksi Pemakaian Bahan ke Endpoint API Stok Dapur")
    parser.add_argument("--api-url", default="http://localhost:3000/api/v1", help="Base URL API v1 (default: http://localhost:3000/api/v1)")
    parser.add_argument("--kode-akses", default="", help="Header x-kode-akses staf (bila diaktifkan di server)")
    parser.add_argument("--mode", choices=["generate", "baseline", "csv", "ringkasan"], default="generate")
    parser.add_argument("--tanggal-mulai", default=dt.date.today().isoformat(), help="Tanggal awal YYYY-MM-DD")
    parser.add_argument("--hari", type=int, default=7, help="Jumlah hari ke depan (1..30)")
    parser.add_argument("--buffer-pct", type=float, default=0.0, help="Margin waste opsional (mis. 0.05 = 5%%)")
    parser.add_argument("--csv", type=Path, help="Path file CSV prediksi untuk --mode csv")
    parser.add_argument("--model-versi", default="gbr-v1.0", help="Label versi model untuk --mode csv")
    args = parser.parse_args()

    base = args.api_url.rstrip("/")

    if args.mode == "generate":
        res = http_json(
            "POST",
            f"{base}/prediksi/generate",
            payload={
                "tanggal_mulai": args.tanggal_mulai,
                "hari": args.hari,
                "buffer_pct": args.buffer_pct,
            },
            kode_akses=args.kode_akses,
        )
        print("Sukses generate prediksi di server:", json.dumps(res, indent=2, ensure_ascii=False))
        return

    if args.mode == "ringkasan":
        res = http_json(
            "GET",
            f"{base}/prediksi/ringkasan?tanggal={args.tanggal_mulai}",
            kode_akses=args.kode_akses,
        )
        data = res.get("data", {})
        print(
            f"Ringkasan Prediksi {data.get('tanggal')}: "
            f"memakai_prediksi={data.get('memakai_prediksi')}, "
            f"terprediksi={data.get('total_bahan_terprediksi')}/{data.get('total_bahan_aktif')}, "
            f"rekomendasi_belanja={data.get('total_rekomendasi_belanja')}"
        )
        return

    if args.mode == "baseline":
        start_dt = dt.date.fromisoformat(args.tanggal_mulai)
        model_versi, rows = build_local_baseline_rows(start_dt, args.hari, args.buffer_pct)
    else:
        if not args.csv or not args.csv.exists():
            raise SystemExit("Untuk --mode csv, wajib menyertakan file --csv yang valid.")
        model_versi = args.model_versi
        rows = load_csv_rows(args.csv)

    # Kirim dalam batch ukuran aman (maks 2000 baris per request)
    total_terkirim = 0
    batch_size = 2000
    for idx in range(0, len(rows), batch_size):
        potongan = rows[idx : idx + batch_size]
        res = http_json(
            "POST",
            f"{base}/prediksi",
            payload={"model_versi": model_versi, "data": potongan},
            kode_akses=args.kode_akses,
        )
        total_terkirim += int(res.get("data", {}).get("diterima", len(potongan)))

    print(f"Sukses mengirim {total_terkirim} baris prediksi (model_versi={model_versi}) ke {base}/prediksi")


if __name__ == "__main__":
    main()
