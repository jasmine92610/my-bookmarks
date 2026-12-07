/* =========================================================
   拾光書籤收集器 — MAIN World 網路回應被動攔截器
   僅在支援的五大平台執行，不修改任何請求或回應，僅將
   書籤／收藏夾 API 的 JSON 回應轉交給隔離世界的收集器解析。
========================================================= */
(function initShiguangPageInterceptor() {
  if (window.__SHIGUANG_NET_INTERCEPTOR__) return;
  window.__SHIGUANG_NET_INTERCEPTOR__ = true;

  const HOST = location.hostname.toLowerCase();

  function isRelevantRequest(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    const u = rawUrl.toLowerCase();

    if (HOST.includes('x.com') || HOST.includes('twitter.com')) {
      return u.includes('/i/api/graphql/') && (
        u.includes('bookmark') || u.includes('timeline')
      );
    }
    if (HOST.includes('instagram.com')) {
      return u.includes('/api/v1/feed/saved') ||
        u.includes('/api/v1/feed/collection') ||
        u.includes('/api/v1/collections/') ||
        u.includes('/graphql/query') ||
        u.includes('/api/graphql');
    }
    if (HOST.includes('threads.net') || HOST.includes('threads.com')) {
      return u.includes('/api/graphql') || u.includes('/graphql/query');
    }
    if (HOST.includes('facebook.com')) {
      return u.includes('/api/graphql');
    }
    if (HOST.includes('xiaohongshu.com')) {
      return u.includes('/api/sns/web/v2/note/collect/page') ||
        u.includes('/api/sns/web/v1/note/collect') ||
        u.includes('/api/sns/web/v1/feed');
    }
    return false;
  }

  function parseMetaFriendlyJson(text) {
    if (!text || typeof text !== 'string') return [];
    const cleaned = text.replace(/^\s*for\s*\(\s*;\s*;\s*\)\s*;\s*/, '').trim();
    if (!cleaned) return [];

    // 嘗試單一 JSON 物件
    try {
      return [JSON.parse(cleaned)];
    } catch {
      // Meta / Threads / FB GraphQL 常回傳多行 NDJSON
      const results = [];
      const lines = cleaned.split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) continue;
        try {
          results.push(JSON.parse(trimmed));
        } catch {
          // skip unparseable line
        }
      }
      return results;
    }
  }

  let collectorReady = false;
  const earlyBuffer = [];
  const MAX_EARLY_BUFFER = 40;

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'SHIGUANG_EXT_COLLECTOR_READY') return;
    collectorReady = true;
    while (earlyBuffer.length > 0) {
      const msg = earlyBuffer.shift();
      window.postMessage(msg, '*');
    }
  });

  function dispatchToCollector(msg) {
    if (collectorReady) {
      window.postMessage(msg, '*');
    } else {
      earlyBuffer.push(msg);
      if (earlyBuffer.length > MAX_EARLY_BUFFER) earlyBuffer.shift();
    }
  }

  function emitPayload(url, text) {
    try {
      // 避免過大無關封包佔用記憶體（超過 8MB 直接跳過）
      if (!text || text.length > 8 * 1024 * 1024) return;
      const payloads = parseMetaFriendlyJson(text);
      if (!payloads.length) return;
      for (const payload of payloads) {
        dispatchToCollector({
          source: 'SHIGUANG_EXT_NET',
          url: String(url || ''),
          payload
        });
      }
    } catch {
      // never break host page
    }
  }

  // 1. 包裝 fetch
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function shiguangWrappedFetch(input, init) {
      const reqUrl = typeof input === 'string'
        ? input
        : (input && typeof input.url === 'string' ? input.url : '');

      const promise = origFetch.apply(this, arguments);
      if (isRelevantRequest(reqUrl)) {
        promise.then((res) => {
          try {
            if (!res || !res.ok) return;
            const ct = (res.headers && res.headers.get('content-type')) || '';
            if (ct && !ct.includes('json') && !ct.includes('javascript') && !ct.includes('text/plain')) return;
            res.clone().text().then((txt) => emitPayload(reqUrl, txt)).catch(() => {});
          } catch {
            // ignore
          }
        }).catch(() => {});
      }
      return promise;
    };
  }

  // 2. 包裝 XMLHttpRequest
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function shiguangWrappedOpen(method, url) {
    try {
      this.__sgUrl = typeof url === 'string' ? url : String(url || '');
    } catch {
      this.__sgUrl = '';
    }
    return origOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function shiguangWrappedSend() {
    try {
      if (this.__sgUrl && isRelevantRequest(this.__sgUrl)) {
        this.addEventListener('load', function onSgLoad() {
          try {
            if (this.status >= 200 && this.status < 300) {
              if (!this.responseType || this.responseType === 'text') {
                emitPayload(this.__sgUrl, this.responseText);
              } else if (this.responseType === 'json' && this.response) {
                dispatchToCollector({
                  source: 'SHIGUANG_EXT_NET',
                  url: this.__sgUrl,
                  payload: this.response
                });
              }
            }
          } catch {
            // ignore
          }
        });
      }
    } catch {
      // ignore
    }
    return origSend.apply(this, arguments);
  };
})();
