/* =========================================================
   拾光書籤收集器 — 共用資料正規化與格式轉換工具
   與 index.html 的書籤結構、canonicalUrl、平台規則完全對齊
========================================================= */
(function initShiguangNormalize(globalScope) {
  const DEFAULT_APP_URL = 'https://jasmine92610.github.io/my-bookmarks/';

  // 需要自動註冊進拾光書籤自訂平台的定義（內建已有 threads / instagram / facebook / youtube / shopping / web）
  const CUSTOM_PLATFORM_DEFS = {
    custom_x: {
      key: 'custom_x',
      label: 'X',
      icon: 'ti:brand-x',
      keywords: ['x.com', 'twitter.com']
    },
    custom_xiaohongshu: {
      key: 'custom_xiaohongshu',
      label: '小紅書',
      icon: 'ti:book',
      keywords: ['xiaohongshu.com', 'xhslink.com']
    }
  };

  // 五大支援平台 metadata（供 popup 與 content script 共用）
  const SUPPORTED_PLATFORMS = {
    threads: {
      id: 'threads',
      appKey: 'threads',
      name: 'Threads',
      shortName: 'Threads',
      hosts: ['threads.net', 'threads.com'],
      savedUrl: 'https://www.threads.com/saved',
      savedHint: '請先進入 Threads「已儲存」頁面',
      isSavedPage: (url) => /\/saved(\/|$|\?)/i.test(url)
    },
    instagram: {
      id: 'instagram',
      appKey: 'instagram',
      name: 'Instagram',
      shortName: 'IG',
      hosts: ['instagram.com'],
      savedUrl: 'https://www.instagram.com/',
      savedHint: '請進入個人檔案 →「珍藏」或任一珍藏分類頁',
      isSavedPage: (url) => /\/saved(\/|$|\?)/i.test(url)
    },
    facebook: {
      id: 'facebook',
      appKey: 'facebook',
      name: 'Facebook',
      shortName: 'FB',
      hosts: ['facebook.com'],
      savedUrl: 'https://www.facebook.com/saved/',
      savedHint: '請進入 Facebook「已儲存」頁面',
      isSavedPage: (url) => /\/saved(\/|$|\?)/i.test(url)
    },
    x: {
      id: 'x',
      appKey: 'custom_x',
      name: 'X (Twitter)',
      shortName: 'X',
      hosts: ['x.com', 'twitter.com'],
      savedUrl: 'https://x.com/i/bookmarks',
      savedHint: '請進入 X「書籤」頁面（x.com/i/bookmarks）',
      isSavedPage: (url) => /\/i\/bookmarks(\/|$|\?)/i.test(url)
    },
    xiaohongshu: {
      id: 'xiaohongshu',
      appKey: 'custom_xiaohongshu',
      name: '小紅書',
      shortName: '小紅書',
      hosts: ['xiaohongshu.com'],
      savedUrl: 'https://www.xiaohongshu.com/explore',
      savedHint: '請進入個人主頁並切換到「收藏」分頁',
      isSavedPage: (url) => /\/user\/profile\//i.test(url)
    }
  };

  function normalizeUrl(raw) {
    let u = String(raw || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return u.replace(/\/+$/, '');
  }

  function canonicalUrl(raw) {
    const uStr = normalizeUrl(raw);
    if (!uStr) return '';
    try {
      const u = new URL(uStr);
      const host = u.hostname.replace(/^www\./i, '').toLowerCase();
      const path = u.pathname.replace(/\/+$/, '');
      const params = new URLSearchParams(u.search);
      for (const key of [...params.keys()]) {
        if (/^(utm_|fbclid|igshid|si$|ref$|xsec_source|s$|t$)/i.test(key)) {
          params.delete(key);
        }
      }
      // 小紅書去重時忽略會過期的 xsec_token，但實際儲存的 url 保留 token 以利點擊開啟
      if (host.includes('xiaohongshu.com')) {
        params.delete('xsec_token');
      }
      // Threads 統一 threads.net 與 threads.com 以免重複
      const normHost = host === 'threads.net' ? 'threads.com'
        : (host === 'twitter.com' ? 'x.com' : host);
      const qs = params.toString();
      return `${normHost}${path}${qs ? '?' + qs : ''}`;
    } catch {
      return uStr.toLowerCase();
    }
  }

  function detectPlatformFromUrl(url) {
    const l = String(url || '').toLowerCase();
    if (!l) return 'web';
    if (l.includes('threads.net') || l.includes('threads.com')) return 'threads';
    if (l.includes('instagram.com') || l.includes('instagr.am')) return 'instagram';
    if (l.includes('facebook.com') || l.includes('fb.com') || l.includes('fb.watch')) return 'facebook';
    if (l.includes('x.com') || l.includes('twitter.com')) return 'custom_x';
    if (l.includes('xiaohongshu.com') || l.includes('xhslink.com')) return 'custom_xiaohongshu';
    if (l.includes('youtube.com') || l.includes('youtu.be')) return 'youtube';
    if (/(shopee\.tw|momoshop\.com|pchome\.com|pinkoi\.com|ruten\.com|amazon\.|books\.com\.tw|coupang\.com)/.test(l)) {
      return 'shopping';
    }
    return 'web';
  }

  function detectCollectorId(url) {
    try {
      const host = new URL(url).hostname.replace(/^(www\.|m\.|web\.)/i, '').toLowerCase();
      for (const def of Object.values(SUPPORTED_PLATFORMS)) {
        if (def.hosts.some(h => host === h || host.endsWith('.' + h))) {
          return def.id;
        }
      }
    } catch {
      // ignore
    }
    return null;
  }

  function detectMediaType(url, platform, content = '') {
    const l = String(url || '').toLowerCase();
    if (platform === 'youtube' || l.includes('tiktok.com') || l.includes('vimeo.com') || l.includes('/reel/') || l.includes('/reels/') || l.includes('/watch')) {
      return 'video';
    }
    if (platform === 'shopping') return 'shopping';
    if (platform === 'instagram' || platform === 'custom_xiaohongshu' || l.includes('pinterest.')) {
      return 'image';
    }
    if (platform === 'threads' || platform === 'facebook' || platform === 'custom_x' || l.includes('x.com') || l.includes('twitter.com')) {
      return 'social';
    }
    if (String(content || '').length > 160) return 'social';
    return 'article';
  }

  function parseLikesCount(raw) {
    if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
    const s = String(raw || '').trim().replace(/,/g, '');
    if (!s) return 0;
    const match = s.match(/([\d.]+)\s*(萬|万|億|亿|k|m|w)?/i);
    if (!match) return 0;
    const num = parseFloat(match[1]);
    if (Number.isNaN(num)) return 0;
    const unit = (match[2] || '').toLowerCase();
    if (unit === 'k') return Math.round(num * 1000);
    if (unit === 'm') return Math.round(num * 1000000);
    if (unit === 'w' || unit === '萬' || unit === '万') return Math.round(num * 10000);
    if (unit === '億' || unit === '亿') return Math.round(num * 100000000);
    return Math.round(num);
  }

  function parseTimestamp(raw) {
    if (!raw) return 0;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      // 10 位數視為秒，轉毫秒
      return raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw);
    }
    const str = String(raw).trim();
    if (!str) return 0;
    if (/^\d{10,13}$/.test(str)) {
      const n = Number(str);
      return n < 1e12 ? n * 1000 : n;
    }
    const parsed = Date.parse(str);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  function extractHashtags(text, maxCount = 6) {
    if (!text) return [];
    const found = [];
    const seen = new Set();
    const re = /#([^\s#\[\]【】()（）,，。!！?？:：;；/\\]{1,24})/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      const tag = m[1].trim();
      if (tag && !/^\d+$/.test(tag) && !seen.has(tag.toLowerCase())) {
        seen.add(tag.toLowerCase());
        found.push(tag);
        if (found.length >= maxCount) break;
      }
    }
    return found;
  }

  function buildTitle(rawTitle, content, fallbackUrl) {
    const t = String(rawTitle || '').replace(/\s+/g, ' ').trim();
    if (t) return t.length > 80 ? t.slice(0, 80) + '…' : t;
    const c = String(content || '').replace(/\s+/g, ' ').trim();
    if (c) return c.length > 48 ? c.slice(0, 48) + '…' : c;
    try {
      const u = new URL(normalizeUrl(fallbackUrl));
      return u.hostname.replace(/^www\./i, '') + (u.pathname !== '/' ? u.pathname.slice(0, 30) : '');
    } catch {
      return '未命名收藏';
    }
  }

  function normalizeBookmarkItem(raw) {
    const url = normalizeUrl(raw.url || '');
    if (!url) return null;
    const content = String(raw.content || '').trim();
    const author = String(raw.author || '').trim().replace(/^@+/, '');
    const platform = raw.platform || detectPlatformFromUrl(url);
    const mediaType = raw.mediaType || detectMediaType(url, platform, content);
    const now = Date.now();
    const postDate = parseTimestamp(raw.postDate) || now;
    const createdAt = parseTimestamp(raw.createdAt) || now;

    const tagSet = new Set();
    const tags = [];
    const pushTag = (tag) => {
      const cleaned = String(tag || '').trim().replace(/^#+/, '').trim();
      if (cleaned && cleaned.length <= 28 && !tagSet.has(cleaned.toLowerCase())) {
        tagSet.add(cleaned.toLowerCase());
        tags.push(cleaned);
      }
    };
    if (Array.isArray(raw.tags)) raw.tags.forEach(pushTag);
    extractHashtags(content, 5).forEach(pushTag);

    return {
      id: raw.id || `ext_${now}_${Math.random().toString(36).slice(2, 7)}`,
      title: buildTitle(raw.title, content, url),
      content,
      url,
      author,
      folderId: raw.folderId || null,
      tags: tags.slice(0, 8),
      note: String(raw.note || '').trim(),
      likes: parseLikesCount(raw.likes),
      starred: Boolean(raw.starred),
      platform,
      mediaType,
      postDate,
      createdAt,
      _topicTag: String(raw._topicTag || '').trim(),
      _canonicalUrl: canonicalUrl(url),
      _source: raw._source || 'dom'
    };
  }

  // 合併同一 URL 的網路層與 DOM 層資料（網路層結構化內文優先，避免被 DOM 雜訊覆蓋）
  function mergeBookmarkItems(existing, incoming) {
    if (!existing) return incoming;
    if (!incoming) return existing;

    const exNet = existing._source === 'network';
    const inNet = incoming._source === 'network';

    const preferIncomingUrl =
      (incoming.url.includes('xsec_token=') && !existing.url.includes('xsec_token=')) ||
      (inNet && !exNet && incoming.url.length >= existing.url.length);

    let content = existing.content;
    if (inNet && !exNet) {
      content = incoming.content || existing.content;
    } else if (exNet && !inNet) {
      content = existing.content || incoming.content;
    } else {
      content = incoming.content.length > existing.content.length ? incoming.content : existing.content;
    }

    let rawTitle = existing.title;
    if (inNet && !exNet && incoming.title && incoming.title !== '未命名收藏') {
      rawTitle = incoming.title;
    } else if (exNet && !inNet && existing.title && existing.title !== '未命名收藏') {
      rawTitle = existing.title;
    } else if (!existing.title || existing.title === '未命名收藏') {
      rawTitle = incoming.title;
    } else if (incoming.title && incoming.title !== '未命名收藏' && incoming.content.length > existing.content.length) {
      rawTitle = incoming.title;
    }

    const author = incoming.author || existing.author;
    const likes = Math.max(existing.likes || 0, incoming.likes || 0);
    const postDate = (inNet && incoming.postDate)
      ? incoming.postDate
      : (existing.postDate || incoming.postDate);

    const tagSet = new Set();
    const tags = [];
    [...(existing.tags || []), ...(incoming.tags || [])].forEach(t => {
      if (t && !tagSet.has(t.toLowerCase())) {
        tagSet.add(t.toLowerCase());
        tags.push(t);
      }
    });

    const note = incoming.note || existing.note || '';
    const topicTag = (inNet && incoming._topicTag) ? incoming._topicTag : (existing._topicTag || incoming._topicTag || '');
    const mediaType = inNet ? (incoming.mediaType || existing.mediaType) : (existing.mediaType || incoming.mediaType);
    const finalUrl = preferIncomingUrl ? incoming.url : existing.url;

    return {
      ...existing,
      url: finalUrl,
      title: buildTitle(rawTitle, content, finalUrl),
      content,
      author,
      likes,
      postDate,
      tags: tags.slice(0, 8),
      note,
      mediaType,
      _topicTag: topicTag,
      _source: exNet || inNet ? 'network' : 'dom'
    };
  }

  function buildExportPayload(items) {
    const cleanBookmarks = items.map(item => {
      const { _canonicalUrl, _source, _topicTag, ...rest } = item;
      return rest;
    });
    const usedCustomKeys = new Set(
      cleanBookmarks
        .map(b => b.platform)
        .filter(p => Boolean(CUSTOM_PLATFORM_DEFS[p]))
    );
    const customPlatforms = [...usedCustomKeys].map(k => CUSTOM_PLATFORM_DEFS[k]);

    return {
      app: '拾光書籤',
      version: 6,
      exportedAt: new Date().toISOString(),
      source: 'shiguang-chrome-extension',
      folders: [],
      bookmarks: cleanBookmarks,
      trash: [],
      customTagOrder: [],
      customPlatforms,
      platformOrder: []
    };
  }

  globalScope.ShiguangNormalize = {
    DEFAULT_APP_URL,
    CUSTOM_PLATFORM_DEFS,
    SUPPORTED_PLATFORMS,
    normalizeUrl,
    canonicalUrl,
    detectPlatformFromUrl,
    detectCollectorId,
    detectMediaType,
    parseLikesCount,
    parseTimestamp,
    extractHashtags,
    buildTitle,
    normalizeBookmarkItem,
    mergeBookmarkItems,
    buildExportPayload
  };
})(typeof self !== 'undefined' ? self : window);
