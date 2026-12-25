"use strict";

const MODULES = [
  { key: "ulke",  name: "Ülke ve Bölge",        symbol: "\u{1F30D}", desc: "Ülke, şehir, bölge tanıtımı", placeholder: "Örnek: Norveç veya Milano",
    fields: [
      { id: "Kapsam", label: "Kapsam", type: "select", options: ["Ülke", "Şehir / Bölge"] },
      { id: "Ek not", label: "Ek not (isteğe bağlı)", type: "text", placeholder: "Örnek: gastronomiye ağırlık ver" },
    ]},
  { key: "yapi",  name: "Yapılar",              symbol: "\u{1F3DB}\uFE0F", desc: "Katedral, saray, anıt, köprü", placeholder: "Örnek: Milano Katedrali",
    fields: [
      { id: "Ek not", label: "Ek not (isteğe bağlı)", type: "text", placeholder: "Örnek: grup ziyareti olacak" },
    ]},
  { key: "muze",  name: "Müze ve Temalı Yerler", symbol: "\u{1F5BC}\uFE0F", desc: "Müze, tema parkı, hayvanat bahçesi", placeholder: "Örnek: Uffizi Galerisi",
    fields: [
      { id: "Planlanan süre", label: "Planlanan süre", type: "select", options: ["1 saat", "2 saat", "Yarım gün", "Tam gün"] },
      { id: "Ek not", label: "Ek not (isteğe bağlı)", type: "text", placeholder: "Örnek: grup 30 kişi" },
    ]},
  { key: "kisi",  name: "Kişiler",              symbol: "\u{1F464}", desc: "Tarihsel kişi biyografisi", placeholder: "Örnek: Leonardo da Vinci",
    fields: [
      { id: "Ek not", label: "Ek not (isteğe bağlı)", type: "text", placeholder: "Örnek: Milano dönemi" },
    ]},
  { key: "yerel", name: "Yerel Basın ve Güncel", symbol: "\u{1F4F0}", desc: "Haber, hava, saatler, etkinlik", placeholder: "Örnek: Krakow",
    fields: [
      { id: "Seyahat başlangıcı", label: "Seyahat başlangıcı", type: "date" },
      { id: "Seyahat bitişi", label: "Seyahat bitişi", type: "date" },
    ]},
  { key: "info",  name: "İnfografik Kartı",     symbol: "\u{1F4F1}", desc: "Yolcuya 9:16 bilgi kartı", placeholder: "Örnek: Sagrada Familia",
    fields: [
      { id: "Kart tipi", label: "Kart tipi", type: "select", options: ["Otomatik", "Nokta Kartı", "Yer Kartı", "Kişi Kartı", "Veri Kartı"] },
      { id: "Buluşma bilgisi", label: "Buluşma bilgisi (isteğe bağlı)", type: "text", placeholder: "Örnek: Buluşma 14.00, ana kapı" },
    ]},
];

const $ = (id) => document.getElementById(id);
const views = ["homeView", "formView", "loadingView", "answerView", "stockView"];
let currentModule = null;
let currentEntry = null;
let deferredInstall = null;

function show(viewId, subtitle) {
  for (const v of views) $(v).classList.toggle("hidden", v !== viewId);
  $("backBtn").classList.toggle("hidden", viewId === "homeView");
  $("subtitle").textContent = subtitle || "Ne araştırmak istersin?";
  window.scrollTo(0, 0);
}

function moduleByKey(key) { return MODULES.find((m) => m.key === key); }

function buildHome() {
  const grid = $("moduleGrid");
  grid.innerHTML = "";
  for (const m of MODULES) {
    const btn = document.createElement("button");
    btn.className = "module-card";
    btn.innerHTML = '<span class="symbol"></span><span class="name"></span><span class="desc"></span>';
    btn.querySelector(".symbol").textContent = m.symbol;
    btn.querySelector(".name").textContent = m.name;
    btn.querySelector(".desc").textContent = m.desc;
    btn.addEventListener("click", () => openForm(m.key));
    grid.appendChild(btn);
  }
}

function openForm(key, presetSubject) {
  currentModule = moduleByKey(key);
  $("formTitle").textContent = currentModule.name;
  $("formDesc").textContent = currentModule.desc;
  const input = $("subjectInput");
  input.placeholder = currentModule.placeholder;
  input.value = presetSubject || "";
  const wrap = $("extraFields");
  wrap.innerHTML = "";
  for (const f of currentModule.fields) {
    const label = document.createElement("label");
    label.textContent = f.label;
    let el;
    if (f.type === "select") {
      el = document.createElement("select");
      for (const opt of f.options) {
        const o = document.createElement("option");
        o.value = opt; o.textContent = opt;
        el.appendChild(o);
      }
    } else {
      el = document.createElement("input");
      el.type = f.type;
      if (f.placeholder) el.placeholder = f.placeholder;
    }
    el.id = "field_" + f.id;
    el.dataset.fieldId = f.id;
    label.appendChild(el);
    wrap.appendChild(label);
  }
  $("formError").classList.add("hidden");
  show("formView", currentModule.name);
  if (!presetSubject) setTimeout(() => input.focus(), 50);
}

function collectOptions() {
  const options = {};
  for (const el of $("extraFields").querySelectorAll("[data-field-id]")) {
    if (el.value && el.value.trim()) options[el.dataset.fieldId] = el.value.trim();
  }
  return options;
}

async function ask() {
  const subject = $("subjectInput").value.trim();
  const err = $("formError");
  if (!subject) {
    err.textContent = "Önce konuyu yaz.";
    err.classList.remove("hidden");
    return;
  }
  if (!navigator.onLine) {
    err.textContent = "Çevrimdışısın. Yeni araştırma için internet gerekir, stoktakilere bakabilirsin.";
    err.classList.remove("hidden");
    return;
  }
  show("loadingView", currentModule.name + ": " + subject);
  try {
    const res = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        module: currentModule.key,
        subject,
        options: collectOptions(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Istanbul",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ("Hata: " + res.status));
    const entry = {
      id: Date.now().toString(36),
      module: data.module,
      subject: data.subject,
      answer: data.answer,
      sources: data.sources || [],
      searched: !!data.searched,
      date: data.date || new Date().toISOString(),
    };
    saveToStock(entry);
    renderAnswer(entry, true);
  } catch (e) {
    show("formView", currentModule.name);
    err.textContent = e.message;
    err.classList.remove("hidden");
  }
}

/* ---------- Stok (telefonda) ---------- */
const STOCK_KEY = "turistRehberiStockV1";
function loadStock() {
  try { return JSON.parse(localStorage.getItem(STOCK_KEY) || "[]"); }
  catch { return []; }
}
function saveToStock(entry) {
  const stock = loadStock().filter((s) => !(s.module === entry.module && s.subject.toLowerCase() === entry.subject.toLowerCase()));
  stock.unshift(entry);
  localStorage.setItem(STOCK_KEY, JSON.stringify(stock.slice(0, 100)));
}
function freshness(entry) {
  const days = Math.floor((Date.now() - new Date(entry.date).getTime()) / 86400000);
  if (entry.module === "yerel") return days === 0 ? "Bugün araştırıldı" : days + " gün önce, yenilemek gerekir";
  if (["ulke", "yapi", "muze"].includes(entry.module) && days > 7) return days + " gün önce, saat ve ücretleri yenile";
  return days === 0 ? "Bugün araştırıldı" : days + " gün önce araştırıldı";
}
function renderStock() {
  const q = $("stockSearch").value.trim().toLowerCase();
  const list = $("stockList");
  list.innerHTML = "";
  const stock = loadStock().filter((s) => !q || s.subject.toLowerCase().includes(q));
  if (!stock.length) {
    list.innerHTML = '<p class="muted">Stok boş. Bir araştırma yapınca sonuç buraya kendiliğinden kaydedilir.</p>';
    return;
  }
  for (const entry of stock) {
    const wrap = document.createElement("div");
    const btn = document.createElement("button");
    btn.className = "stock-item";
    btn.innerHTML = '<div class="s-title"></div><div class="s-meta"></div>';
    btn.querySelector(".s-title").textContent = entry.subject;
    btn.querySelector(".s-meta").textContent =
      moduleByKey(entry.module).name + " · " + new Date(entry.date).toLocaleDateString("tr-TR") + " · " + freshness(entry);
    btn.addEventListener("click", () => renderAnswer(entry, false));
    const del = document.createElement("button");
    del.className = "stock-del";
    del.textContent = "Stoktan sil";
    del.addEventListener("click", () => {
      localStorage.setItem(STOCK_KEY, JSON.stringify(loadStock().filter((s) => s.id !== entry.id)));
      renderStock();
    });
    wrap.appendChild(btn);
    wrap.appendChild(del);
    list.appendChild(wrap);
  }
}

/* ---------- Cevap ---------- */
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function inlineMd(s) {
  return escapeHtml(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}
function mdToHtml(md) {
  const lines = md.split("\n");
  let html = "", inList = false, inTable = false;
  const closeList = () => { if (inList) { html += "</ul>"; inList = false; } };
  const closeTable = () => { if (inTable) { html += "</table>"; inTable = false; } };
  for (const raw of lines) {
    const line = raw.trim();
    if (/^\|.*\|$/.test(line)) {
      if (/^\|[\s:|-]+\|$/.test(line)) continue;
      const cells = line.slice(1, -1).split("|").map((c) => c.trim());
      if (!inTable) { closeList(); html += "<table>"; inTable = true;
        html += "<tr>" + cells.map((c) => "<th>" + inlineMd(c) + "</th>").join("") + "</tr>";
      } else {
        html += "<tr>" + cells.map((c) => "<td>" + inlineMd(c) + "</td>").join("") + "</tr>";
      }
      continue;
    }
    closeTable();
    if (!line) { closeList(); continue; }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { closeList(); const lvl = Math.min(h[1].length + 1, 4); html += "<h" + lvl + ">" + inlineMd(h[2]) + "</h" + lvl + ">"; continue; }
    if (/^(-{3,}|\*{3,})$/.test(line)) { closeList(); html += "<hr>"; continue; }
    const li = line.match(/^[-*•]\s+(.*)$/) || line.match(/^\d+[.)]\s+(.*)$/);
    if (li) { if (!inList) { html += "<ul>"; inList = true; } html += "<li>" + inlineMd(li[1]) + "</li>"; continue; }
    closeList();
    html += "<p>" + inlineMd(line) + "</p>";
  }
  closeList(); closeTable();
  return html;
}

function parseCard(answer) {
  try {
    const cleaned = answer.replace(/^```(?:json)?/m, "").replace(/```$/m, "").trim();
    const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
    if (start < 0 || end < 0) return null;
    const card = JSON.parse(cleaned.slice(start, end + 1));
    if (!card.title || !Array.isArray(card.boxes) || card.boxes.length !== 4) return null;
    return card;
  } catch { return null; }
}

function renderAnswer(entry, justSaved) {
  currentEntry = entry;
  const m = moduleByKey(entry.module);
  $("answerMeta").textContent =
    m.name + " · " + new Date(entry.date).toLocaleString("tr-TR") + " · " + freshness(entry) +
    (entry.searched ? " · web araması yapıldı" : "");
  const card = entry.module === "info" ? parseCard(entry.answer) : null;
  if (card) {
    drawCard(card);
    $("cardWrap").classList.remove("hidden");
    $("answerBody").innerHTML =
      "<h2>" + escapeHtml(card.title) + "</h2>" +
      (card.subtitle ? '<p class="muted">' + escapeHtml(card.subtitle) + "</p>" : "") +
      card.boxes.map((b) => "<p><strong>" + escapeHtml(b.heading) + ":</strong> " + escapeHtml(b.body) + "</p>").join("") +
      (card.footer ? '<p class="muted">' + escapeHtml(card.footer) + "</p>" : "");
  } else {
    $("cardWrap").classList.add("hidden");
    $("answerBody").innerHTML = mdToHtml(entry.answer);
  }
  const sources = entry.sources || [];
  $("sourcesWrap").classList.toggle("hidden", !sources.length);
  $("sourcesList").innerHTML = sources
    .map((s) => '<li><a href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener">' + escapeHtml(s.title) + "</a></li>")
    .join("");
  $("makeCardBtn").classList.toggle("hidden", entry.module === "info");
  $("savedNote").textContent = justSaved ? "Sonuç stoka kaydedildi." : "Stoktan açıldı.";
  show("answerView", entry.subject);
}

/* ---------- Canvas kart ---------- */
function wrapText(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}
function drawCard(card) {
  const canvas = $("cardCanvas");
  const ctx = canvas.getContext("2d");
  const W = 1080, H = 1920;
  ctx.fillStyle = "#faf7f0"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#10243e"; ctx.fillRect(0, 0, W, 430);
  ctx.fillStyle = "#c9a227"; ctx.fillRect(0, 430, W, 10);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 84px system-ui, sans-serif";
  let y = 190;
  for (const line of wrapText(ctx, card.title, 920).slice(0, 2)) { ctx.fillText(line, W / 2, y); y += 96; }
  if (card.subtitle) {
    ctx.font = "400 42px system-ui, sans-serif";
    ctx.fillStyle = "#cbd5e1";
    for (const line of wrapText(ctx, card.subtitle, 920).slice(0, 2)) { ctx.fillText(line, W / 2, y + 10); y += 54; }
  }
  const boxW = 470, boxH = 520, gap = 40, x0 = 50, y0 = 510;
  card.boxes.forEach((box, i) => {
    const x = x0 + (i % 2) * (boxW + gap);
    const yy = y0 + Math.floor(i / 2) * (boxH + gap);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#e4e0d4"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x, yy, boxW, boxH, 36); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#c9a227";
    ctx.beginPath(); ctx.arc(x + 64, yy + 74, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#10243e";
    ctx.font = "700 44px system-ui, sans-serif";
    ctx.fillText(String(i + 1), x + 64, yy + 90);
    ctx.textAlign = "left";
    ctx.font = "700 46px system-ui, sans-serif";
    let ty = yy + 180;
    for (const line of wrapText(ctx, box.heading, boxW - 80).slice(0, 2)) { ctx.fillText(line, x + 40, ty); ty += 56; }
    ctx.font = "400 42px system-ui, sans-serif";
    ctx.fillStyle = "#1c2430";
    ty += 14;
    for (const line of wrapText(ctx, box.body, boxW - 80).slice(0, 6)) { ctx.fillText(line, x + 40, ty); ty += 56; }
    ctx.textAlign = "center";
  });
  if (card.footer) {
    ctx.fillStyle = "#10243e";
    ctx.beginPath(); ctx.roundRect(50, 1660, 980, 170, 36); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "600 44px system-ui, sans-serif";
    let fy = 1745;
    for (const line of wrapText(ctx, card.footer, 900).slice(0, 2)) { ctx.fillText(line, W / 2, fy); fy += 56; }
  }
}

/* ---------- Olaylar ---------- */
$("askBtn").addEventListener("click", ask);
$("subjectInput").addEventListener("keydown", (e) => { if (e.key === "Enter") ask(); });
$("backBtn").addEventListener("click", () => show("homeView"));
$("stockBtn").addEventListener("click", () => { renderStock(); show("stockView", "Stok"); });
$("stockSearch").addEventListener("input", renderStock);
$("newSearchBtn").addEventListener("click", () => show("homeView"));
$("makeCardBtn").addEventListener("click", () => {
  if (currentEntry) openForm("info", currentEntry.subject);
});
$("downloadCardBtn").addEventListener("click", () => {
  const a = document.createElement("a");
  a.download = (currentEntry ? currentEntry.subject : "kart") + ".png";
  a.href = $("cardCanvas").toDataURL("image/png");
  a.click();
});
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e;
  $("installBtn").classList.remove("hidden");
});
$("installBtn").addEventListener("click", async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  $("installBtn").classList.add("hidden");
});
function updateOnline() { $("offlineNote").classList.toggle("hidden", navigator.onLine); }
window.addEventListener("online", updateOnline);
window.addEventListener("offline", updateOnline);

buildHome();
updateOnline();
show("homeView");
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
