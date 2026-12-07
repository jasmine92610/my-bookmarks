/* =========================================================
   Facebook 已儲存（Saved）Adapter（GraphQL + DOM 雙引擎）
========================================================= */
(function initFacebookAdapter(globalScope) {
  const N = globalScope.ShiguangNormalize;
  globalScope.ShiguangAdapters = globalScope.ShiguangAdapters || {};

  function unwrapFacebookRedirect(rawUrl) {
    if (!rawUrl) return '';
    try {
      const u = new URL(rawUrl, location.origin);
      if ((u.hostname === 'l.facebook.com' || u.hostname === 'lm.facebook.com') && u.searchParams.get('u')) {
        return u.searchParams.get('u');
      }
      // 清除 FB 追蹤參數
      ['__cft__[0]', '__tn__', 'ref', 'fs', 'mibextid'].forEach(k => u.searchParams.delete(k));
      return u.toString();
    } catch {
      return rawUrl;
    }
  }

  function isValidSavedTargetUrl(url) {
    if (!url || !/^https?:\/\//i.test(url)) return false;
    try {
      const u = new URL(url);
      const path = u.pathname.toLowerCase();
      // 過濾掉 FB 自己的導覽列與「已儲存」頁面連結本身
      if (u.hostname.includes('facebook.com')) {
        if (path === '/' || path.startsWith('/saved') || path.startsWith('/notifications') ||
            path.startsWith('/messages') || path.startsWith('/settings') || path.startsWith('/help') ||
            path.startsWith('/privacy') || path.startsWith('/bookmarks')) {
          return false;
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  function walkForSavedItems(node, results, visited, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 20 || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const el of node) walkForSavedItems(el, results, visited, depth + 1);
      return;
    }

    // Facebook Saved GraphQL 節點特徵（savable / global_title / savable_url 等）
    const rawUrl =
      node.savable_url ||
      node.savable?.url ||
      node.savable_default_url ||
      (node.__typename && /Savable|SavedItem/i.test(node.__typename) ? (node.url || node.permalink_url) : '');

    if (typeof rawUrl === 'string' && rawUrl) {
      const cleanUrl = unwrapFacebookRedirect(rawUrl);
      if (isValidSavedTargetUrl(cleanUrl)) {
        const title =
          node.savable_title?.text ||
          node.global_title?.text ||
          node.title?.text ||
          node.savable?.name ||
          '';
        const content =
          node.savable_subtitle?.text ||
          node.savable_description?.text ||
          node.message?.text ||
          node.savable?.message?.text ||
          '';
        const author =
          node.savable_actors?.[0]?.name ||
          node.savable?.actors?.[0]?.name ||
          node.owner?.name ||
          '';
        const colName =
          node.collections?.nodes?.[0]?.name ||
          node.saved_collection?.name ||
          '';
        const ts =
          node.saved_time ||
          node.creation_time ||
          node.savable?.creation_time ||
          0;

        const item = N.normalizeBookmarkItem({
          url: cleanUrl,
          title,
          content: content || title,
          author,
          tags: colName ? [colName] : [],
          postDate: ts,
          platform: N.detectPlatformFromUrl(cleanUrl),
          _source: 'network'
        });
        if (item) results.push(item);
      }
    }

    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') {
        walkForSavedItems(val, results, visited, depth + 1);
      }
    }
  }

  function parseNetworkPayload(reqUrl, payload) {
    if (!/\/saved/i.test(location.pathname)) return [];
    const results = [];
    walkForSavedItems(payload, results, new WeakSet(), 0);
    return results;
  }

  function extractFromDom() {
    if (!/\/saved/i.test(location.pathname)) return [];
    const items = [];
    const seen = new Set();
    const main = document.querySelector('[role="main"]') || document.body;

    // 找出 Facebook 已儲存清單中的目標連結
    const anchors = main.querySelectorAll('a[href]');
    anchors.forEach((a) => {
      const rawHref = a.getAttribute('href') || '';
      if (!rawHref || rawHref === '#' || rawHref.startsWith('javascript:')) return;
      const fullUrl = unwrapFacebookRedirect(new URL(rawHref, location.origin).toString());
      if (!isValidSavedTargetUrl(fullUrl)) return;

      // 優先抓貼文、影片、Reels、外部文章連結
      const isContentLink =
        !fullUrl.includes('facebook.com') ||
        /\/(posts|permalink|watch|reel|videos|photo|groups\/[^/]+\/posts|groups\/[^/]+\/permalink|story\.php|permalink\.php)/i.test(fullUrl);
      if (!isContentLink) return;

      const text = (a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length < 2) return;
      // 略過純按鈕文字
      if (/^(加入收藏|新增到收藏|分享|查看更多|取消儲存|Add to Collection|Share|See more)$/i.test(text)) return;

      const canon = N.canonicalUrl(fullUrl);
      if (seen.has(canon)) return;
      seen.add(canon);

      // 嘗試從相鄰卡片區塊抓作者與分類資訊
      let card = a.parentElement;
      for (let i = 0; i < 6 && card && card !== main; i++) {
        if ((card.innerText || '').length > text.length + 10 && card.querySelectorAll('a[href]').length <= 8) {
          break;
        }
        card = card.parentElement;
      }

      const cardText = (card?.innerText || '').trim();
      let author = '';
      const savedFromMatch = cardText.match(/(?:儲存自|Saved from)\s+([^\n·]+?)(?:的貼文|的影片|'s post|'s video|\n|$)/i);
      if (savedFromMatch) author = savedFromMatch[1].trim();

      const item = N.normalizeBookmarkItem({
        url: fullUrl,
        title: text,
        content: text,
        author,
        platform: N.detectPlatformFromUrl(fullUrl),
        _source: 'dom'
      });
      if (item) items.push(item);
    });

    return items;
  }

  globalScope.ShiguangAdapters.facebook = {
    id: 'facebook',
    parseNetworkPayload,
    extractFromDom
  };
})(window);
