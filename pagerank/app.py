import csv
import io
import json
import os
from pathlib import Path

from flask import Flask, jsonify, render_template, request, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix

from crawl import build_hasil, calculate_pagerank, crawl_website

BASE = Path(__file__).resolve().parent
DATA = BASE / "static" / "data"
PREFIX = os.environ.get("PREFIX", "")

app = Flask(__name__, template_folder="templates", static_folder="static")
if PREFIX:
    app.wsgi_app = ProxyFix(app.wsgi_app, x_prefix=1)
    app.config["APPLICATION_ROOT"] = PREFIX


@app.route("/")
def index():
    return render_template("index.html", BASE=request.script_root.rstrip("/"))


@app.route("/api/status")
def status():
    path = DATA / "hasil.json"
    if not path.exists():
        return jsonify(tersedia=False)
    isi = json.loads(path.read_text(encoding="utf-8"))
    return jsonify(tersedia=True, **isi["summary"])


@app.route("/api/analyze", methods=["POST"])
def analyze():
    url = request.form.get("url", "").strip()
    if not url:
        return jsonify(ok=False, error="URL wajib diisi"), 400
    if "://" not in url:
        url = "https://" + url

    try:
        max_pages = min(max(int(request.form.get("max_pages", 50)), 1), 500)
        max_depth = min(max(int(request.form.get("max_depth", 2)), 0), 10)
        delay = min(max(float(request.form.get("delay", 0.5)), 0.0), 10.0)
        damping = min(max(float(request.form.get("damping", 0.85)), 0.0), 0.99)
    except ValueError:
        return jsonify(ok=False, error="Nilai konfigurasi tidak valid"), 400

    try:
        graph, hasil_crawl, meta = crawl_website(url, max_pages, max_depth, delay)
        skor = calculate_pagerank(graph, damping)
        hasil = build_hasil(graph, hasil_crawl, meta, skor)
    except Exception as e:
        return jsonify(ok=False, error=str(e)), 422

    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "hasil.json").write_text(
        json.dumps(hasil, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return jsonify(ok=True, **hasil)


@app.route("/api/unduh/<jenis>")
def unduh(jenis):
    path = DATA / "hasil.json"
    if not path.exists():
        return jsonify(error="Belum ada hasil crawling"), 404
    hasil = json.loads(path.read_text(encoding="utf-8"))

    if jenis == "ranking":
        kepala = ["Rank", "URL", "PageRank", "Depth", "In-Degree", "Out-Degree"]
        nama = "pagerank.csv"
        baris = [[b["rank"], b["url"], b["skor"], b["depth"], b["in"], b["out"]]
                 for b in hasil["top10"]]
    elif jenis == "crawling":
        kepala = ["URL", "Title", "Depth", "Total Links", "Status"]
        nama = "crawling_results.csv"
        baris = [[b["URL"], b["Title"], b["Depth"], b["Total Links"], b["Status"]]
                 for b in hasil["results"]]
    elif jenis == "edges":
        kepala = ["Source", "Target"]
        nama = "graph_edges.csv"
        baris = [[b["source"], b["target"]] for b in hasil["edges"]]
    else:
        return jsonify(error="Jenis tidak dikenal"), 404

    out = io.StringIO(newline="")
    w = csv.writer(out)
    w.writerow(kepala)
    w.writerows(baris)
    return app.response_class(
        "\ufeff" + out.getvalue(),
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{nama}"'},
    )


@app.route("/data/<path:nama>")
def data(nama):
    if not nama.endswith(".json"):
        return jsonify(error="Hanya JSON"), 404
    path = DATA / nama
    if not path.exists():
        return jsonify(error="Data belum tersedia"), 404
    return send_from_directory(DATA, nama, mimetype="application/json")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8766")), debug=False)
