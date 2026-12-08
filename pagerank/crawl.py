import re
import time
from collections import Counter, deque
from urllib.parse import urljoin, urlparse, urldefrag

import networkx as nx
import requests
from bs4 import BeautifulSoup

SKIP_EXT = re.compile(
    r"\.(pdf|jpe?g|png|gif|svg|webp|zip|rar|docx?|xlsx?|pptx?|mp4|mp3|css|js|ico|xml|json)$",
    re.I,
)
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
    "Accept-Language": "id,en;q=0.8",
}


def normalize_url(url):
    url, _ = urldefrag(url.strip())
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.netloc:
        return None
    path = p.path.rstrip("/") or "/"
    return f"{p.scheme}://{p.netloc.lower()}{path}" + (f"?{p.query}" if p.query else "")


def host_of(url):
    return urlparse(url).netloc.lower().removeprefix("www.")


def allowed(url, domains):
    host = host_of(url)
    sama = any(host == d or host.endswith("." + d) for d in domains)
    return sama and not SKIP_EXT.search(urlparse(url).path)


def error_kind(e):
    pesan = str(e).lower()
    if "certificate" in pesan or "ssl" in pesan:
        return "ssl"
    if "timeout" in pesan or "timed out" in pesan:
        return "timeout"
    if "reset" in pesan or "forcibly closed" in pesan or "eof" in pesan:
        return "reset"
    return "koneksi gagal"


def pesan_error(kind, detail=""):
    tail = f" ({detail})" if detail else ""
    if kind == "ssl":
        return f"Sertifikat SSL situs tidak bisa diverifikasi.{tail}"
    if kind == "timeout":
        return f"Koneksi ke situs kehabisan waktu.{tail}"
    if kind == "reset":
        return f"Koneksi diputus oleh situs atau jaringan.{tail}"
    if kind.startswith("HTTP "):
        if kind in ("HTTP 401", "HTTP 403", "HTTP 429", "HTTP 503"):
            return f"Situs menolak akses crawler ({kind}). Coba situs lain."
        return f"Halaman awal mengembalikan {kind}."
    return f"Tidak bisa terhubung ke situs.{tail}"


def probe_seed(seed):
    try:
        r = requests.get(seed, headers=HEADERS, timeout=10)
    except Exception as e:
        raise RuntimeError(pesan_error(error_kind(e), str(e).replace("\n", " ")[:160])) from e
    if r.status_code >= 400:
        raise RuntimeError(pesan_error(f"HTTP {r.status_code}"))
    return r


def crawl_website(start_url, max_pages, max_depth, delay, timeout=10):
    seed = normalize_url(start_url)
    if not seed:
        raise ValueError("URL tidak valid")

    first = probe_seed(seed)
    domains = {host_of(seed), host_of(first.url)}

    graph = nx.DiGraph()
    kedalaman = {seed: 0}
    visited = set()
    queued = {seed}
    antrian = deque([(seed, 0)])
    hasil = []
    errs = Counter()
    mulai = time.time()

    session = requests.Session()
    session.headers.update(HEADERS)

    while antrian and len(kedalaman) < max_pages:
        current, depth = antrian.popleft()
        if current in visited:
            continue
        visited.add(current)

        try:
            response = session.get(current, timeout=timeout)
            status = response.status_code
            if status >= 400:
                errs[f"HTTP {status}"] += 1
                graph.add_node(current, title="-", depth=depth)
                hasil.append({"URL": current, "Title": "-", "Depth": depth,
                              "Total Links": 0, "Status": status})
                continue

            content_type = response.headers.get("Content-Type", "")
            if "text/html" not in content_type:
                graph.add_node(current, title="-", depth=depth)
                hasil.append({"URL": current, "Title": "-", "Depth": depth,
                              "Total Links": 0, "Status": status})
                continue

            soup = BeautifulSoup(response.content, "html.parser")
            title = soup.title.get_text(strip=True) if soup.title else current
            graph.add_node(current, title=title, depth=depth)

            links = set()
            for a in soup.find_all("a", href=True):
                link = normalize_url(urljoin(str(response.url), a["href"]))
                if link and link != current and allowed(link, domains):
                    links.add(link)

            for link in links:
                if link not in kedalaman and depth < max_depth and len(kedalaman) < max_pages:
                    kedalaman[link] = depth + 1
                    if link not in visited and link not in queued:
                        antrian.append((link, depth + 1))
                        queued.add(link)
                graph.add_node(link, title="-", depth=kedalaman.get(link, depth + 1))
                graph.add_edge(current, link)

            hasil.append({"URL": current, "Title": title, "Depth": depth,
                          "Total Links": len(links), "Status": status})
            if delay > 0:
                time.sleep(delay)

        except requests.RequestException as e:
            kind = error_kind(e)
            errs[kind] += 1
            graph.add_node(current, title="-", depth=depth)
            hasil.append({"URL": current, "Title": "-", "Depth": depth,
                          "Total Links": 0, "Status": f"Error: {kind}"})

    session.close()
    meta = {
        "seed": seed,
        "domains": sorted(domains),
        "elapsed": round(time.time() - mulai, 1),
        "errs": errs,
        "kedalaman": kedalaman,
        "truncated": len(kedalaman) >= max_pages and bool(antrian),
    }
    return graph, hasil, meta


def calculate_pagerank(graph, damping):
    if len(graph.nodes) == 0:
        return {}
    return nx.pagerank(graph, alpha=damping, max_iter=100, tol=1e-6)


def build_hasil(graph, hasil, meta, skor):
    nodes = []
    for node in graph.nodes:
        pr = skor.get(node, 0)
        data = graph.nodes[node]
        parsed = urlparse(node)
        label = (parsed.netloc + parsed.path)
        if len(label) > 25:
            label = label[:22] + "..."
        nodes.append({
            "id": node,
            "label": label,
            "title": data.get("title", "-"),
            "depth": data.get("depth", 0),
            "pr": pr,
            "in": graph.in_degree(node),
            "out": graph.out_degree(node),
        })

    links = [{"source": s, "target": t} for s, t in graph.edges]
    ranking = sorted(nodes, key=lambda n: n["pr"], reverse=True)[:10]
    top10 = [{
        "rank": i + 1,
        "url": n["id"],
        "skor": n["pr"],
        "depth": n["depth"],
        "in": n["in"],
        "out": n["out"],
    } for i, n in enumerate(ranking)]

    per_depth = Counter(n["depth"] for n in nodes)
    return {
        "ok": True,
        "seed": meta["seed"],
        "domains": meta["domains"],
        "summary": {
            "halaman": len(hasil),
            "node": graph.number_of_nodes(),
            "edge": graph.number_of_edges(),
            "durasi": meta["elapsed"],
            "gagal": sum(meta["errs"].values()),
            "kedalaman_maks": max(meta["kedalaman"].values()) if meta["kedalaman"] else 0,
        },
        "fail_reasons": dict(meta["errs"]),
        "nodes_per_depth": dict(sorted(per_depth.items())),
        "truncated": meta["truncated"],
        "top10": top10,
        "results": hasil,
        "edges": links,
        "graph": {"nodes": nodes, "links": links},
    }
