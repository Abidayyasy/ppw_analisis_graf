import argparse
import csv
import datetime as dt
import hashlib
import json
import math
import re
import time
from collections import Counter, defaultdict
from itertools import combinations
from pathlib import Path

import requests
from networkx import Graph, DiGraph
from networkx.algorithms.community import louvain_communities

BASE = Path(__file__).resolve().parent
SUMBER = BASE / "hasil_slrl" / "hasil_gabungan.csv"
TUJUAN = BASE / "static" / "data"
CACHE = TUJUAN / "cache"
URL = "https://api.openalex.org/works"
EMAIL = "230411100042@student.trunojoyo.ac.id"


def log(pesan):
    print(f"[{dt.datetime.now():%H:%M:%S}] {pesan}", flush=True)


def norm_doi(doi):
    if not doi:
        return ""
    return re.sub(r"^(https?://(dx\.)?doi\.org/|doi:)", "", str(doi).strip().lower())


def id_work(url):
    return (url or "").rsplit("/", 1)[-1]


def cache_get(key):
    path = CACHE / (hashlib.md5(key.encode()).hexdigest() + ".json")
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            return None
    return None


def cache_put(key, data):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / (hashlib.md5(key.encode()).hexdigest() + ".json")
    path.write_text(json.dumps(data), encoding="utf-8")


def http_get(session, params, label, pause=0.12, tries=5):
    for attempt in range(tries):
        try:
            r = session.get(URL, params=params, timeout=45)
            if r.status_code == 200:
                time.sleep(pause)
                return r.json()
            log(f"  {label}: HTTP {r.status_code}, percobaan {attempt + 1}")
        except requests.RequestException as e:
            log(f"  {label}: {type(e).__name__}, percobaan {attempt + 1}")
        time.sleep(1.5 * (attempt + 1))
    return None


def potong(teks, panjang=70):
    teks = re.sub(r"\s+", " ", str(teks or "")).strip()
    return teks if len(teks) <= panjang else teks[: panjang - 1].rstrip() + "…"


def penulis_akhir(authorships):
    for a in authorships or []:
        nama = ((a or {}).get("author") or {}).get("display_name", "").strip()
        if nama:
            return nama.split()[-1]
    return ""


def label_work(work, work_id):
    if not work:
        return work_id
    nama = penulis_akhir(work.get("authorships"))
    tahun = work.get("publication_year") or ""
    if nama and tahun:
        return f"{nama} ({tahun})"
    return potong(work.get("display_name") or work_id, 45)


def jurnal_work(work):
    loc = (work or {}).get("primary_location") or {}
    src = loc.get("source") or {}
    return (src.get("display_name") or "").strip()


def baca_paper(path):
    if not path.exists():
        return []
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def ambil_kerja(session, kunci, nilai, field, email, batch, label):
    hasil = {}
    pakai_doi = field == "doi"
    unik = sorted({v for v in nilai if v})
    total = (len(unik) + batch - 1) // batch
    for i in range(0, len(unik), batch):
        bagian = unik[i : i + batch]
        filter_value = f"{field}:" + "|".join(bagian)
        cache_key = f"{label}|{filter_value}"
        data = cache_get(cache_key)
        if data is None:
            data = http_get(
                session,
                {
                    "filter": filter_value,
                    "select": "id,doi,display_name,publication_year,authorships,primary_location,cited_by_count,referenced_works",
                    "per-page": 200,
                    "mailto": email,
                },
                f"{label} {i // batch + 1}/{total}",
            )
            if data is None:
                continue
            cache_put(cache_key, data)
        for w in data.get("results", []):
            k = norm_doi(w.get("doi")) if pakai_doi else id_work(w.get("id"))
            if k:
                hasil[k] = w
        if (i // batch + 1) % 10 == 0 or i + batch >= len(unik):
            log(f"  {label}: {min(i + batch, len(unik))}/{len(unik)}")
    return hasil


def klaster(ids, edges):
    g = Graph()
    g.add_nodes_from(ids)
    for e in edges:
        a, b = e["source"], e["target"]
        if a != b:
            g.add_edge(a, b, weight=max(1, e.get("weight", 1)))
    hasil = {}
    if not g:
        return hasil
    for i, kom in enumerate(louvain_communities(g, weight="weight", seed=42)):
        for n in kom:
            hasil[n] = i
    return hasil


def node_graf(ids, label, judul, bobot, warna, kelompok=None, maks=None):
    skor_maks = max(maks or 1, 1)
    nodes = []
    for nid in ids:
        nilai = bobot.get(nid, 0)
        nodes.append(
            {
                "id": str(nid),
                "label": potong(label.get(nid, str(nid)), 34),
                "title": judul.get(nid, label.get(nid, str(nid))),
                "size": 6 + 18 * (nilai / skor_maks) ** 0.5,
                "color": warna.get(nid, "#60a5fa") if isinstance(warna, dict) else warna,
                "cluster": (kelompok or {}).get(nid, 0),
                "value": int(nilai),
            }
        )
    return nodes


def edge_graf(counts, label_a=None, label_b=None):
    edges = []
    for (a, b), w in counts.items():
        if a == b:
            continue
        e = {"source": str(a), "target": str(b), "weight": int(w)}
        if label_a:
            e["label_a"] = label_a.get(a, str(a))
        if label_b:
            e["label_b"] = label_b.get(b, str(b))
        edges.append(e)
    edges.sort(key=lambda x: -x["weight"])
    return edges


def tulis_json(nama, data):
    path = TUJUAN / nama
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log(f"  -> {nama} ({path.stat().st_size // 1024} KB)")


def main():
    ap = argparse.ArgumentParser(description="Bangun data analisis ko-sitasi dari hasil_slrl")
    ap.add_argument("--email", default=EMAIL)
    ap.add_argument("--min-weight", type=int, default=2)
    ap.add_argument("--batch", type=int, default=100)
    ap.add_argument("--batch-meta", type=int, default=100)
    ap.add_argument("--maks-ref-sitasi", type=int, default=120)
    args = ap.parse_args()

    TUJUAN.mkdir(parents=True, exist_ok=True)
    baris = baca_paper(SUMBER)
    log(f"Membaca {len(baris)} baris dari {SUMBER.name}")

    paper = []
    for b in baris:
        doi = norm_doi(b.get("doi"))
        if not doi:
            continue
        paper.append(
            {
                "doi": doi,
                "judul": potong(b.get("title"), 150),
                "penulis": potong((b.get("authors") or "").split(";")[0], 60),
                "tahun": b.get("year") or "",
                "jurnal": (b.get("journal") or "").strip(),
            }
        )
    log(f"{len(paper)} paper punya DOI")

    session = requests.Session()
    session.headers.update({"User-Agent": f"slr-kositasi/1.0 (mailto:{args.email})"})

    log("Mengambil daftar referensi dari OpenAlex...")
    works = ambil_kerja(
        session, "doi", [p["doi"] for p in paper], "doi", args.email, args.batch, "referensi"
    )
    log(f"{len(works)} work korpus teresolusi")

    referensi = defaultdict(set)
    refs_per_paper = []
    untuk_paper = {}
    for p in paper:
        w = works.get(p["doi"])
        if not w:
            continue
        p["work_id"] = id_work(w.get("id"))
        ids = {id_work(u) for u in w.get("referenced_works", []) if id_work(u)}
        p["referensi"] = ids
        p["jurnal_oa"] = jurnal_work(w) or p["jurnal"]
        p["sitasi"] = int(w.get("cited_by_count") or 0)
        untuk_paper[p["work_id"]] = p
        refs_per_paper.append((p["doi"], sorted(ids)))
        for wid in ids:
            referensi[wid].add(p["doi"])

    kandidat = {wid for wid, citers in referensi.items() if len(citers) >= args.min_weight}
    log(f"{len(referensi)} work unik, {len(kandidat)} dikutip >= {args.min_weight}x")

    semua_id = set(referensi) | set(untuk_paper)
    log(f"Mengambil metadata {len(semua_id)} work...")
    meta = ambil_kerja(
        session, "ids", sorted(semua_id), "openalex_id", args.email, args.batch_meta, "metadata"
    )
    for wid, w in works.items():
        meta.setdefault(wid, w)

    label = {}
    judul = {}
    jurnal = {}
    frek = {}
    sitasi = {}
    for wid in semua_id:
        w = meta.get(wid, {})
        label[wid] = label_work(w, wid)
        judul[wid] = w.get("display_name") or wid
        jurnal[wid] = jurnal_work(w)
        frek[wid] = len(referensi.get(wid, ()))
        sitasi[wid] = int(w.get("cited_by_count") or 0)

    paper_label = {p["doi"]: f"{p['penulis']} ({p['tahun']})" if p["penulis"] else p["doi"] for p in paper}
    paper_judul = {p["doi"]: p["judul"] for p in paper}
    for wid, p in untuk_paper.items():
        label[wid] = paper_label[p["doi"]]
        judul[wid] = paper_judul[p["doi"]]

    log("Menghitung pasangan ko-sitasi...")
    pasangan_ref = Counter()
    for p in paper:
        ids = sorted(p.get("referensi", set()) & kandidat)
        for a, b in combinations(ids, 2):
            pasangan_ref[(a, b)] += 1

    pasangan_jurnal = Counter()
    jurnal_paper = defaultdict(set)
    for wid in kandidat:
        j = jurnal.get(wid, "")
        if not j:
            continue
        for doi in referensi[wid]:
            jurnal_paper[j].add(doi)
    for p in paper:
        ids = sorted({jurnal.get(wid, "") for wid in (p.get("referensi", set()) & kandidat)} - {""})
        for a, b in combinations(ids, 2):
            pasangan_jurnal[(a, b)] += 1

    peringkat_jurnal = {}
    for j, doi_set in jurnal_paper.items():
        bobot = 0
        derajat = 0
        pasangan = 0
        for (a, b), w in pasangan_jurnal.items():
            if a == j or b == j:
                bobot += w
                derajat += 1
                pasangan += 1
        peringkat_jurnal[j] = {
            "jurnal": j,
            "total_bobot": bobot,
            "derajat": derajat,
            "jumlah_pasangan": pasangan,
            "jumlah_paper_sumber": len(doi_set),
        }

    log("Menghitung jaringan sitasi...")
    doi_ke_wid = {p["doi"]: p.get("work_id", "") for p in paper if p.get("work_id")}
    wid_ke_doi = {v: k for k, v in doi_ke_wid.items()}
    sitasi_edges = Counter()
    ref_sitasi = Counter()
    for p in paper:
        citing = p["doi"]
        for wid in p.get("referensi", ()):
            if wid in wid_ke_doi:
                sitasi_edges[(citing, wid_ke_doi[wid])] += 1
            elif frek.get(wid, 0) >= args.min_weight:
                ref_sitasi[wid] += 1
    ref_sitasi_teratas = [wid for wid, _ in sorted(ref_sitasi.items(), key=lambda kv: (-kv[1], kv[0]))[: args.maks_ref_sitasi]]
    ref_sitasi_set = set(ref_sitasi_teratas)

    log("Menghitung kopling bibliografi...")
    kopling = Counter()
    paper_aktif = [p for p in paper if p.get("referensi")]
    for p, q in combinations(paper_aktif, 2):
        bersama = len(p["referensi"] & q["referensi"])
        if bersama >= args.min_weight:
            kopling[(p["doi"], q["doi"])] = bersama

    log("Membentuk klaster Louvain...")
    ids_ref = sorted(kandidat)
    ids_jurnal = sorted(jurnal_paper)
    ids_paper = sorted(p["doi"] for p in paper_aktif)

    e_ref = edge_graf(pasangan_ref)
    e_jurnal = edge_graf(pasangan_jurnal)
    e_paper = edge_graf(kopling)
    e_sitasi = [
        {"source": str(a), "target": str(b), "weight": int(w)}
        for (a, b), w in sorted(sitasi_edges.items(), key=lambda kv: -kv[1])
    ]
    e_kopling = edge_graf(kopling)

    c_ref = klaster(ids_ref, e_ref)
    c_jurnal = klaster(ids_jurnal, e_jurnal)
    c_paper = klaster(ids_paper, e_paper)
    c_kopling = klaster(ids_paper, e_kopling)

    bobot_ref = Counter()
    for (a, b), w in pasangan_ref.items():
        bobot_ref[a] += w
        bobot_ref[b] += w
    bobot_jurnal = Counter()
    for (a, b), w in pasangan_jurnal.items():
        bobot_jurnal[a] += w
        bobot_jurnal[b] += w
    bobot_paper = Counter()
    for (a, b), w in kopling.items():
        bobot_paper[a] += w
        bobot_paper[b] += w

    warna_ref = {wid: "#a78bfa" for wid in ids_ref}
    warna_paper = {d: "#22d3ee" for d in ids_paper}
    warna_jurnal = {j: "#34d399" for j in ids_jurnal}

    log("Menulis JSON...")
    tulis_json(
        "peta_referensi.json",
        {
            "nodes": node_graf(ids_ref, label, judul, bobot_ref, warna_ref, c_ref, max(bobot_ref.values(), default=1)),
            "edges": e_ref,
        },
    )
    tulis_json(
        "peta_jurnal.json",
        {
            "nodes": node_graf(ids_jurnal, {j: j for j in ids_jurnal}, {j: j for j in ids_jurnal}, bobot_jurnal, warna_jurnal, c_jurnal, max(bobot_jurnal.values(), default=1)),
            "edges": e_jurnal,
        },
    )
    tulis_json(
        "peta_paper.json",
        {
            "nodes": node_graf(ids_paper, paper_label, paper_judul, bobot_paper, warna_paper, c_paper, max(bobot_paper.values(), default=1)),
            "edges": e_paper,
        },
    )

    sitasi_nodes = []
    untuk_sitasi = sorted(set(ids_paper) | ref_sitasi_set)
    for nid in untuk_sitasi:
        if nid in wid_ke_doi:
            p = untuk_paper[nid]
            sitasi_nodes.append(
                {
                    "id": str(nid),
                    "label": potong(paper_label[p["doi"]], 28),
                    "title": paper_judul[p["doi"]],
                    "size": 10 + 8 * min(1, frek.get(nid, 0) / max(1, max(frek.values(), default=1))),
                    "color": "#60a5fa",
                    "jenis": "paper",
                    "cluster": 0,
                    "value": frek.get(nid, 0),
                }
            )
        else:
            sitasi_nodes.append(
                {
                    "id": str(nid),
                    "label": potong(label.get(nid, nid), 28),
                    "title": judul.get(nid, nid),
                    "size": 7 + 6 * min(1, ref_sitasi.get(nid, 0) / max(1, max(ref_sitasi.values(), default=1))),
                    "color": "#fb923c",
                    "jenis": "referensi",
                    "cluster": 1,
                    "value": ref_sitasi.get(nid, 0),
                }
            )
    tulis_json("sitasi.json", {"nodes": sitasi_nodes, "edges": e_sitasi})

    kopling_nodes = node_graf(
        ids_paper, paper_label, paper_judul, bobot_paper, {d: "#22d3ee" for d in ids_paper}, c_kopling, max(bobot_paper.values(), default=1)
    )
    for n in kopling_nodes:
        n["color"] = ["#22d3ee", "#a78bfa", "#fb923c", "#34d399", "#f472b6", "#fbbf24"][n["cluster"] % 6]
    tulis_json("kopling.json", {"nodes": kopling_nodes, "edges": e_kopling})

    tabel_ref = []
    for (a, b), w in sorted(pasangan_ref.items(), key=lambda kv: (-kv[1], kv[0]))[:500]:
        fa = max(1, frek.get(a, 0))
        fb = max(1, frek.get(b, 0))
        tabel_ref.append(
            {
                "label_a": label.get(a, a),
                "judul_a": judul.get(a, a),
                "label_b": label.get(b, b),
                "judul_b": judul.get(b, b),
                "bobot": int(w),
                "cosine": round(w / math.sqrt(fa * fb), 4),
            }
        )
    tulis_json("tabel_referensi.json", tabel_ref)

    tabel_jurnal = []
    for i, ((a, b), w) in enumerate(sorted(pasangan_jurnal.items(), key=lambda kv: (-kv[1], kv[0]))[:500], 1):
        tabel_jurnal.append({"peringkat": i, "jurnal_a": a, "jurnal_b": b, "bobot": int(w)})
    tulis_json("tabel_jurnal.json", tabel_jurnal)

    top_refs = [
        {"label": label.get(wid, wid), "jumlah": frek[wid]}
        for wid in sorted(frek, key=lambda w: (-frek[w], w))[:20]
        if frek[wid] > 0
    ]
    top_pairs = [
        {"label": f"{label.get(a, a)} + {label.get(b, b)}", "jumlah": w}
        for (a, b), w in sorted(pasangan_ref.items(), key=lambda kv: -kv[1])[:20]
    ]
    top_jurnal = [
        {"jurnal": j, "total": d["total_bobot"]}
        for j, d in sorted(peringkat_jurnal.items(), key=lambda kv: -kv[1]["total_bobot"])[:15]
    ]

    densitas = 0.0
    if len(ids_jurnal) > 1:
        densitas = round(len(e_jurnal) / (len(ids_jurnal) * (len(ids_jurnal) - 1) / 2), 5)
    rata_bobot = round(sum(d["total_bobot"] for d in peringkat_jurnal.values()) / max(1, len(peringkat_jurnal)), 2)
    jurnal_tertinggi = top_jurnal[0]["jurnal"] if top_jurnal else "-"
    bobot_tertinggi = top_jurnal[0]["total"] if top_jurnal else 0

    status = {
        "waktu": dt.datetime.now().isoformat(timespec="seconds"),
        "paper": len(paper),
        "paper_teresolusi": len(works),
        "paper_berdaftar_referensi": sum(1 for p in paper if p.get("referensi")),
        "referensi": sum(len(p.get("referensi", ())) for p in paper),
        "work_unik": len(referensi),
        "work_kositasi": len(kandidat),
        "edge_paper": len(e_ref),
        "edge_jurnal": len(e_jurnal),
        "jurnal": len(ids_jurnal),
        "edge_sitasi": len(e_sitasi),
        "edge_kopling": len(e_kopling),
        "jurnal_tertinggi": jurnal_tertinggi,
        "bobot_tertinggi": bobot_tertinggi,
        "densitas_jurnal": densitas,
        "rata_bobot_jurnal": rata_bobot,
        "min_weight": args.min_weight,
    }
    tulis_json("summary.json", {"status": status, "top_refs": top_refs, "top_pairs": top_pairs, "top_jurnal": top_jurnal})
    log("Selesai.")


if __name__ == "__main__":
    main()
