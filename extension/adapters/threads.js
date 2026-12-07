/* =========================================================
   Threads 收藏夾 Adapter（網路層 GraphQL + DOM 雙引擎）
========================================================= */
(function initThreadsAdapter(globalScope) {
  const N = globalScope.ShiguangNormalize;
  globalScope.ShiguangAdapters = globalScope.ShiguangAdapters || {};

  function walkForPosts(node, results, visited, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 22 || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const item of node) walkForPosts(item, results, visited, depth + 1);
      return;
    }

    // 偵測 Threads 貼文物件
    const code = node.code || node.shortcode;
    const username = node.user?.username || node.owner?.username;
    const hasThreadsSignals = Boolean(
      node.text_post_app_info ||
      node.caption ||
      typeof node.like_count === 'number' ||
      node.taken_at
    );

    if (typeof code === 'string' && code.length >= 6 && hasThreadsSignals) {
      const textParts = [];
      if (node.caption?.text) textParts.push(String(node.caption.text).trim());
      if (Array.isArray(node.text_post_app_info?.text_fragments?.fragments)) {
        const fragText = node.text_post_app_info.text_fragments.fragments
          .map(f => f?.plaintext || f?.text || '')
          .join('')
          .trim();
        if (fragText && !textParts.includes(fragText)) textParts.push(fragText);
      }
      const content = textParts.join('\n\n').trim();
      const url = username
        ? `https://www.threads.com/@${username}/post/${code}`
        : `https://www.threads.com/t/${code}`;

      const hasVideo = Boolean(
        node.video_versions?.length ||
        node.media_type === 2 ||
        node.carousel_media?.some(m => m?.video_versions?.length)
      );

      results.push({
        url,
        content,
        title: '',
        author: username || '',
        likes: node.like_and_view_counts_disabled ? 0 : (node.like_count || 0),
        postDate: node.taken_at || 0,
        platform: 'threads',
        mediaType: hasVideo ? 'video' : 'social',
        _source: 'network'
      });
    }

    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') {
        walkForPosts(val, results, visited, depth + 1);
      }
    }
  }

  function parseNetworkPayload(reqUrl, payload) {
    // 確保在已儲存頁或含 saved 相關回應時擷取，避免抓到側欄推薦
    if (!/\/saved/i.test(location.pathname)) return [];
    const found = [];
    walkForPosts(payload, found, new WeakSet(), 0);
    return found.map(N.normalizeBookmarkItem).filter(Boolean);
  }

  function cleanDomText(container, author) {
    const clone = container.cloneNode(true);
    // 移除按鈕與無關導覽文字
    clone.querySelectorAll('button, svg, time, [role="button"][aria-label]').forEach(el => {
      // 保留展開文字內容，只移除常見動作按鈕
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length <= 12) el.remove();
    });

    const uiNoise = new Set([
      '追蹤', '已追蹤', '追蹤中', 'Follow', 'Following', '翻譯', 'Translate',
      '查看原文', 'See original', '回覆', '轉發', '分享', '讚', '更多',
      '已儲存', 'Saved', '作者', 'Author'
    ]);

    const lines = (clone.innerText || clone.textContent || '')
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => {
        if (!l) return false;
        if (uiNoise.has(l)) return false;
        if (author && (l === author || l === '@' + author)) return false;
        if (/^[\d.,]+\s*(小時|分鐘|天|週|月|年|h|m|d|w|萬|K|M)?$/i.test(l)) return false;
        return true;
      });

    return [...new Set(lines)].join('\n').trim();
  }

  function extractFromDom() {
    const items = [];
    const seen = new Set();
    const postLinks = document.querySelectorAll('a[href*="/post/"]');

    postLinks.forEach((a) => {
      const href = a.getAttribute('href') || '';
      const m = href.match(/\/@([^/?#]+)\/post\/([A-Za-z0-9_-]+)/);
      if (!m) return;
      const author = m[1];
      const code = m[2];
      const url = `https://www.threads.com/@${author}/post/${code}`;
      if (seen.has(url)) return;
      seen.add(url);

      // 往上找最接近的單篇貼文容器
      let container = a.closest('[data-pressable-container="true"]') || a.closest('article');
      if (!container) {
        let cur = a.parentElement;
        for (let i = 0; i < 8 && cur; i++) {
          const textLen = (cur.textContent || '').trim().length;
          const postCount = cur.querySelectorAll('a[href*="/post/"]').length;
          if (textLen > 20 && postCount <= 2) {
            container = cur;
            break;
          }
          cur = cur.parentElement;
        }
      }

      const timeEl = container?.querySelector('time[datetime]') || a.querySelector('time[datetime]');
      const postDate = timeEl?.getAttribute('datetime') || 0;
      const content = container ? cleanDomText(container, author) : '';

      let likes = 0;
      if (container) {
        const likeBtn = container.querySelector('[aria-label*="讚"], [aria-label*="Like"], [aria-label*="like"]');
        if (likeBtn) {
          const labelOrText = likeBtn.parentElement?.textContent || likeBtn.getAttribute('aria-label') || '';
          likes = N.parseLikesCount(labelOrText);
        }
      }

      const item = N.normalizeBookmarkItem({
        url,
        author,
        content,
        postDate,
        likes,
        platform: 'threads',
        mediaType: container?.querySelector('video') ? 'video' : 'social',
        _source: 'dom'
      });
      if (item) items.push(item);
    });

    return items;
  }

  globalScope.ShiguangAdapters.threads = {
    id: 'threads',
    parseNetworkPayload,
    extractFromDom
  };
})(window);
