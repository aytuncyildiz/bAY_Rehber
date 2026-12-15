let cachedAutoModel = null;
let cachedPool = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function discoverPool(apiKey) {
  if (cachedPool.length) return cachedPool;
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': apiKey }
    });
    if (!r.ok) return [];
    const d = await r.json();
    const list = (d.models || []).filter(
      (m) =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        /^models\/(gemini-|gemma-)/i.test(m.name) &&
        !/(embedding|tts|image|audio|vision|aqa|robotics|computer-use|veo|lyria)/i.test(m.name)
    );
    list.sort((a, b) => {
      const aGem = /^models\/gemini-/i.test(a.name) ? 1 : 0;
      const bGem = /^models\/gemini-/i.test(b.name) ? 1 : 0;
      if (aGem !== bGem) return bGem - aGem;
      const af = /flash/i.test(a.name) ? 1 : 0;
      const bf = /flash/i.test(b.name) ? 1 : 0;
      if (af !== bf) return bf - af;
      return b.name.localeCompare(a.name, undefined, { numeric: true });
    });
    cachedPool = list.map((m) => m.name.replace(/^models\//, ''));
    return cachedPool;
  } catch {
    return [];
  }
}

async function callModel(apiKey, modelName, prompt, useSearch, jsonMode) {
  const isGemma = /^gemma-/i.test(modelName);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { maxOutputTokens: 8192, temperature: jsonMode ? 0.25 : 0.45 }
  };
  if (jsonMode && !isGemma) body.generationConfig.responseMimeType = 'application/json';
  if (useSearch && !jsonMode && !isGemma) body.tools = [{ google_search: {} }];
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  return { ok: response.ok, status: response.status, data };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Sadece POST isteği desteklenir.' });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Vercel Environment Variables içinde GEMINI_API_KEY tanımlı değil.' });
  }
  try {
    const { prompt, model = 'auto', useSearch = false, jsonMode = false } = req.body || {};
    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Prompt metni eksik.' });
    }

    const pool = await discoverPool(apiKey);
    const geminiDiscovered = pool.filter((m) => /^gemini-/i.test(m)).slice(0, 4);
    const gemmaDiscovered = pool.filter((m) => /^gemma-/i.test(m) && /(27b|12b)/i.test(m)).slice(0, 2);

    const candidates = [];
    const pushUnique = (m) => { if (m && !candidates.includes(m)) candidates.push(m); };

    if (model !== 'auto') pushUnique(model);
    if (cachedAutoModel) pushUnique(cachedAutoModel);
    pushUnique('gemini-3.5-flash-lite');
    geminiDiscovered.forEach(pushUnique);
    pushUnique('gemini-flash-latest');
    // Separate free-tier capacity pool (Gemma 27B/12B) — unaffected by Gemini Flash 503 spikes!
    gemmaDiscovered.forEach(pushUnique);
    pushUnique('gemma-3-27b-it');
    pushUnique('gemma-3-12b-it');

    let lastStatus = 500;
    let lastErr = 'Gemini yanıt vermedi.';

    for (const modelName of candidates) {
      let resp = await callModel(apiKey, modelName, prompt, useSearch, jsonMode);

      if (!resp.ok && useSearch && (resp.status === 429 || /quota|search|tool|grounding/i.test(resp.data?.error?.message || ''))) {
        resp = await callModel(apiKey, modelName, prompt, false, jsonMode);
      }

      if (resp.ok) {
        if (model === 'auto') cachedAutoModel = modelName;
        const cand = resp.data?.candidates?.[0];
        const text = (cand?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
        if (text) {
          return res.status(200).json({ text, model: modelName, truncated: cand?.finishReason === 'MAX_TOKENS' });
        }
      }

      lastStatus = resp.status;
      lastErr = resp.data?.error?.message || `Gemini API Hatası (${resp.status})`;
      if (resp.status === 401 || resp.status === 403 || /api key not valid/i.test(lastErr)) break;
      // On 503/high demand, immediately jump to next distinct model family without sleeping!
    }

    // Final single retry on top Gemma fallback after short 800ms pause
    if (lastStatus === 503) {
      await sleep(800);
      const retryModel = gemmaDiscovered[0] || 'gemma-3-27b-it';
      const resp = await callModel(apiKey, retryModel, prompt, false, jsonMode);
      if (resp.ok) {
        const cand = resp.data?.candidates?.[0];
        const text = (cand?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
        if (text) {
          return res.status(200).json({ text, model: retryModel, truncated: cand?.finishReason === 'MAX_TOKENS' });
        }
      }
    }

    return res.status(lastStatus).json({ error: lastErr });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Sunucu hatası.' });
  }
}
