import csv
import io
import json
import os
import subprocess
import sys
from pathlib import Path

from flask import Flask, jsonify, render_template, request, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix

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


@app.route("/data/<path:nama>")
def data(nama):
    if not nama.endswith(".json"):
        return jsonify(error="hanya JSON"), 404
    path = DATA / nama
    if not path.exists():
        return jsonify(error="data belum tersedia, jalankan build_data.py"), 404
    return send_from_directory(DATA, nama, mimetype="application/json")


@app.route("/api/status")
def status():
    path = DATA / "summary.json"
    if not path.exists():
        return jsonify(tersedia=False)
    return jsonify(tersedia=True, **json.loads(path.read_text(encoding="utf-8"))["status"])


@app.route("/api/unduh/<jenis>")
def unduh(jenis):
    if jenis == "referensi":
        path = DATA / "tabel_referensi.json"
        kepala = ["Referensi A", "Referensi B", "Kositasi", "Cosine"]
        nama_file = "pasangan_kositasi_referensi.csv"
        baris = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        isi = [[b["label_a"], b["label_b"], b["bobot"], b["cosine"]] for b in baris]
    elif jenis == "jurnal":
        path = DATA / "tabel_jurnal.json"
        kepala = ["#", "Jurnal A", "Jurnal B", "Kositasi"]
        nama_file = "pasangan_kositasi_jurnal.csv"
        baris = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        isi = [[b["peringkat"], b["jurnal_a"], b["jurnal_b"], b["bobot"]] for b in baris]
    else:
        return jsonify(error="jenis tidak dikenal"), 404

    out = io.StringIO(newline="")
    w = csv.writer(out)
    w.writerow(kepala)
    w.writerows(isi)
    return app.response_class(
        "\ufeff" + out.getvalue(),
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{nama_file}"'},
    )


@app.route("/api/build", methods=["POST"])
def build():
    email = request.form.get("email", "230411100042@student.trunojoyo.ac.id")
    proc = subprocess.run(
        [sys.executable, str(BASE / "build_data.py"), "--email", email],
        capture_output=True,
        text=True,
        timeout=1800,
    )
    if proc.returncode != 0:
        return jsonify(ok=False, error=(proc.stderr or proc.stdout)[-2000:]), 500
    return jsonify(ok=True, log=proc.stdout[-4000:])


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8765")), debug=False)
