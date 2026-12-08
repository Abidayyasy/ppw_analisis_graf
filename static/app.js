const WARNA = ["#a78bfa", "#22d3ee", "#fb923c", "#34d399", "#f472b6", "#fbbf24", "#818cf8", "#f87171"];
const simpan = {};

const keadaan = {
  peta: { mode: "jurnal", min: 2, label: true, cari: "", data: null, pilih: null },
  sitasi: { intra: true, label: true, cari: "", data: null, pilih: null },
  kopling: { min: 2, label: false, cari: "", data: null, pilih: null },
  tabel: { mode: "referensi", cari: "", urut: "bobot", arah: -1, data: { ref: [], jurnal: [] } },
};

const el = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => Number(n || 0).toLocaleString("id-ID");
const desimal = (n) => Number(n || 0).toFixed(4);

async function muat(nama) {
  if (!simpan[nama]) simpan[nama] = fetch(BASE + "/data/" + nama).then((r) => {
    if (!r.ok) throw new Error("Gagal memuat " + nama);
    return r.json();
  });
  return simpan[nama];
}

function pesan(teks, jenis = "danger") {
  el("pesan-global").innerHTML = '<div class="alert alert-' + jenis + ' mt-3 mb-0">' + esc(teks) + "</div>";
}

function batang(items) {
  const maks = Math.max(1, ...items.map((x) => x.jumlah));
  return items.map((x) => {
    const lebar = Math.max(2, (x.jumlah / maks) * 100).toFixed(1);
    return '<div class="bar-item"><div class="bar-label" title="' + esc(x.label) + '">' + esc(x.label) +
      '</div><div class="bar-track"><div class="bar-fill" style="width:' + lebar + '%"></div></div>' +
      '<div class="bar-nilai">' + fmt(x.jumlah) + "</div></div>";
  }).join("");
}

async function initRingkasan() {
  try {
    const d = await muat("summary.json");
    const s = d.status;
    el("subtitle").textContent = fmt(s.paper) + " paper hasil kueri · referensi dari OpenAlex · dibuat " + s.waktu;
    el("status-dot").classList.add("ok");
    el("status-teks").textContent = "Data siap · " + fmt(s.paper) + " paper";
    const metrik = [
      [fmt(s.paper_berdaftar_referensi) + " / " + fmt(s.paper), "paper dengan daftar referensi"],
      [fmt(s.referensi), "total sitasi keluar"],
      [fmt(s.work_unik), "referensi unik"],
      [fmt(s.work_kositasi), "referensi dikutip ≥ " + s.min_weight + "×"],
      [fmt(s.edge_paper), "pasangan ko-sitasi"],
      [fmt(s.edge_sitasi), "sitasi antar paper korpus"],
    ];
    el("metrics").innerHTML = metrik.map(([n, k], i) =>
      '<div class="col-6 col-lg-4 col-xl-2"><div class="metric"><div class="nilai">' + n +
      '</div><div class="keterangan">' + esc(k) + "</div></div></div>").join("");
    el("highlight").innerHTML = '<div class="judul">JURNAL DENGAN KO-SITASI TERTINGGI</div><div class="isi">' +
      esc(s.jurnal_tertinggi || "-") + '</div><div class="detail">Total bobot ' + fmt(s.bobot_tertinggi) +
      " · " + fmt(s.edge_jurnal) + " pasangan antar jurnal · " + fmt(s.jurnal) +
      " jurnal · densitas " + s.densitas_jurnal + " · rata-rata bobot " + s.rata_bobot_jurnal + "</div>";
    el("bar-refs").innerHTML = batang(d.top_refs);
    el("bar-pairs").innerHTML = batang(d.top_pairs);
  } catch (e) { pesan("Data belum tersedia. Klik “Perbarui data” lebih dulu. (" + e.message + ")"); }
}

function segmented(id, buttons, active, callback) {
  const root = el(id);
  root.innerHTML = '<div class="field"><div class="segmented" id="' + id + '-seg">' +
    buttons.map(([v, t]) => '<button type="button" data-mode="' + v + '"' + (v === active ? ' class="active"' : "") + ">" + t + "</button>").join("") +
    "</div></div>";
  root.querySelector(".segmented").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    root.querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b));
    callback(b.dataset.mode);
  });
}

function kontrolPeta() {
  const root = el("controls-peta");
  segmented("controls-peta", [["jurnal", "Jurnal"], ["referensi", "Referensi"], ["paper", "Paper"]], keadaan.peta.mode, (m) => {
    keadaan.peta.mode = m; keadaan.peta.pilih = null; keadaan.peta.data = null; gambarPeta();
  });
  root.insertAdjacentHTML("beforeend",
    '<div class="field"><span>Ko-sitasi minimum</span><input type="range" id="peta-min" min="1" max="10" value="' + keadaan.peta.min + '"><b id="peta-min-val">' + keadaan.peta.min + "</b>" +
    '<label><input type="checkbox" id="peta-label" checked> Label</label>' +
    '<input type="text" id="peta-cari" placeholder="Cari penulis / jurnal / judul…"></div>');
  el("peta-min").addEventListener("input", (e) => { keadaan.peta.min = +e.target.value; el("peta-min-val").textContent = e.target.value; gambarPeta(); });
  el("peta-label").addEventListener("change", (e) => { keadaan.peta.label = e.target.checked; gambarPeta(); });
  el("peta-cari").addEventListener("input", (e) => { keadaan.peta.cari = e.target.value.toLowerCase(); gambarPeta(); });
}

function kontrolSitasi() {
  const root = el("controls-sitasi");
  root.innerHTML =
    '<div class="field"><label><input type="checkbox" id="sitasi-intra" checked> Hanya sitasi antar paper korpus</label>' +
    '<label><input type="checkbox" id="sitasi-label" checked> Label</label>' +
    '<input type="text" id="sitasi-cari" placeholder="Cari judul / penulis…"></div>';
  el("sitasi-intra").addEventListener("change", (e) => { keadaan.sitasi.intra = e.target.checked; keadaan.sitasi.pilih = null; gambarSitasi(); });
  el("sitasi-label").addEventListener("change", (e) => { keadaan.sitasi.label = e.target.checked; gambarSitasi(); });
  el("sitasi-cari").addEventListener("input", (e) => { keadaan.sitasi.cari = e.target.value.toLowerCase(); gambarSitasi(); });
}

function kontrolKopling() {
  const root = el("controls-kopling");
  root.innerHTML =
    '<div class="field"><span>Referensi bersama minimum</span><input type="range" id="kopling-min" min="1" max="15" value="' + keadaan.kopling.min + '"><b id="kopling-min-val">' + keadaan.kopling.min + "</b>" +
    '<label><input type="checkbox" id="kopling-label"> Label</label>' +
    '<input type="text" id="kopling-cari" placeholder="Cari judul / penulis…"></div>';
  el("kopling-min").addEventListener("input", (e) => { keadaan.kopling.min = +e.target.value; el("kopling-min-val").textContent = e.target.value; gambarKopling(); });
  el("kopling-label").addEventListener("change", (e) => { keadaan.kopling.label = e.target.checked; gambarKopling(); });
  el("kopling-cari").addEventListener("input", (e) => { keadaan.kopling.cari = e.target.value.toLowerCase(); gambarKopling(); });
}

function susunGraf(data, opsi) {
  const { min = 1, cari = "", top = 130, intra = null } = opsi;
  let edges = (data.edges || []).filter((e) => e.weight >= min);
  if (intra === false) edges = edges.filter((e) => e.jenis !== "intra");
  let bobot = new Map();
  edges.forEach((e) => { bobot.set(e.source, (bobot.get(e.source) || 0) + e.weight); bobot.set(e.target, (bobot.get(e.target) || 0) + e.weight); });
  if (intra === false) {
    const semua = new Set((data.nodes || []).filter((n) => n.jenis === "paper").map((n) => n.id));
    edges = edges.filter((e) => semua.has(e.source) && semua.has(e.target));
  }
  bobot = new Map();
  edges.forEach((e) => { bobot.set(e.source, (bobot.get(e.source) || 0) + e.weight); bobot.set(e.target, (bobot.get(e.target) || 0) + e.weight); });
  let ids = [...bobot.keys()].sort((a, b) => bobot.get(b) - bobot.get(a)).slice(0, top);
  const nodes = (data.nodes || []).filter((n) => ids.includes(n.id));
  const idSet = new Set(ids);
  edges = edges.filter((e) => idSet.has(e.source) && idSet.has(e.target)).slice(0, 900);
  return { nodes, edges };
}

function layout(nodes, edges, lebar, tinggi) {
  const n = nodes.length;
  const pos = new Map();
  nodes.forEach((node, i) => {
    const a = (i / Math.max(1, n)) * Math.PI * 2;
    pos.set(node.id, { x: lebar / 2 + Math.cos(a) * lebar * 0.3, y: tinggi / 2 + Math.sin(a) * tinggi * 0.3, vx: 0, vy: 0 });
  });
  const link = edges.map((e) => [e.source, e.target, Math.min(4, Math.max(1, e.weight))]);
  const step = 230;
  for (let t = 0; t < step; t++) {
    const g = 1 - t / step * 0.75;
    for (let i = 0; i < n; i++) {
      const a = pos.get(nodes[i].id);
      for (let j = i + 1; j < n; j++) {
        const b = pos.get(nodes[j].id);
        let dx = b.x - a.x, dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) { dx = Math.random() - .5; dy = Math.random() - .5; d2 = 1; }
        const f = (1500 * g) / d2;
        const d = Math.sqrt(d2);
        a.vx -= (dx / d) * f; a.vy -= (dy / d) * f;
        b.vx += (dx / d) * f; b.vy += (dy / d) * f;
      }
    }
    for (const [s, t2, w] of link) {
      const a = pos.get(s), b = pos.get(t2);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const f = (d - 95) * 0.008 * w;
      a.vx += (dx / d) * f; a.vy += (dy / d) * f;
      b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
    }
    for (const node of nodes) {
      const p = pos.get(node.id);
      p.vx += (lebar / 2 - p.x) * 0.004;
      p.vy += (tinggi / 2 - p.y) * 0.004;
      p.vx *= 0.82; p.vy *= 0.82;
      p.x = Math.max(28, Math.min(lebar - 28, p.x + p.vx));
      p.y = Math.max(28, Math.min(tinggi - 28, p.y + p.vy));
    }
  }
  return pos;
}

function gambarGraf(id, data, opsi) {
  const wadah = el("graph-" + id);
  const lebar = wadah.clientWidth || 900, tinggi = wadah.clientHeight || 600;
  const { nodes, edges } = susunGraf(data, opsi);
  if (!nodes.length) {
    wadah.innerHTML = '<div class="d-grid h-100 place-items-center text-secondary">Tidak ada data yang memenuhi filter.</div>';
    if (opsi.info) el("info-" + id).innerHTML = "<h3>" + esc(opsi.judul || id) + "</h3><div class='info-teks'>" + opsi.info + "</div>";
    return;
  }
  const pos = layout(nodes, edges, lebar, tinggi);
  const skala = Math.max(1, ...nodes.map((n) => n.size || 8));
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${lebar} ${tinggi}`);
  const gEdges = document.createElementNS(NS, "g");
  const gNodes = document.createElementNS(NS, "g");
  svg.append(gEdges, gNodes);
  const peta = new Map();
  const cari = (opsi.cari || "").toLowerCase();

  edges.forEach((e) => {
    const a = pos.get(e.source), b = pos.get(e.target);
    if (!a || !b) return;
    const line = document.createElementNS(NS, "line");
    line.setAttribute("x1", a.x); line.setAttribute("y1", a.y);
    line.setAttribute("x2", b.x); line.setAttribute("y2", b.y);
    line.setAttribute("class", "edge");
    line.dataset.s = e.source;
    line.dataset.t = e.target;
    line.setAttribute("stroke-width", Math.min(4, 0.5 + e.weight / Math.max(1, skala)));
    if (e.jenis === "intra") line.setAttribute("stroke-dasharray", "4 3");
    const cocok = !cari || ((e.label_a || e.source) + " " + (e.label_b || e.target)).toLowerCase().includes(cari);
    if (!cocok) line.classList.add("faded");
    gEdges.appendChild(line);
    peta.set(e.source + "|" + e.target, line);
  });

  nodes.forEach((node) => {
    const p = pos.get(node.id);
    const warna = node.color || "#a78bfa";
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "node");
    const r = Math.max(5, (node.size || 8) * 0.7);
    const c = document.createElementNS(NS, "circle");
    c.setAttribute("cx", p.x); c.setAttribute("cy", p.y); c.setAttribute("r", r);
    c.setAttribute("fill", warna); c.setAttribute("fill-opacity", ".85");
    c.setAttribute("stroke", warna); c.setAttribute("stroke-opacity", ".3");
    g.appendChild(c);
    if (opsi.label) {
      const teks = document.createElementNS(NS, "text");
      teks.setAttribute("x", p.x + r + 4); teks.setAttribute("y", p.y + 3);
      teks.textContent = node.label || node.id;
      g.appendChild(teks);
    }
    const cocok = !cari || ((node.title || "") + " " + (node.label || "")).toLowerCase().includes(cari);
    if (!cocok) g.classList.add("faded");
    if (opsi.pilih === node.id) g.classList.add("pick");
    g.addEventListener("mouseenter", (ev) => tooltip(ev, node.title || node.label, node.value));
    g.addEventListener("mousemove", pindahTooltip);
    g.addEventListener("mouseleave", sembunyiTooltip);
    g.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const tetangga = new Set([node.id]);
      edges.forEach((e) => { if (e.source === node.id) tetangga.add(e.target); if (e.target === node.id) tetangga.add(e.source); });
      gNodes.querySelectorAll(".node").forEach((x, i) => x.classList.toggle("faded", !tetangga.has(nodes[i].id)));
      gEdges.querySelectorAll(".edge").forEach((line) => {
        const cocok2 = tetangga.has(line.dataset.s) && tetangga.has(line.dataset.t);
        line.classList.toggle("faded", !cocok2);
      });
      opsi.pilih = node.id;
      if (opsi.klik) opsi.klik(node, edges.filter((e) => e.source === node.id || e.target === node.id));
    });
    gNodes.appendChild(g);
    peta.set("n:" + node.id, { g, c, p, r });
  });

  wadah.innerHTML = "";
  wadah.appendChild(svg);

  let drag = null;
  svg.addEventListener("pointerdown", (ev) => {
    const target = ev.target.closest(".node");
    if (target) {
      const idx = [...gNodes.children].indexOf(target);
      drag = { node: nodes[idx], el: target };
      svg.setPointerCapture(ev.pointerId);
    }
  });
  svg.addEventListener("pointermove", (ev) => {
    if (!drag) return;
    const rect = svg.getBoundingClientRect();
    const x = (ev.clientX - rect.left) * (lebar / rect.width);
    const y = (ev.clientY - rect.top) * (tinggi / rect.height);
    const item = peta.get("n:" + drag.node.id);
    item.p.x = x; item.p.y = y;
    item.g.querySelector("circle").setAttribute("cx", x);
    item.g.querySelector("circle").setAttribute("cy", y);
    const teks = item.g.querySelector("text");
    if (teks) { teks.setAttribute("x", x + item.r + 4); teks.setAttribute("y", y + 3); }
    gEdges.querySelectorAll("line").forEach((line) => {
      if (line.dataset.s === drag.node.id) { line.setAttribute("x1", x); line.setAttribute("y1", y); }
      if (line.dataset.t === drag.node.id) { line.setAttribute("x2", x); line.setAttribute("y2", y); }
    });
  });
  svg.addEventListener("pointerup", () => { drag = null; });

  if (opsi.legend) el("legend-" + id).innerHTML = opsi.legend.map(([warna, teks]) =>
    "<span><i style='background:" + warna + "'></i>" + esc(teks) + "</span>").join("");
  if (opsi.info) el("info-" + id).innerHTML = "<h3>" + esc(opsi.judul || id) + "</h3><div class='info-teks'>" + opsi.info + "</div>" + (opsi.detail || "");
}

function tooltip(ev, teks, nilai) {
  const t = el("tooltip");
  t.innerHTML = "<strong>" + esc(teks) + "</strong>" + (nilai ? "Nilai: " + fmt(nilai) : "");
  t.style.display = "block";
  pindahTooltip(ev);
}
function pindahTooltip(ev) {
  const t = el("tooltip");
  t.style.left = Math.min(window.innerWidth - 340, ev.clientX + 14) + "px";
  t.style.top = Math.min(window.innerHeight - 80, ev.clientY + 14) + "px";
}
function sembunyiTooltip() { el("tooltip").style.display = "none"; }

const infoPeta = {
  jurnal: "Simpul = jurnal dari referensi yang dikutip. Ukuran = akumulasi ko-sitasi. Ketebalan garis = jumlah paper korpus yang mengutip kedua jurnal. Warna = klaster.",
  referensi: "Simpul = referensi yang dikutip minimal 2 paper korpus. Ukuran = jumlah paper pengutip. Warna = klaster. Klik untuk melihat pasangannya.",
  paper: "Simpul = paper hasil kueri. Dua paper terhubung jika mengutip referensi yang sama. Ukuran = jumlah referensi bersama. Warna = klaster.",
};

async function gambarPeta() {
  const k = keadaan.peta;
  const nama = k.mode === "jurnal" ? "peta_jurnal.json" : k.mode === "referensi" ? "peta_referensi.json" : "peta_paper.json";
  try {
    if (!k.data || k.mode !== (k._mode || "")) { k.data = await muat(nama); k._mode = k.mode; }
    gambarGraf("peta", k.data, {
      min: k.min, cari: k.cari, label: k.label, pilih: k.pilih, judul: "Peta ko-sitasi",
      info: infoPeta[k.mode], legend: [["#34d399", "Jurnal"], ["#a78bfa", "Referensi"], ["#22d3ee", "Paper"]],
    });
  } catch (e) { pesan("Gagal memuat peta: " + e.message); }
}

async function gambarSitasi() {
  const k = keadaan.sitasi;
  try {
    if (!k.data) k.data = await muat("sitasi.json");
    gambarGraf("sitasi", k.data, {
      min: 1, cari: k.cari, label: k.label, intra: k.intra, top: 160, judul: "Jaringan sitasi",
      info: "Simpul biru = paper hasil kueri. Simpul oranye = referensi yang dikutip ≥ 2 paper korpus. Garis = arah sitasi. Klik paper untuk melihat yang dikutipnya.",
      legend: [["#60a5fa", "Paper korpus"], ["#fb923c", "Referensi"]],
    });
  } catch (e) { pesan("Gagal memuat jaringan sitasi: " + e.message); }
}

async function gambarKopling() {
  const k = keadaan.kopling;
  try {
    if (!k.data) k.data = await muat("kopling.json");
    gambarGraf("kopling", k.data, {
      min: k.min, cari: k.cari, label: k.label, judul: "Kopling bibliografi",
      info: "Dua paper terhubung jika mengutip referensi yang sama. Ketebalan garis = jumlah referensi bersama. Warna = klaster (Louvain).",
      legend: [["#22d3ee", "Paper"], ["#a78bfa", "Klaster A"], ["#fb923c", "Klaster B"], ["#34d399", "Klaster C"]],
    });
  } catch (e) { pesan("Gagal memuat kopling: " + e.message); }
}

async function initTabel() {
  try {
    keadaan.tabel.data.ref = await muat("tabel_referensi.json");
    keadaan.tabel.data.jurnal = await muat("tabel_jurnal.json");
    const root = el("controls-tabel");
    segmented("controls-tabel", [["referensi", "Pasangan referensi"], ["jurnal", "Pasangan jurnal"]], keadaan.tabel.mode, (m) => {
      keadaan.tabel.mode = m; keadaan.tabel.urut = "bobot"; keadaan.tabel.arah = -1; tampilTabel();
    });
    root.insertAdjacentHTML("beforeend", '<div class="field"><input type="text" id="tabel-cari" placeholder="Saring…"></div>');
    el("tabel-cari").addEventListener("input", (e) => { keadaan.tabel.cari = e.target.value.toLowerCase(); tampilTabel(); });
    el("unduh-tabel").addEventListener("click", () => { window.location.href = BASE + "/api/unduh/" + keadaan.tabel.mode; });
    el("kepala-tabel").addEventListener("click", (e) => {
      const th = e.target.closest("th");
      if (!th || !th.dataset.kunci) return;
      if (keadaan.tabel.urut === th.dataset.kunci) keadaan.tabel.arah *= -1;
      else { keadaan.tabel.urut = th.dataset.kunci; keadaan.tabel.arah = -1; }
      tampilTabel();
    });
    tampilTabel();
  } catch (e) { pesan("Gagal memuat tabel: " + e.message); }
}

function dataTabel() {
  const k = keadaan.tabel;
  const sumber = k.mode === "referensi" ? k.data.ref : k.data.jurnal;
  let baris = sumber.filter((r) => !k.cari || Object.values(r).join(" ").toLowerCase().includes(k.cari));
  const kunci = k.urut;
  return baris.sort((a, b) => {
    const x = a[kunci], y = b[kunci];
    if (typeof x === "number" && typeof y === "number") return (x - y) * k.arah;
    return String(x).localeCompare(String(y), "id") * k.arah;
  });
}

function tampilTabel() {
  const k = keadaan.tabel;
  const ref = k.mode === "referensi";
  el("judul-tabel").textContent = ref ? "Pasangan kositasi referensi" : "Pasangan kositasi antar jurnal";
  el("keterangan-tabel").textContent = ref
    ? "500 pasangan teratas. Cosine = kositasi / √(frekuensi A × frekuensi B). Klik judul kolom untuk mengurutkan."
    : "Pasangan jurnal diurutkan dari ko-sitasi terbesar. Klik judul kolom untuk mengurutkan.";
  const kolom = ref
    ? [["#", ""], ["Referensi A", "label_a"], ["Referensi B", "label_b"], ["Ko-sitasi", "bobot"], ["Cosine", "cosine"]]
    : [["#", "peringkat"], ["Jurnal A", "jurnal_a"], ["Jurnal B", "jurnal_b"], ["Ko-sitasi", "bobot"]];
  el("kepala-tabel").innerHTML = "<tr>" + kolom.map(([n, kk]) => "<th data-kunci='" + kk + "'>" + n +
    (kk === k.urut ? (k.arah === -1 ? " ↓" : " ↑") : "") + "</th>").join("") + "</tr>";
  const baris = dataTabel().slice(0, 500);
  const maks = Math.max(1, ...baris.map((r) => r.bobot || 0));
  el("isi-tabel").innerHTML = baris.map((r, i) => {
    if (ref) {
      return "<tr><td class='angka'>" + (i + 1) + "</td>" +
        "<td><div class='nama'>" + esc(r.label_a) + "</div><div class='judul-kecil'>" + esc(r.judul_a) + "</div></td>" +
        "<td><div class='nama'>" + esc(r.label_b) + "</div><div class='judul-kecil'>" + esc(r.judul_b) + "</div></td>" +
        "<td><div>" + fmt(r.bobot) + "</div><div class='mini-bar' style='width:" + Math.max(4, (r.bobot / maks) * 90).toFixed(1) + "px'></div></td>" +
        "<td class='cos'>" + desimal(r.cosine) + "</td></tr>";
    }
    return "<tr><td class='angka'>" + (r.peringkat || i + 1) + "</td><td>" + esc(r.jurnal_a) + "</td><td>" + esc(r.jurnal_b) + "</td>" +
      "<td><div>" + fmt(r.bobot) + "</div><div class='mini-bar' style='width:" + Math.max(4, (r.bobot / maks) * 90).toFixed(1) + "px'></div></td></tr>";
  }).join("") || "<tr><td colspan='5' class='text-secondary'>Tidak ada baris yang cocok.</td></tr>";
}

el("menu").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-panel]");
  if (!b) return;
  document.querySelectorAll("#menu .nav-link").forEach((x) => x.classList.toggle("active", x === b));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + b.dataset.panel));
  const judul = { ringkasan: "Ringkasan Ko-Sitasi", peta: "Peta Ko-Sitasi", sitasi: "Jaringan Sitasi", kopling: "Kopling Bibliografi", tabel: "Tabel Pasangan" };
  el("judul-halaman").textContent = judul[b.dataset.panel];
  if (b.dataset.panel === "peta") gambarPeta();
  if (b.dataset.panel === "sitasi") gambarSitasi();
  if (b.dataset.panel === "kopling") gambarKopling();
});

el("tombol-build").addEventListener("click", async () => {
  const tombol = el("tombol-build");
  tombol.disabled = true; tombol.textContent = "Memproses…";
  pesan("Mengambil referensi dan menghitung ulang. Ini bisa memakan beberapa menit.", "success");
  try {
    const fd = new FormData();
    fd.append("email", el("email-openalex").value);
    const r = await fetch(BASE + "/api/build", { method: "POST", body: fd });
    const d = await r.json();
    if (!d.ok) throw new Error(d.error || "Gagal membangun data");
    Object.keys(simpan).forEach((k) => delete simpan[k]);
    pesan("Data berhasil diperbarui. Memuat ulang…", "success");
    setTimeout(() => location.reload(), 700);
  } catch (e) { pesan("Gagal: " + e.message); tombol.disabled = false; tombol.textContent = "Perbarui data"; }
});

window.addEventListener("resize", () => {
  if (el("panel-peta").classList.contains("active")) gambarPeta();
  if (el("panel-sitasi").classList.contains("active")) gambarSitasi();
  if (el("panel-kopling").classList.contains("active")) gambarKopling();
});

kontrolPeta();
kontrolSitasi();
kontrolKopling();
initRingkasan();
initTabel();
