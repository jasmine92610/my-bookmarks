/* =========================================================
   X (Twitter) 書籤 Adapter（GraphQL Bookmarks + DOM 雙引擎）
========================================================= */
(function initXAdapter(globalScope) {
  const N = globalScope.ShiguangNormalize;
  globalScope.ShiguangAdapters = globalScope.ShiguangAdapters || {};

  function extractTweetObj(rawResult) {
    if (!rawResult || typeof rawResult !== 'object') return null;
    // X 有時會把推文包在 TweetWithVisibilityResults.tweet 裡
    const tweet = rawResult.__typename === 'TweetWithVisibilityResults' && rawResult.tweet
      ? rawResult.tweet
      : rawResult;

    const legacy = tweet.legacy;
    const restId = tweet.rest_id || legacy?.id_str;
    if (!restId || !legacy) return null;

    const userRes = tweet.core?.user_results?.result;
    const screenName =
      userRes?.core?.screen_name ||
      userRes?.legacy?.screen_name ||
      '';

    // X Premium 長文存在 note_tweet 裡
    const noteText = tweet.note_tweet?.note_tweet_results?.result?.text || '';
    let content = (noteText || legacy.full_text || '').trim();

    // 將短網址 t.co 還原成實際展開網址，方便閱讀
    const urls = legacy.entities?.urls || [];
    for (const u of urls) {
      if (u.url && u.expanded_url) {
        content = content.replaceAll(u.url, u.expanded_url);
      }
    }

    const hashtags = (legacy.entities?.hashtags || [])
      .map(h => h?.text)
      .filter(Boolean);

    const mediaList = legacy.extended_entities?.media || legacy.entities?.media || [];
    const hasVideo = mediaList.some(m => m.type === 'video' || m.type === 'animated_gif');
    const url = screenName
      ? `https://x.com/${screenName}/status/${restId}`
      : `https://x.com/i/status/${restId}`;

    return N.normalizeBookmarkItem({
      url,
      content,
      author: screenName,
      tags: hashtags,
      likes: legacy.favorite_count || 0,
      postDate: legacy.created_at || 0,
      platform: 'custom_x',
      mediaType: hasVideo ? 'video' : 'social',
      _source: 'network'
    });
  }

  function walkForTweets(node, results, visited, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 22 || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const el of node) walkForTweets(el, results, visited, depth + 1);
      return;
    }

    if (node.tweet_results?.result) {
      const item = extractTweetObj(node.tweet_results.result);
      if (item) results.push(item);
      // 不再深入 quoted_status_result，避免把被引用推文當作獨立書籤
      return;
    }

    for (const [k, val] of Object.entries(node)) {
      if (k === 'quoted_status_result' || k === 'retweeted_status_result') continue;
      if (val && typeof val === 'object') {
        walkForTweets(val, results, visited, depth + 1);
      }
    }
  }

  function parseNetworkPayload(reqUrl, payload) {
    if (!/bookmark/i.test(reqUrl) && !/\/i\/bookmarks/i.test(location.pathname)) return [];
    const results = [];
    walkForTweets(payload, results, new WeakSet(), 0);
    return results;
  }

  function extractFromDom() {
    if (!/\/i\/bookmarks/i.test(location.pathname)) return [];
    const items = [];
    const seen = new Set();
    const articles = document.querySelectorAll('article[data-testid="tweet"]');

    articles.forEach((article) => {
      const statusLink = article.querySelector('a[href*="/status/"] time')?.closest('a') ||
        article.querySelector('a[href*="/status/"]');
      if (!statusLink) return;

      const href = statusLink.getAttribute('href') || '';
      const m = href.match(/\/([^/?#]+)\/status\/(\d+)/);
      if (!m) return;

      const author = m[1];
      const statusId = m[2];
      const url = `https://x.com/${author}/status/${statusId}`;
      if (seen.has(url)) return;
      seen.add(url);

      const textEl = article.querySelector('[data-testid="tweetText"]');
      const content = (textEl?.innerText || textEl?.textContent || '').trim();

      const timeEl = article.querySelector('time[datetime]');
      const postDate = timeEl?.getAttribute('datetime') || 0;

      const likeEl = article.querySelector('[data-testid="like"], [data-testid="unlike"]');
      const likes = N.parseLikesCount(likeEl?.getAttribute('aria-label') || likeEl?.textContent || '');

      const hasVideo = Boolean(article.querySelector('[data-testid="videoPlayer"], video'));

      const item = N.normalizeBookmarkItem({
        url,
        content,
        author,
        likes,
        postDate,
        platform: 'custom_x',
        mediaType: hasVideo ? 'video' : 'social',
        _source: 'dom'
      });
      if (item) items.push(item);
    });

    return items;
  }

  globalScope.ShiguangAdapters.x = {
    id: 'x',
    parseNetworkPayload,
    extractFromDom
  };
})(window);
