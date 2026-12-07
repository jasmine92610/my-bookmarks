/* =========================================================
   Instagram 珍藏（Saved）Adapter（REST / GraphQL + DOM 雙引擎）
========================================================= */
(function initInstagramAdapter(globalScope) {
  const N = globalScope.ShiguangNormalize;
  globalScope.ShiguangAdapters = globalScope.ShiguangAdapters || {};

  function getCurrentCollectionTag() {
    // 例如 /username/saved/咖啡廳/179.../ -> 取「咖啡廳」作為標籤
    const parts = location.pathname.split('/').filter(Boolean);
    const savedIdx = parts.findIndex(p => p.toLowerCase() === 'saved');
    if (savedIdx >= 0 && parts[savedIdx + 1]) {
      const slug = decodeURIComponent(parts[savedIdx + 1]);
      if (slug && slug !== 'all-posts' && slug !== 'audio' && !/^\d+$/.test(slug)) {
        return slug.replace(/[-_]+/g, ' ').trim();
      }
    }
    const h1 = document.querySelector('main h1, main header h2');
    const heading = (h1?.textContent || '').trim();
    if (heading && !/^(已珍藏|珍藏|Saved|All Posts|所有貼文)$/i.test(heading) && heading.length <= 24) {
      return heading;
    }
    return '';
  }

  function mediaObjToItem(media, collectionName) {
    if (!media || typeof media !== 'object') return null;
    const code = media.code || media.shortcode;
    if (!code || typeof code !== 'string') return null;

    const isReel = media.product_type === 'clips' ||
      media.media_type === 2 ||
      media.__typename === 'GraphVideo' ||
      Boolean(media.is_video);

    const url = isReel
      ? `https://www.instagram.com/reel/${code}/`
      : `https://www.instagram.com/p/${code}/`;

    const caption =
      media.caption?.text ||
      media.edge_media_to_caption?.edges?.[0]?.node?.text ||
      '';

    const author =
      media.user?.username ||
      media.owner?.username ||
      '';

    const likes =
      media.like_count ??
      media.edge_liked_by?.count ??
      media.edge_media_preview_like?.count ??
      0;

    const postDate =
      media.taken_at ||
      media.taken_at_timestamp ||
      0;

    const tags = [];
    const colTag = collectionName || getCurrentCollectionTag();
    if (colTag) tags.push(colTag);

    return N.normalizeBookmarkItem({
      url,
      content: String(caption || '').trim(),
      author,
      likes,
      postDate,
      tags,
      platform: 'instagram',
      mediaType: isReel ? 'video' : 'image',
      _source: 'network'
    });
  }

  function walkForSavedMedia(node, results, visited, collectionName, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 18 || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const el of node) walkForSavedMedia(el, results, visited, collectionName, depth + 1);
      return;
    }

    const nextColName = node.collection_name || collectionName;

    // Instagram REST API: { items: [{ media: { code, ... } }] }
    if (node.media && typeof node.media === 'object' && (node.media.code || node.media.shortcode)) {
      const item = mediaObjToItem(node.media, nextColName);
      if (item) results.push(item);
      return;
    }

    // GraphQL node: { shortcode, edge_media_to_caption, ... } 或 { code, caption, user }
    if ((node.code || node.shortcode) && (node.caption !== undefined || node.edge_media_to_caption || node.taken_at || node.taken_at_timestamp)) {
      const item = mediaObjToItem(node, nextColName);
      if (item) results.push(item);
      return;
    }

    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') {
        walkForSavedMedia(val, results, visited, nextColName, depth + 1);
      }
    }
  }

  function parseNetworkPayload(reqUrl, payload) {
    const isSavedApi = /\/feed\/saved|\/feed\/collection|\/collections\//i.test(reqUrl);
    if (!isSavedApi && !/\/saved/i.test(location.pathname)) return [];
    const results = [];
    walkForSavedMedia(payload, results, new WeakSet(), '', 0);
    return results;
  }

  function extractFromDom() {
    if (!/\/saved/i.test(location.pathname)) return [];
    const items = [];
    const seen = new Set();
    const colTag = getCurrentCollectionTag();
    const root = document.querySelector('main') || document;
    const links = root.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]');

    links.forEach((a) => {
      const href = a.getAttribute('href') || '';
      const m = href.match(/\/(p|reel)\/([A-Za-z0-9_-]+)/);
      if (!m) return;
      const kind = m[1];
      const code = m[2];
      const url = `https://www.instagram.com/${kind}/${code}/`;
      if (seen.has(url)) return;
      seen.add(url);

      const img = a.querySelector('img');
      const alt = (img?.getAttribute('alt') || '').trim();
      // IG 的縮圖 alt 有時格式為 "Photo by <user> on <date>. May be..." 或直接含內文
      let author = '';
      const byMatch = alt.match(/(?:Photo|Video|Post)\s+by\s+([A-Za-z0-9._]+)/i);
      if (byMatch) author = byMatch[1];

      const item = N.normalizeBookmarkItem({
        url,
        title: alt ? alt.slice(0, 60) : `Instagram ${kind === 'reel' ? 'Reels' : '貼文'} (${code})`,
        content: alt,
        author,
        tags: colTag ? [colTag] : [],
        platform: 'instagram',
        mediaType: kind === 'reel' ? 'video' : 'image',
        _source: 'dom'
      });
      if (item) items.push(item);
    });

    return items;
  }

  globalScope.ShiguangAdapters.instagram = {
    id: 'instagram',
    parseNetworkPayload,
    extractFromDom
  };
})(window);
