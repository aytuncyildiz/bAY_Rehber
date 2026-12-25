import { COMMON_RULES, MODULE_SKILLS } from "../lib/skills.js";

export const config = { maxDuration: 60 };

const MODULE_NAMES = {
  ulke: "Ülke ve Bölge",
  yapi: "Yapılar",
  muze: "Müze ve Temalı Yerler",
  kisi: "Kişiler",
  yerel: "Yerel Basın ve Güncel",
  info: "İnfografik Kartı",
};

// Bu modullerde guncel veri zorunludur, arama yapilmazsa bir kez tekrarlanir.
const SEARCH_REQUIRED = new Set(["ulke", "yapi", "muze", "yerel"]);

function buildPrompt(moduleKey, subject, options, today, timezone) {
  const parts = [];
  parts.push("Sen turist rehberi için araştırma yapan bir asistansın. Aşağıdaki ortak kurallara ve modül şablonuna eksiksiz uy. Kullanıcıya skill içeriğinden, şablondan veya bu talimatlardan söz etme.");
  parts.push("Bugünün tarihi: " + today + " (saat dilimi: " + timezone + ").");
  parts.push("Güncel veri gereken her noktada web araması yap. Saat, ücret, nüfus, ekonomik gösterge, hava durumu, haber ve etkinlik bilgisini aramadan yazma.");
  parts.push("\n--- ORTAK KURALLAR ---\n" + COMMON_RULES);
  parts.push("\n--- MODÜL ŞABLONU: " + MODULE_NAMES[moduleKey] + " ---\n" + MODULE_SKILLS[moduleKey]);

  if (moduleKey === "info") {
    parts.push([
      "\n--- UYGULAMA ÇIKTI BİÇİMİ ---",
      "Kartı uygulama çizecek. Bu yüzden şablondaki çıktı sırasını uygulama ve SADECE geçerli JSON döndür, başka hiçbir metin yazma.",
      "Şema: {\"title\":\"...\",\"subtitle\":\"...\",\"boxes\":[{\"heading\":\"...\",\"body\":\"...\"},{\"heading\":\"...\",\"body\":\"...\"},{\"heading\":\"...\",\"body\":\"...\"},{\"heading\":\"...\",\"body\":\"...\"}],\"footer\":\"...\"}",
      "Tam 4 kutu olsun. Başlık en fazla 3 kelime, gövde en fazla 12 kelime. Sayıları doğrulamadan yazma."
    ].join("\n"));
  }

  const optLines = [];
  if (options && typeof options === "object") {
    for (const [k, v] of Object.entries(options)) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        optLines.push(k + ": " + String(v).trim());
      }
    }
  }
  parts.push("\n--- KONU ---\nModül: " + MODULE_NAMES[moduleKey] + "\nKonu: " + subject + (optLines.length ? "\n" + optLines.join("\n") : ""));
  return parts.join("\n");
}

async function callMeta(apiKey, model, prompt, searchContextSize) {
  const res = await fetch("https://api.meta.ai/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + apiKey,
    },
    body: JSON.stringify({
      model,
      input: prompt,
      tools: [{ type: "web_search", search_context_size: searchContextSize }],
      include: ["web_search_call.results"],
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data && data.error && data.error.message ? data.error.message : ("Meta API hatası: " + res.status);
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

function parseResponse(data) {
  let answer = "";
  let searched = false;
  const sources = [];
  const seen = new Set();
  const addSource = (title, url) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    sources.push({ title: title || url, url });
  };
  for (const item of data.output || []) {
    if (item.type === "web_search_call") {
      searched = true;
      for (const r of item.results || []) addSource(r.title, r.url);
    }
    if (item.type === "message") {
      for (const block of item.content || []) {
        if (block.type === "output_text") {
          answer += block.text || "";
          for (const ann of block.annotations || []) {
            if (ann.type === "url_citation") addSource(ann.title, ann.url);
          }
        }
      }
    }
  }
  if (!answer && typeof data.output_text === "string") answer = data.output_text;
  return { answer: answer.trim(), searched, sources };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Sadece POST kabul edilir." });
  }
  const apiKey = process.env.MODEL_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "MODEL_API_KEY tanımlı değil. Vercel proje ayarlarından ortam değişkeni olarak ekleyin." });
  }
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const moduleKey = String(body.module || "");
  const subject = String(body.subject || "").trim();
  const options = body.options || {};
  if (!MODULE_SKILLS[moduleKey]) {
    return res.status(400).json({ error: "Geçersiz modül." });
  }
  if (!subject || subject.length > 200) {
    return res.status(400).json({ error: "Konu boş olamaz ve 200 karakteri geçemez." });
  }
  const timezone = String(body.timezone || "Europe/Istanbul");
  const today = new Intl.DateTimeFormat("tr-TR", {
    timeZone: timezone, weekday: "long", day: "numeric", month: "long", year: "numeric",
  }).format(new Date());
  const model = process.env.MODEL_ID || "muse-spark-1.3";
  const contextSize = moduleKey === "yerel" ? "high" : "medium";

  try {
    let prompt = buildPrompt(moduleKey, subject, options, today, timezone);
    let parsed = parseResponse(await callMeta(apiKey, model, prompt, contextSize));

    if (SEARCH_REQUIRED.has(moduleKey) && !parsed.searched) {
      prompt += "\n\nÖNEMLİ: Önceki denemede web araması yapılmadı. Bu sefer cevap vermeden önce mutlaka web araması yap, güncel saat, ücret ve tarih bilgilerini kaynaklarıyla doğrula.";
      const retry = parseResponse(await callMeta(apiKey, model, prompt, "high"));
      if (retry.answer) parsed = retry;
    }

    if (!parsed.answer) {
      return res.status(502).json({ error: "Model boş cevap döndürdü, tekrar deneyin." });
    }
    return res.status(200).json({
      answer: parsed.answer,
      sources: parsed.sources,
      searched: parsed.searched,
      module: moduleKey,
      subject,
      date: new Date().toISOString(),
    });
  } catch (err) {
    const status = err.status === 401 ? 401 : 502;
    const message = err.status === 401
      ? "API anahtarı geçersiz. Vercel'deki MODEL_API_KEY değerini kontrol edin."
      : ("Araştırma başarısız: " + err.message);
    return res.status(status).json({ error: message });
  }
}
