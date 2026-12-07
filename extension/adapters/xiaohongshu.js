/* =========================================================
   小紅書收藏夾 Adapter（API 攔截 + DOM 雙引擎）
========================================================= */
(function initXiaohongshuAdapter(globalScope) {
  const N = globalScope.ShiguangNormalize;
  globalScope.ShiguangAdapters = globalScope.ShiguangAdapters || {};

  function buildXhsUrl(noteId, xsecToken) {
    if (!noteId) return '';
    const base = `https://www.xiaohongshu.com/explore/${noteId}`;
    return xsecToken
      ? `${base}?xsec_token=${encodeURIComponent(xsecToken)}&xsec_source=pc_collect`
      : base;
  }

  function parseNetworkPayload(reqUrl, payload) {
    // 僅解析收藏列表 API，避免抓到首頁推薦筆記
    if (!/\/note\/collect/i.test(reqUrl)) return [];
    const notes = payload?.data?.notes || payload?.notes || [];
    if (!Array.isArray(notes)) return [];

    return notes.map((note) => {
      const noteId = note.note_id || note.id;
      if (!noteId) return null;
      const xsecToken = note.xsec_token || '';
      const url = buildXhsUrl(noteId, xsecToken);
      const title = String(note.display_title || note.title || '').trim();
      const desc = String(note.desc || '').trim();
      const author = note.user?.nickname || note.user?.nick_name || '';
      const likes = N.parseLikesCount(note.interact_info?.liked_count ?? note.likes ?? 0);
      const isVideo = note.type === 'video';

      return N.normalizeBookmarkItem({
        url,
        title: title || desc.slice(0, 48),
        content: desc || title,
        author,
        likes,
        postDate: note.time || note.last_update_time || 0,
        platform: 'custom_xiaohongshu',
        mediaType: isVideo ? 'video' : 'image',
        _source: 'network'
      });
    }).filter(Boolean);
  }

  function extractFromDom() {
    const items = [];
    const seen = new Set();

    // 優先抓「收藏」面板內部的筆記卡片
    const collectPanel =
      document.querySelector('#userPosted .feeds-container') ||
      document.querySelector('[class*="collect"] .feeds-container') ||
      document.querySelector('.feeds-container') ||
      document;

    const cards = collectPanel.querySelectorAll('section.note-item, .note-item');
    cards.forEach((card) => {
      // 過濾不可見的舊分頁卡片
      if (card.offsetParent === null) return;

      const linkEl = card.querySelector('a.cover[href*="/explore/"], a[href*="/explore/"], a.cover[href*="/user/profile/"]');
      if (!linkEl) return;

      const rawHref = linkEl.getAttribute('href') || '';
      let fullUrl = '';
      try {
        const u = new URL(rawHref, location.origin);
        // 若是 /user/profile/<uid>/<noteId>?xsec_token=... 轉成標準 /explore/<noteId>
        const profMatch = u.pathname.match(/\/user\/profile\/[^/]+\/([a-f0-9]{16,32})/i);
        const expMatch = u.pathname.match(/\/explore\/([a-f0-9]{16,32})/i);
        const noteId = expMatch?.[1] || profMatch?.[1];
        if (!noteId) return;
        const token = u.searchParams.get('xsec_token') || '';
        fullUrl = buildXhsUrl(noteId, token);
      } catch {
        return;
      }

      const canon = N.canonicalUrl(fullUrl);
      if (seen.has(canon)) return;
      seen.add(canon);

      const titleEl = card.querySelector('.title span, .title, a.title');
      const title = (titleEl?.textContent || '').trim();
      const authorEl = card.querySelector('.author .name, .author-wrapper .name, .name');
      const author = (authorEl?.textContent || '').trim();
      const likeEl = card.querySelector('.like-wrapper .count, .count');
      const likes = N.parseLikesCount(likeEl?.textContent || '');
      const hasVideo = Boolean(card.querySelector('.play-icon, [class*="video"], svg[class*="play"]'));

      const item = N.normalizeBookmarkItem({
        url: fullUrl,
        title,
        content: title,
        author,
        likes,
        platform: 'custom_xiaohongshu',
        mediaType: hasVideo ? 'video' : 'image',
        _source: 'dom'
      });
      if (item) items.push(item);
    });

    return items;
  }

  globalScope.ShiguangAdapters.xiaohongshu = {
    id: 'xiaohongshu',
    parseNetworkPayload,
    extractFromDom
  };
})(window);
