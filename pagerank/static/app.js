const NS = "http://www.w3.org/2000/svg";
const W = 1200;
const H = 700;
let hasil = null;
let posisi = {};
let edgeElems = [];
let nodeElems = {};
let dragId = null;

function el(id) { return document.getElementById(id); }
function esc(s) {
  return String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
function pesan(teks, kind) {
  el("pesan").innerHTML = `<div class="alert alert-${kind} py-2 px-3 mt-3 mb-0">${esc(teks)}</div>`;
}
function warna(pr) {
  if (pr >= 0.1) return "#EF4444";
  if (pr >= 0.05) return "#F59E0B";
  return "#3B82F6";
}

el("damping").addEventListener("input", e => {
  el("damping-nilai").textContent = Number(e.target.value).toFixed(2);
});

function renderRingkasan() {
  const s = hasil.summary;
  const items = [
    ["Halaman Dikunjungi", s.halaman],
    ["Total Node", s.node],
    ["Total Edge", s.edge]
  ];
  el("metrics").innerHTML = items.map(([label, value]) =>
    `<div class="col-md-4"><div class="metric"><div class="metric-label">${label}</div><div class="metric-value">${esc(value)}</div></div></div>`
  ).join("");

  const gagal = Object.entries(hasil.fail_reasons || {}).map(([k, v]) => `${k} × ${v}`).join(", ");
  const depth = Object.entries(hasil.nodes_per_depth || {}).map(([d, n]) => `depth ${d}: ${n}`).join(" · ");
  el("info-tambahan").textContent =
    `Durasi: ${s.durasi} detik · Gagal: ${s.gagal}${gagal ? " (" + gagal + ")" : ""} · Kedalaman maks: ${s.kedalaman_maks} · Node per kedalaman: ${depth || "-"}`;
}

function renderTabel() {
  el("isi-top10").innerHTML = hasil.top10.map(b => `
    <tr><td>${b.rank}</td><td>${esc(b.url)}</td><td class="skor">${b.skor.toFixed(6)}</td>
    <td>${b.in}</td><td>${b.out}</td></tr>`).join("");

  el("isi-crawling").innerHTML = hasil.results.map(b => `
    <tr><td>${esc(b.URL)}</td><td>${esc(b.Title)}</td><td>${b.Depth}</td><td>${b["Total Links"]}</td><td>${esc(b.Status)}</td></tr>`).join("");

  el("isi-edges").innerHTML = hasil.edges.map(b => `
    <tr><td>${esc(b.source)}</td><td>${esc(b.target)}</td></tr>`).join("");

  [["ranking", "unduh-ranking"], ["crawling", "unduh-crawling"], ["edges", "unduh-edges"]].forEach(([jenis, id]) => {
    el(id).href = BASE + "/api/unduh/" + jenis;
  });
}

function updatePosisi() {
  edgeElems.forEach(e => {
    const s = posisi[e.dataset.s];
    const t = posisi[e.dataset.t];
    if (!s || !t) return;
    e.setAttribute("x1", s.x);
    e.setAttribute("y1", s.y);
    e.setAttribute("x2", t.x);
    e.setAttribute("y2", t.y);
  });
  Object.entries(nodeElems).forEach(([id, g]) => {
    const p = posisi[id];
    if (p) g.setAttribute("transform", `translate(${p.x},${p.y})`);
  });
}

function drawGraph() {
  const svg = el("graf");
  svg.innerHTML = "";
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const nodes = hasil.graph.nodes;
  const links = hasil.graph.links;
  if (!nodes.length) {
    svg.innerHTML = '<p class="st-empty">Tidak ada node untuk ditampilkan.</p>';
    return;
  }

  posisi = {};
  nodeElems = {};
  edgeElems = [];
  const groups = {};
  nodes.forEach(n => { (groups[n.depth] = groups[n.depth] || []).push(n); });
  Object.keys(groups).sort((a, b) => a - b).forEach((d, gi) => {
    const arr = groups[d];
    const r = 80 + Number(d) * 115;
    arr.forEach((n, i) => {
      const a = (i / arr.length) * Math.PI * 2 - Math.PI / 2 + gi * 0.35;
      posisi[n.id] = { x: W / 2 + Math.cos(a) * r, y: H / 2 + Math.sin(a) * r };
    });
  });

  const gEdges = document.createElementNS(NS, "g");
  links.forEach(l => {
    const line = document.createElementNS(NS, "line");
    line.setAttribute("class", "edge");
    line.dataset.s = l.source;
    line.dataset.t = l.target;
    gEdges.appendChild(line);
    edgeElems.push(line);
  });
  svg.appendChild(gEdges);

  const gNodes = document.createElementNS(NS, "g");
  nodes.forEach(n => {
    const g = document.createElementNS(NS, "g");
    const r = 7 + Math.min(n.pr * 1500, 30);
    const c = document.createElementNS(NS, "circle");
    c.setAttribute("r", r);
    c.setAttribute("fill", warna(n.pr));
    c.setAttribute("class", "node");
    c.dataset.id = n.id;
    const title = document.createElementNS(NS, "title");
    title.textContent = `${n.id}\nPageRank: ${n.pr.toFixed(6)}`;
    c.appendChild(title);
    const label = document.createElementNS(NS, "text");
    label.setAttribute("class", "label");
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("y", r + 13);
    label.textContent = n.label;
    g.appendChild(c);
    g.appendChild(label);
    gNodes.appendChild(g);
    nodeElems[n.id] = g;
  });
  svg.appendChild(gNodes);
  updatePosisi();
}

el("graf").addEventListener("pointerdown", ev => {
  const c = ev.target.closest(".node");
  if (!c) return;
  dragId = c.dataset.id;
  el("graf").setPointerCapture(ev.pointerId);
  ev.preventDefault();
});
el("graf").addEventListener("pointermove", ev => {
  if (!dragId) return;
  const rect = el("graf").getBoundingClientRect();
  posisi[dragId] = {
    x: (ev.clientX - rect.left) / rect.width * W,
    y: (ev.clientY - rect.top) / rect.height * H
  };
  updatePosisi();
});
el("graf").addEventListener("pointerup", () => { dragId = null; });
el("graf").addEventListener("click", ev => {
  const c = ev.target.closest(".node");
  if (c) tampilDetail(c.dataset.id);
});

function daftar(links, empty) {
  return links.length ? `<ul>${links.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">${empty}</p>`;
}

function tampilDetail(id) {
  const n = hasil.graph.nodes.find(x => x.id === id);
  if (!n) return;
  const masuk = hasil.graph.links.filter(l => l.target === id).map(l => l.source);
  const keluar = hasil.graph.links.filter(l => l.source === id).map(l => l.target);
  const box = el("detail-node");
  box.hidden = false;
  box.innerHTML = `
    <h3>Detail Node</h3>
    <p class="st-caption mb-1"><strong>URL:</strong></p>
    <div class="url-code">${esc(n.id)}</div>
    <p class="st-caption mb-1 mt-3"><strong>Judul Halaman:</strong></p>
    <p class="mb-0">${esc(n.title)}</p>
    <div class="detail-grid">
      <div class="detail-item"><span>Link Masuk</span><strong>${n.in}</strong></div>
      <div class="detail-item"><span>Link Keluar</span><strong>${n.out}</strong></div>
      <div class="detail-item"><span>PageRank</span><strong>${n.pr.toFixed(6)}</strong></div>
    </div>
    <details class="st-expander" open>
      <summary>Link yang Masuk (${masuk.length})</summary>
      <div class="isi">${daftar(masuk, "Tidak ada link yang masuk.")}</div>
    </details>
    <details class="st-expander" open>
      <summary>Link yang Keluar (${keluar.length})</summary>
      <div class="isi">${daftar(keluar, "Tidak ada link yang keluar.")}</div>
    </details>`;
}

function render() {
  renderRingkasan();
  renderTabel();
  drawGraph();
  const box = el("detail-node");
  box.hidden = false;
  box.innerHTML = '<p class="st-caption">Pilih salah satu node pada graph untuk melihat detailnya.</p>';
}

async function muat() {
  try {
    const r = await fetch(BASE + "/data/hasil.json", { cache: "no-store" });
    if (!r.ok) return;
    hasil = await r.json();
    el("hasil").hidden = false;
    render();
  } catch (e) {
    pesan("Gagal memuat hasil: " + String(e), "danger");
  }
}

el("form-crawl").addEventListener("submit", async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const btn = el("tombol-jalankan");
  btn.disabled = true;
  btn.textContent = "Memproses…";
  try {
    const r = await fetch(BASE + "/api/analyze", { method: "POST", body: fd });
    const j = await r.json();
    if (!r.ok || !j.ok) {
      pesan(j.error || "Crawling gagal", "danger");
    } else {
      pesan("Crawling berhasil diselesaikan!", "success");
      await muat();
    }
  } catch (err) {
    pesan(String(err), "danger");
  }
  btn.disabled = false;
  btn.textContent = "Mulai Crawling";
});

muat();
