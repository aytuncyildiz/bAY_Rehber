let cachedImageModels = null;

async function discoverImageModels(apiKey) {
  if (cachedImageModels) return cachedImageModels;
  const defaults = [
    'gemini-2.5-flash-image',
    'gemini-2.0-flash-exp-image-generation',
    'gemini-2.5-flash-image-preview'
  ];
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': apiKey }
    });
    if (!r.ok) {
      cachedImageModels = defaults;
      return defaults;
    }
    const d = await r.json();
    const found = (d.models || [])
      .filter((m) =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        /image/i.test(m.name) &&
        /^models\/gemini-/i.test(m.name)
      )
      .map((m) => m.name.replace(/^models\//, ''));
    const merged = [...new Set([...found, ...defaults])];
    cachedImageModels = merged;
    return merged;
  } catch {
    return defaults;
  }
}

function buildMimariImagePrompt(query, data) {
  const title = (data?.title || query || '').toUpperCase();
  const architect = data?.architectStyle || '';
  const years = data?.years || '';
  const dims = data?.dimensions || '';
  const highlights = Array.isArray(data?.highlights) ? data.highlights.slice(0, 3).join(' • ') : '';
  return `Create a minimalist, ultra-clean 9:16 vertical architectural infographic poster in Turkish for "${title}".
Background: solid soft warm off-white (#F7F7F5) gallery paper with generous negative space.
Centerpiece: an isolated, finely detailed architectural illustration of "${title}" centered in the middle covering 50-55% of the canvas with no cluttered background.
Header: clean modern sans-serif uppercase title "${title}" centered at the top.
Layout: place 4 minimalist matte light cards with thin 1px borders in the four corners (top-left, top-right, bottom-left, bottom-right), connected to the building with delicate thin hairlines and small dots. Use a single refined accent color matching the building's material.
Keep all Turkish text sharp, crisp, short, and spelling-accurate:
- Top-Left Card (MİMAR & TARZ): ${architect}
- Top-Right Card (YAPIM YILLARI): ${years}
- Bottom-Left Card (ÖLÇÜLER): ${dims}
- Bottom-Right Card (ÖNE ÇIKANLAR): ${highlights}
Footer: subtle centered small credit "by Aytunç YILDIZ" at the very bottom.
No clutter, no overlapping text over the building silhouette.`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, fallback: true, reason: 'Method not allowed' });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json({ ok: false, fallback: true, reason: 'NO_API_KEY' });
  }

  try {
    const { query, data } = req.body || {};
    const prompt = buildMimariImagePrompt(query, data);
    const models = await discoverImageModels(apiKey);
    let lastReason = 'Görsel modeli kota veya erişim sınırında.';

    for (const modelName of models.slice(0, 3)) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseModalities: ['IMAGE', 'TEXT'] }
          })
        });
        const json = await resp.json();
        if (resp.ok) {
          const parts = json?.candidates?.[0]?.content?.parts || [];
          const imgPart = parts.find((p) => p.inlineData && p.inlineData.data);
          if (imgPart) {
            const mime = imgPart.inlineData.mimeType || 'image/png';
            return res.status(200).json({
              ok: true,
              model: modelName,
              dataUrl: `data:${mime};base64,${imgPart.inlineData.data}`
            });
          }
        } else {
          lastReason = json?.error?.message || `HTTP ${resp.status}`;
          if (resp.status === 401 || resp.status === 403) break;
        }
      } catch (e) {
        lastReason = e?.message || lastReason;
      }
    }

    return res.status(200).json({ ok: false, fallback: true, reason: lastReason });
  } catch (err) {
    return res.status(200).json({ ok: false, fallback: true, reason: err?.message || 'Fallback triggered' });
  }
}
