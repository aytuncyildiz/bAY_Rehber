const UA = 'bAY-Rehber-Kokpiti/3.0 (https://by-rehber.vercel.app)';

async function findWikiImage(query, lang) {
  const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=2&format=json`;
  const sr = await fetch(searchUrl, { headers: { 'User-Agent': UA } });
  if (!sr.ok) return null;
  const sd = await sr.json();
  const hits = sd?.query?.search || [];
  for (const hit of hits) {
    const title = hit.title;
    const imgUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=pageimages&pithumbsize=1200&format=json`;
    const ir = await fetch(imgUrl, { headers: { 'User-Agent': UA } });
    if (!ir.ok) continue;
    const id = await ir.json();
    const pages = id?.query?.pages || {};
    const page = Object.values(pages)[0];
    const src = page?.thumbnail?.source;
    if (src && !/\.svg(\.png)?$/i.test(src)) {
      return { imageUrl: src, title, credit: `Fotoğraf: Wikipedia (${lang.toUpperCase()})` };
    }
  }
  return null;
}

export default async function handler(req, res) {
  const q = String(req.query?.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Sorgu eksik.' });

  try {
    let found = await findWikiImage(q, 'tr');
    if (!found) found = await findWikiImage(q, 'en');
    if (!found) return res.status(404).json({ error: 'Fotoğraf bulunamadı.' });

    let dataUrl = null;
    try {
      const imgRes = await fetch(found.imageUrl, { headers: { 'User-Agent': UA } });
      if (imgRes.ok) {
        const mime = imgRes.headers.get('content-type') || 'image/jpeg';
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.length > 0 && buf.length < 3_500_000) {
          dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
        }
      }
    } catch {}

    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate');
    return res.status(200).json({
      title: found.title,
      imageUrl: found.imageUrl,
      dataUrl,
      credit: found.credit
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Fotoğraf servisi hatası.' });
  }
}
