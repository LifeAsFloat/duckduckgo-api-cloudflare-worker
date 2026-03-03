const DUCKDUCKGO_URL = 'https://duckduckgo.com';
const LITE_URL = 'https://lite.duckduckgo.com';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS headers
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const params = url.searchParams;
    const q = params.get('q');
    const maxResults = parseInt(params.get('max_results') || '10', 10);

    if (!q) {
      return Response.json({ error: 'q parameter is required' }, { status: 400, headers: corsHeaders });
    }

    try {
      let results;
      switch (path) {
        case '/search':
          results = await textSearch(q, maxResults);
          break;
        case '/searchImages':
          results = await imageSearch(q, maxResults);
          break;
        case '/searchVideos':
          results = await videoSearch(q, maxResults);
          break;
        case '/searchAnswers':
          results = await answerSearch(q, maxResults);
          break;
        default:
          return Response.json(
            { error: 'Not found. Available: /search, /searchImages, /searchVideos, /searchAnswers' },
            { status: 404, headers: corsHeaders }
          );
      }
      return Response.json({ results }, { headers: corsHeaders });
    } catch (e) {
      return Response.json({ error: e.message }, { status: 500, headers: corsHeaders });
    }
  },
};

/** 获取 vqd token（DuckDuckGo 搜索必需） */
async function getVqd(keywords) {
  const resp = await fetch(`${DUCKDUCKGO_URL}/?q=${encodeURIComponent(keywords)}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  });
  const body = await resp.text();
  // 从页面中提取 vqd token
  const match = body.match(/vqd=["']([^"']+)["']/);
  if (!match) {
    // 尝试另一种格式
    const match2 = body.match(/vqd=([\d-]+)/);
    if (match2) return match2[1];
    throw new Error('Failed to get vqd token');
  }
  return match[1];
}

/** 文本搜索 */
async function textSearch(keywords, maxResults) {
  const vqd = await getVqd(keywords);
  const params = new URLSearchParams({
    q: keywords,
    kl: 'wt-wt',
    l: 'wt-wt',
    vqd: vqd,
    o: 'json',
    sp: '0',      // safesearch off
    df: 'y',      // timelimit: past year
  });
  const resp = await fetch(`${DUCKDUCKGO_URL}/d.js?${params}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  });
  const data = await resp.json();

  const results = [];
  if (data.results) {
    for (const r of data.results) {
      if (results.length >= maxResults) break;
      if (!r.u || r.n) continue; // 跳过广告
      results.push({
        title: r.t,
        href: r.u,
        body: r.a,
      });
    }
  }
  return results;
}

/** 图片搜索 */
async function imageSearch(keywords, maxResults) {
  const vqd = await getVqd(keywords);
  const params = new URLSearchParams({
    q: keywords,
    l: 'wt-wt',
    vqd: vqd,
    o: 'json',
    p: '-1',     // safesearch off
    f: ',,,',
  });
  const resp = await fetch(`${DUCKDUCKGO_URL}/i.js?${params}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  });
  const data = await resp.json();
  return (data.results || []).slice(0, maxResults).map((r) => ({
    title: r.title,
    image: r.image,
    thumbnail: r.thumbnail,
    url: r.url,
    source: r.source,
    height: r.height,
    width: r.width,
  }));
}

/** 视频搜索 */
async function videoSearch(keywords, maxResults) {
  const vqd = await getVqd(keywords);
  const params = new URLSearchParams({
    q: keywords,
    l: 'wt-wt',
    vqd: vqd,
    o: 'json',
    p: '-1',     // safesearch off
  });
  const resp = await fetch(`${DUCKDUCKGO_URL}/v.js?${params}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  });
  const data = await resp.json();
  return (data.results || []).slice(0, maxResults);
}

/** Instant Answers 搜索 */
async function answerSearch(keywords, maxResults) {
  const resp = await fetch(`${DUCKDUCKGO_URL}/?q=${encodeURIComponent(keywords)}&format=json`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  });
  const data = await resp.json();
  const results = [];
  if (data.AbstractText) {
    results.push({ text: data.AbstractText, topic: null, url: data.AbstractURL });
  }
  if (data.RelatedTopics) {
    for (const topic of data.RelatedTopics) {
      if (results.length >= maxResults) break;
      if (topic.Text) {
        results.push({ text: topic.Text, topic: topic.Name || null, url: topic.FirstURL });
      }
    }
  }
  return results;
}
