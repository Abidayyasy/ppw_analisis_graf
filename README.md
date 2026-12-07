# Analisis Ko-Sitasi (PPW)

Web Flask untuk menampilkan analisis referensi, jaringan sitasi, ko-sitasi, dan kopling bibliografi dari hasil SLR. Tampilan dark mode memakai Bootstrap 5 + JavaScript.

## Struktur

```
1_skrip_python/
├── hasil_slrl/              # hasil crawling asli (RIS, log, PDF, cache)
└── analisis_kositasi/
    ├── app.py               # server Flask
    ├── build_data.py        # fetch referensi OpenAlex + hitung metrik
    ├── hasil_slrl/          # salinan hasil_gabungan.csv untuk rebuild di container
    │   └── hasil_gabungan.csv
    ├── requirements.txt
    ├── Dockerfile
    ├── .dockerignore
    ├── templates/index.html
    └── static/              # CSS, JS, dan data JSON hasil build
```

## Menjalankan lokal

```powershell
cd 1_skrip_python\analisis_kositasi
pip install -r requirements.txt
python build_data.py
python app.py
```

Buka `http://localhost:8765`.

## Menjalankan dengan Docker

Dari root repository:

```powershell
docker compose up --build -d
docker compose down
```

Buka `http://localhost:8765`. Ubah angka `8765` pada `ports` di `docker-compose.yml` bila port bentrok dengan aplikasi lain.

## Perbarui data

Klik tombol **Perbarui data** di web, atau jalankan manual:

```powershell
python build_data.py --email email@anda.ac.id
```

Data ditulis ke `static/data/*.json`.
