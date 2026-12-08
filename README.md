# PPW — Analisis Ko-Sitasi & PageRank (Flask)

Dua tugas mata kuliah **Pencarian dan Penambangan Web (PPW)** berbasis Flask. Keduanya dijalankan bersama lewat Nginx dalam satu port; halaman portal tersedia di `/`.

| Aplikasi | Folder | Akses |
|---|---|---|
| Analisis Ko-Sitasi | `analisis_kositasi/` | `/kositasi/` |
| Web Crawler & PageRank | `pagerank/` | `/pagerank/` |

## Menjalankan lokal

Analisis ko-sitasi:

```powershell
cd analisis_kositasi
pip install -r requirements.txt
python build_data.py
python app.py
```

Buka `http://localhost:8765`.

Web Crawler & PageRank:

```powershell
cd pagerank
pip install -r requirements.txt
python app.py
```

Buka `http://localhost:8766`.

## Menjalankan dengan Docker

Dari root repo:

```powershell
docker compose up --build -d
docker compose down
```

Buka `http://localhost:8766/`. Saat deploy ke PC lab, set port publik terlebih dahulu:

```powershell
$env:PUBLIC_PORT = "9018"
docker compose up --build -d
```

## Endpoint utama

- Ko-sitasi: `GET /api/status`, `POST /api/build`, `GET /api/unduh/<jenis>`
- PageRank: `GET /api/status`, `POST /api/analyze`, `GET /api/unduh/<jenis>`
