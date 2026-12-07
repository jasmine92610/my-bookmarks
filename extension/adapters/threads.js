/* =========================================================
   Threads 收藏夾 Adapter（網路層 GraphQL + DOM 雙引擎）
   已處理：過濾發文者帳號、主題標籤（另存 _topicTag 供資料夾自動辨識）、
   「正在回覆 @...」、串文頁碼（如 1/294、2/2）與互動數字雜訊。
========================================================= */
(function initThreadsAdapter(globalScope) {
  const N = globalScope.ShiguangNormalize;
  globalScope.ShiguangAdapters = globalScope.ShiguangAdapters || {};

  function escapeRegex(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // 防禦性清洗：移除可能黏在開頭的發文者帳號、主題標籤、回覆標頭，以及尾端的頁碼與讚數
  function sanitizeThreadsText(rawText, author, topicTag) {
    let text = String(rawText || '').replace(/\r\n/g, '\n').trim();
    if (!text) return '';

    const cleanAuthor = String(author || '').trim().replace(/^@+/, '');
    const cleanTopic = String(topicTag || '').trim();

    // 1. 移除開頭重複黏著的發文者帳號（例如 "kangaroo.9614871香水..."）
    if (cleanAuthor) {
      const authorRe = new RegExp(`^@?${escapeRegex(cleanAuthor)}(?:\\s*[·•>›]\\s*|\\s*)`, 'i');
      text = text.replace(authorRe, '').trim();
    }

    // 2. 移除開頭的「正在回覆 @xxx」/「Replying to @xxx」
    text = text
      .replace(/^(?:正在回覆|回覆|Replying to)\s*@?[A-Za-z0-9._]+(?:\s*(?:和|與|and)\s*@?[A-Za-z0-9._]+)*\s*/i, '')
      .trim();

    // 3. 移除開頭黏著的 Threads 主題標籤（例如 "電影票出售10/4..."、"iOS 27捷徑..."）
    if (cleanTopic) {
      const topicRe = new RegExp(`^${escapeRegex(cleanTopic)}(?:\\s*[·•>›]\\s*|\\s*)`, 'i');
      text = text.replace(topicRe, '').trim();
    }

    // 4. 逐行過濾純 UI 雜訊、串文進度（1/294、2/2）與純互動數字
    const uiNoise = new Set([
      '追蹤', '已追蹤', '追蹤中', 'Follow', 'Following', '翻譯', 'Translate',
      '查看原文', 'See original', '回覆', '轉發', '分享', '讚', '更多',
      '已儲存', 'Saved', '作者', 'Author', '已驗證', 'Verified',
      '顯示翻譯', '查看翻譯', 'See translation', '原文', '置頂', 'Pinned'
    ]);

    const cleanedLines = text
      .split('\n')
      .map(line => line
        // 僅移除行尾的串文頁碼（例如 " 1/294"、" 2/2"），條件為 1 <= a <= b 且 b >= 2，避免誤刪日期（如 10/4）或價格（如 $50/1）
        .replace(/\s+(\d{1,3})\s*\/\s*(\d{1,4})\s*$/g, (m, a, b) => {
          const na = Number(a), nb = Number(b);
          return (na >= 1 && nb >= 2 && na <= nb) ? '' : m;
        })
        .trim()
      )
      .filter(line => {
        if (!line) return false;
        if (uiNoise.has(line)) return false;
        if (cleanAuthor && (line.toLowerCase() === cleanAuthor.toLowerCase() || line.toLowerCase() === '@' + cleanAuthor.toLowerCase())) return false;
        if (cleanTopic && line.toLowerCase() === cleanTopic.toLowerCase()) return false;
        if (/^(?:正在回覆|Replying to)\s*@?[A-Za-z0-9._]+$/i.test(line)) return false;
        const pageOnly = line.match(/^(\d{1,3})\s*\/\s*(\d{1,4})$/);
        if (pageOnly && Number(pageOnly[1]) >= 1 && Number(pageOnly[2]) >= 2 && Number(pageOnly[1]) <= Number(pageOnly[2])) return false;
        if (/^[\d.,]+\s*(小時|分鐘|秒|天|週|月|年|h|m|s|d|w|萬|万|K|M)?$/i.test(line)) return false;
        if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(line)) return false;
        return true;
      });

    // 5. 移除最後一行尾端偶發附帶的獨立大數字讚數（例如 "...選手如下： 2,667"）
    if (cleanedLines.length > 0) {
      const last = cleanedLines[cleanedLines.length - 1];
      cleanedLines[cleanedLines.length - 1] = last
        .replace(/(?:^|\s+)\d{1,3}(?:,\d{3})+\s*$/, '')
        .trim();
    }

    return [...new Set(cleanedLines.filter(Boolean))].join('\n').trim();
  }

  function walkForPosts(node, results, visited, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 22 || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const item of node) walkForPosts(item, results, visited, depth + 1);
      return;
    }

    // 偵測 Threads 貼文物件
    const code = node.code || node.shortcode;
    const username = node.user?.username || node.owner?.username || '';
    const hasThreadsSignals = Boolean(
      node.text_post_app_info ||
      node.caption ||
      typeof node.like_count === 'number' ||
      node.taken_at
    );

    if (typeof code === 'string' && code.length >= 6 && hasThreadsSignals) {
      const topicTag = String(
        node.text_post_app_info?.tag_header?.display_name ||
        node.text_post_app_info?.special_effects_enabled_str ||
        ''
      ).trim();

      const textParts = [];
      if (node.caption?.text) textParts.push(String(node.caption.text).trim());
      if (!textParts.length && Array.isArray(node.text_post_app_info?.text_fragments?.fragments)) {
        const fragText = node.text_post_app_info.text_fragments.fragments
          .filter(f => f && f.fragment_type !== 'tag_header')
          .map(f => f.plaintext || f.text || '')
          .join('')
          .trim();
        if (fragText) textParts.push(fragText);
      }

      const rawContent = textParts.join('\n\n').trim();
      const content = sanitizeThreadsText(rawContent, username, topicTag);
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
        author: username,
        likes: node.like_and_view_counts_disabled ? 0 : (node.like_count || 0),
        postDate: node.taken_at || 0,
        platform: 'threads',
        mediaType: hasVideo ? 'video' : 'social',
        _topicTag: topicTag,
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
    if (!/\/saved/i.test(location.pathname)) return [];
    const found = [];
    walkForPosts(payload, found, new WeakSet(), 0);
    return found.map(N.normalizeBookmarkItem).filter(Boolean);
  }

  function extractTopicTagFromDom(container) {
    if (!container) return '';
    // Threads 的主題標籤通常是連往 /search?...serp_type=tags 或帶有 > 符號旁的短連結
    const tagLink = container.querySelector(
      'a[href*="serp_type=tags"], a[href*="/search?q="], a[href*="/tag/"]'
    );
    if (tagLink) {
      const t = (tagLink.textContent || '').trim();
      if (t && t.length <= 30 && !t.startsWith('#') && !t.startsWith('@')) {
        return t;
      }
    }
    return '';
  }

  function extractCleanDomBody(container, author, topicTag) {
    if (!container) return '';

    const clone = container.cloneNode(true);

    // 1. 移除所有發文者大頭貼／名稱連結（連向 /@xxx 但非貼文 /post/ 的連結）
    clone.querySelectorAll('a[href]').forEach(el => {
      const href = el.getAttribute('href') || '';
      const txt = (el.textContent || '').trim();
      const isProfileLink = /^\/@[^/?#]+\/?$/.test(href) || /^https?:\/\/[^/]+\/@[^/?#]+\/?$/.test(href);
      const isTopicTagLink = href.includes('serp_type=tags') || href.includes('/search?q=') || href.includes('/tag/');
      const isTimeLink = Boolean(el.querySelector('time')) || /^\d+\s*(秒|分鐘|小時|天|週|月|年|[smhdw])$/i.test(txt);

      if (isProfileLink || isTopicTagLink || isTimeLink) {
        el.remove();
      }
    });

    // 2. 移除按鈕列、圖示、時間與隱藏輔助文字
    clone.querySelectorAll('button, svg, time, [role="button"], [aria-hidden="true"]').forEach(el => {
      const txt = (el.textContent || '').trim();
      // 保留可能的長文展開區域，只移除短按鈕或空圖示
      if (!txt || txt.length <= 24) el.remove();
    });

    // 3. 優先逐塊讀取 dir="auto" 的文字段落，避免 detached DOM 的 textContent 把相鄰節點無縫黏在一起
    const blocks = [];
    const dirNodes = clone.querySelectorAll('div[dir="auto"], span[dir="auto"]');
    const picked = new Set();

    dirNodes.forEach(node => {
      // 略過已被父層收錄的巢狀節點
      let p = node.parentElement;
      while (p && p !== clone) {
        if (picked.has(p)) return;
        p = p.parentElement;
      }
      // 跳過只包著其他 dir="auto" 且沒有直接文字的容器
      const hasChildDir = node.querySelector('div[dir="auto"], span[dir="auto"]');
      if (hasChildDir) {
        const directText = [...node.childNodes]
          .filter(n => n.nodeType === 3)
          .map(n => n.textContent.trim())
          .join('');
        if (!directText) return;
      }
      picked.add(node);
      const t = (node.textContent || '').trim();
      if (t) blocks.push(t);
    });

    const rawText = blocks.length > 0
      ? blocks.join('\n')
      : (clone.textContent || '').trim();

    let cleaned = sanitizeThreadsText(rawText, author, topicTag);

    // 4. 若是純圖片貼文（無內文），嘗試從非大頭貼的圖片 alt 取得描述，避免標題只剩網址
    if (!cleaned) {
      const imgs = container.querySelectorAll('img[alt]');
      for (const img of imgs) {
        const alt = (img.getAttribute('alt') || '').trim();
        if (!alt || alt.length < 4) continue;
        if (/大頭貼|profile picture|avatar/i.test(alt)) continue;
        cleaned = alt;
        break;
      }
    }

    return cleaned;
  }

  function extractDomLikes(container) {
    if (!container) return 0;
    const likeEl = container.querySelector(
      'svg[aria-label="讚"], svg[aria-label="取消讚"], svg[aria-label="Like"], svg[aria-label="Unlike"], [aria-label*="讚"], [aria-label*="Like"]'
    );
    if (!likeEl) return 0;
    const btn = likeEl.closest('[role="button"], button') || likeEl.parentElement;
    const text = (btn?.textContent || '').trim();
    return text ? N.parseLikesCount(text) : 0;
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

      // 優先鎖定包含 <time> 的貼文主連結，避免抓到內文裡附帶的引用連結或空卡片
      const isPrimaryTimeLink = Boolean(a.querySelector('time'));

      // 往上找最接近的單篇貼文容器
      let container = a.closest('[data-pressable-container="true"]') || a.closest('article');
      if (!container) {
        let cur = a.parentElement;
        for (let i = 0; i < 8 && cur; i++) {
          const textLen = (cur.textContent || '').trim().length;
          const postCount = cur.querySelectorAll('a[href*="/post/"]').length;
          if (textLen > 20 && postCount <= 3) {
            container = cur;
            break;
          }
          cur = cur.parentElement;
        }
      }

      // 若該連結沒有時間戳且容器內已經有其他主連結（通常是引用貼文或圖片跳轉連結），略過以免產生空標題卡片
      if (!isPrimaryTimeLink && container) {
        const primaryInContainer = container.querySelector('a[href*="/post/"] time');
        if (primaryInContainer && !a.contains(primaryInContainer)) return;
      }

      seen.add(url);

      const timeEl = container?.querySelector('time[datetime]') || a.querySelector('time[datetime]');
      const postDate = timeEl?.getAttribute('datetime') || 0;
      const topicTag = extractTopicTagFromDom(container);
      const content = extractCleanDomBody(container, author, topicTag);
      const likes = extractDomLikes(container);

      const item = N.normalizeBookmarkItem({
        url,
        author,
        content,
        postDate,
        likes,
        platform: 'threads',
        mediaType: container?.querySelector('video') ? 'video' : 'social',
        _topicTag: topicTag,
        _source: 'dom'
      });
      if (item) items.push(item);
    });

    return items;
  }

  globalScope.ShiguangAdapters.threads = {
    id: 'threads',
    parseNetworkPayload,
    extractFromDom,
    sanitizeThreadsText
  };
})(window);
