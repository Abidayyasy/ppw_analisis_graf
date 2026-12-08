# PPW — Analisis Ko-Sitasi & PageRank (Flask)

Dua tugas mata kuliah **Pencarian dan Penambangan Web (PPW)** yang dibuat dengan Flask dan dijalankan bersama dalam satu port lewat Nginx.

| Aplikasi | Folder | Akses via Nginx | Deskripsi |
|---|---|---|---|
| Analisis Ko-Sitasi | root repo | `/kositasi/` | Referensi, jaringan sitasi, ko-sitasi, dan kopling bibliografi dari hasil SLR |
| Web Crawler & PageRank | `pagerank/` | `/pagerank/` | Crawling website per kedalaman, graf tautan, dan 10 halaman teratas menurut PageRank |

Halaman portal tersedia di `/`.

## Struktur

```
ppw_analisis_graf/
├── README.md
├── app.py                  # server Flask ko-sitasi
├── build_data.py           # ambil referensi OpenAlex + hitung metrik
├── requirements.txt
├── Dockerfile
├── .dockerignore
├── hasil_slrl/hasil_gabungan.csv
├── templates/index.html
├── static/                 # CSS, JS, dan data JSON hasil build
└── pagerank/
    ├── app.py              # server Flask crawler + PageRank
    ├── crawl.py            # logika crawling + PageRank
    ├── requirements.txt
    ├── Dockerfile
    ├── .dockerignore
    ├── templates/index.html
    └── static/             # CSS, JS, dan data hasil crawling
```

Konfigurasi `docker-compose.yml`, `nginx/nginx.conf`, dan `portal/index.html` ada di root `tugasonline/` (di luar repo ini).

## Menjalankan lokal

Analisis ko-sitasi:

```powershell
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

Buka `http://localhost:8766`, isi URL lalu klik **Mulai Crawling**.

## Menjalankan dengan Docker

Dari root `tugasonline/`:

```powershell
docker compose up --build -d
docker compose down
```

Buka `http://localhost:8766/` lalu pilih aplikasi di portal, atau langsung ke `/kositasi/` dan `/pagerank/`.

Saat deploy ke PC lab, ganti port publik lewat environment:

```powershell
$env:PUBLIC_PORT = "9018"
docker compose up --build -d
```

Kedua aplikasi tidak membuka port sendiri — hanya Nginx yang diekspos. Prefix `/kositasi/` dan `/pagerank/` diatur lewat variabel `PREFIX` di `docker-compose.yml`.

## Perbarui data ko-sitasi

Klik tombol **Perbarui data** di web, atau jalankan manual:

```powershell
python build_data.py --email email@anda.ac.id
```

Data ditulis ke `static/data/*.json`.

## Web Crawler & PageRank

Alur: input URL, kedalaman, delay, dan damping → pengecekan halaman awal → crawling BFS hanya di domain yang sama (file statis dilewati) → graf `networkx` → `nx.pagerank` → tabel Top 10, graf interaktif, dan unduh CSV.

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/` | Halaman aplikasi |
| `POST` | `/api/analyze` | Jalankan crawling + PageRank |
| `GET` | `/api/status` | Ringkasan hasil terakhir |
| `GET` | `/api/unduh/{ranking|crawling|edges}` | Unduh CSV |
| `GET` | `/data/<nama>` | File JSON hasil |

Teknologi: Python 3.11, Flask, NetworkX, BeautifulSoup4, requests, Bootstrap 5, SVG, Docker Compose + Nginx.
