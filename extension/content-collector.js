/* =========================================================
   拾光書籤收集器 — 平台頁面收藏抓取控制器（Isolated World）
   整合：網路層緩衝 + DOM 即時掃描 + 擬人自動捲動 + 增量停止 + 懸浮進度條
========================================================= */
(function initShiguangContentCollector() {
  if (window.__SHIGUANG_CONTENT_COLLECTOR__) return;
  window.__SHIGUANG_CONTENT_COLLECTOR__ = true;

  const N = window.ShiguangNormalize;
  const Adapters = window.ShiguangAdapters || {};

  const collectorId = N.detectCollectorId(location.href);
  const adapter = collectorId ? Adapters[collectorId] : null;
  if (!adapter) return;

  // 被動網路快取（頁面一載入就持續收集，按下開始時立即合併）
  const networkMap = new Map();
  // 本次抓取已收集結果（canonicalUrl -> bookmarkItem）
  const collectedMap = new Map();

  let status = 'idle'; // 'idle' | 'running' | 'paused' | 'done'
  let stopReason = '';
  let config = {
    maxItems: 150,
    incremental: true,
    incrementalThreshold: 6
  };
  let knownUrls = new Set();
  let consecutiveKnown = 0;
  let staleCycles = 0;
  let lastScrollHeight = 0;
  let scrollTimer = null;

  // 監聽 MAIN world 轉發的網路 API 資料
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'SHIGUANG_EXT_NET') return;
    try {
      const parsed = adapter.parseNetworkPayload(ev.data.url || '', ev.data.payload);
      if (!Array.isArray(parsed) || !parsed.length) return;

      let addedOrUpdated = false;
      for (const item of parsed) {
        if (!item || !item._canonicalUrl) continue;
        const prevNet = networkMap.get(item._canonicalUrl);
        networkMap.set(item._canonicalUrl, N.mergeBookmarkItems(prevNet, item));

        if (status === 'running' || status === 'paused') {
          if (ingestItem(item)) addedOrUpdated = true;
        }
      }
      if (addedOrUpdated && (status === 'running' || status === 'paused')) {
        syncProgressToBackground();
        renderHud();
      }
    } catch {
      // ignore malformed payload
    }
  });

  // 通知 page-interceptor.js 可以釋放早期緩衝封包
  window.postMessage({ source: 'SHIGUANG_EXT_COLLECTOR_READY' }, '*');

  function ingestItem(item) {
    if (!item || !item._canonicalUrl) return false;
    const key = item._canonicalUrl;

    if (collectedMap.has(key)) {
      const merged = N.mergeBookmarkItems(collectedMap.get(key), item);
      collectedMap.set(key, merged);
      return false;
    }

    // 增量模式：檢查是否為拾光書籤已存在 URL
    if (config.incremental && knownUrls.has(key)) {
      consecutiveKnown++;
      return false;
    }

    consecutiveKnown = 0;
    collectedMap.set(key, item);
    return true;
  }

  function scanOnce() {
    let newlyAdded = 0;

    // 1. 先吸收網路快取
    for (const item of networkMap.values()) {
      if (config.maxItems > 0 && collectedMap.size >= config.maxItems) break;
      if (ingestItem(item)) newlyAdded++;
    }

    // 2. 再掃描當前可見 DOM（補齊 SSR 首屏與網路未攔截項目）
    try {
      const domItems = adapter.extractFromDom();
      for (const item of domItems) {
        if (config.maxItems > 0 && collectedMap.size >= config.maxItems) break;
        if (ingestItem(item)) newlyAdded++;
      }
    } catch {
      // ignore DOM edge errors
    }

    return newlyAdded;
  }

  function findScrollTarget() {
    // 優先使用 window，但若頁面主體在內部可捲動容器內則改捲動該容器
    const docEl = document.scrollingElement || document.documentElement;
    if (docEl.scrollHeight > window.innerHeight + 120) {
      return { isWindow: true, el: docEl };
    }
    const candidates = document.querySelectorAll('main, [role="main"], .feeds-container, #userPosted');
    for (const el of candidates) {
      const style = getComputedStyle(el);
      if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 80) {
        return { isWindow: false, el };
      }
    }
    return { isWindow: true, el: docEl };
  }

  function performHumanScroll() {
    const target = findScrollTarget();
    const step = Math.round(window.innerHeight * (0.72 + Math.random() * 0.25));
    if (target.isWindow) {
      window.scrollBy({ top: step, behavior: 'smooth' });
      return target.el.scrollHeight;
    } else {
      target.el.scrollBy({ top: step, behavior: 'smooth' });
      return target.el.scrollHeight;
    }
  }

  function scheduleNextTick() {
    clearTimeout(scrollTimer);
    if (status !== 'running') return;
    // 擬人隨機延遲 1.5s ~ 2.6s，降低平台限流風險
    const delay = 1500 + Math.floor(Math.random() * 1100);
    scrollTimer = setTimeout(runScrollTick, delay);
  }

  function runScrollTick() {
    if (status !== 'running') return;

    const added = scanOnce();
    syncProgressToBackground();
    renderHud();

    // 停止條件 1：達到數量上限
    if (config.maxItems > 0 && collectedMap.size >= config.maxItems) {
      finishCapture(`已達上限 ${config.maxItems} 筆`);
      return;
    }

    // 停止條件 2：增量模式下連續遇到多筆已收藏網址
    if (config.incremental && consecutiveKnown >= config.incrementalThreshold && added === 0) {
      finishCapture('已銜接上次收藏紀錄（增量停止）');
      return;
    }

    const currentHeight = performHumanScroll();
    if (added === 0 && Math.abs(currentHeight - lastScrollHeight) < 30) {
      staleCycles++;
    } else {
      staleCycles = 0;
    }
    lastScrollHeight = currentHeight;

    // 停止條件 3：連續 4 次捲動皆無新內容且頁面不再長高
    if (staleCycles >= 4) {
      finishCapture('已捲動至收藏夾底部');
      return;
    }

    scheduleNextTick();
  }

  async function startCapture(opts = {}) {
    config = {
      maxItems: typeof opts.maxItems === 'number' ? opts.maxItems : 150,
      incremental: opts.incremental !== false,
      incrementalThreshold: 6
    };

    // 讀取拾光書籤已匯入過的網址清單（供增量比對）
    try {
      const store = await chrome.storage.local.get(['knownUrls']);
      knownUrls = new Set(Array.isArray(store.knownUrls) ? store.knownUrls : []);
    } catch {
      knownUrls = new Set();
    }

    if (opts.reset !== false) {
      collectedMap.clear();
    }
    status = 'running';
    stopReason = '';
    consecutiveKnown = 0;
    staleCycles = 0;
    lastScrollHeight = (document.scrollingElement || document.documentElement).scrollHeight;

    scanOnce();
    syncProgressToBackground();
    renderHud();

    if (config.maxItems > 0 && collectedMap.size >= config.maxItems) {
      finishCapture(`已達上限 ${config.maxItems} 筆`);
      return;
    }

    scheduleNextTick();
  }

  function pauseCapture() {
    if (status !== 'running') return;
    status = 'paused';
    clearTimeout(scrollTimer);
    syncProgressToBackground();
    renderHud();
  }

  function resumeCapture() {
    if (status !== 'paused') return;
    status = 'running';
    staleCycles = 0;
    syncProgressToBackground();
    renderHud();
    scheduleNextTick();
  }

  function finishCapture(reason = '已停止抓取') {
    status = 'done';
    stopReason = reason;
    clearTimeout(scrollTimer);
    scanOnce();
    syncProgressToBackground();
    renderHud();
  }

  function getSnapshot() {
    const items = [...collectedMap.values()];
    const pDef = N.SUPPORTED_PLATFORMS[collectorId];
    return {
      collectorId,
      platformName: pDef?.name || collectorId,
      isSavedPage: pDef ? pDef.isSavedPage(location.href) : true,
      savedHint: pDef?.savedHint || '',
      savedUrl: pDef?.savedUrl || location.href,
      status,
      stopReason,
      count: items.length,
      networkBuffered: networkMap.size,
      items
    };
  }

  function syncProgressToBackground() {
    try {
      chrome.runtime.sendMessage({
        type: 'CAPTURE_UPDATE',
        payload: getSnapshot()
      }).catch(() => {});
    } catch {
      // ignore when extension context reloads
    }
  }

  /* =========================================================
     Shadow DOM 懸浮迷你進度膠囊（不干擾原網頁樣式）
  ========================================================= */
  let hudHost = null;
  let hudRoot = null;

  function ensureHud() {
    if (hudHost && document.documentElement.contains(hudHost)) return;
    hudHost = document.createElement('div');
    hudHost.id = 'shiguang-ext-hud-host';
    hudHost.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483646;font-family:-apple-system,BlinkMacSystemFont,"Noto Sans TC",sans-serif;';
    hudRoot = hudHost.attachShadow({ mode: 'open' });
    hudRoot.innerHTML = `
      <style>
        .pill {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 14px;
          background: #FAF7F2;
          color: #3D352E;
          border: 1.5px solid #E5DCCB;
          border-radius: 16px;
          box-shadow: 4px 4px 0 #EFE8DC, 0 8px 24px rgba(61,53,46,0.14);
          font-size: 13px;
          line-height: 1.3;
          user-select: none;
        }
        .dot {
          width: 9px;
          height: 9px;
          border-radius: 999px;
          background: #6B8E78;
          flex-shrink: 0;
        }
        .dot.running {
          animation: pulse 1.2s ease-in-out infinite;
        }
        .dot.paused { background: #E6A972; }
        .dot.done { background: #6B8E78; }
        @keyframes pulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.35); opacity: 0.55; }
        }
        .info { display: flex; flex-direction: column; min-width: 110px; }
        .title { font-weight: 700; color: #3D352E; }
        .sub { font-size: 11px; color: #7A6F64; }
        .actions { display: flex; align-items: center; gap: 6px; }
        button {
          appearance: none;
          border: 1.5px solid #E5DCCB;
          background: #FFFFFF;
          color: #3D352E;
          font-size: 12px;
          font-weight: 600;
          padding: 5px 10px;
          border-radius: 10px;
          cursor: pointer;
          transition: transform 0.12s ease, background 0.12s ease;
        }
        button:hover { background: #F4EFE6; transform: translateY(-1px); }
        button.primary {
          background: #6B8E78;
          border-color: #6B8E78;
          color: #FFFFFF;
        }
        button.primary:hover { background: #5B7D68; }
        button.close {
          border: none;
          background: transparent;
          color: #7A6F64;
          padding: 4px 6px;
          font-size: 14px;
        }
      </style>
      <div class="pill" id="pill">
        <span class="dot" id="dot"></span>
        <div class="info">
          <span class="title" id="title">拾光書籤收集器</span>
          <span class="sub" id="sub">準備就緒</span>
        </div>
        <div class="actions" id="actions"></div>
      </div>
    `;
    document.documentElement.appendChild(hudHost);
  }

  function removeHud() {
    if (hudHost) {
      hudHost.remove();
      hudHost = null;
      hudRoot = null;
    }
  }

  function renderHud() {
    if (status === 'idle') {
      removeHud();
      return;
    }
    ensureHud();
    const dot = hudRoot.getElementById('dot');
    const title = hudRoot.getElementById('title');
    const sub = hudRoot.getElementById('sub');
    const actions = hudRoot.getElementById('actions');

    dot.className = `dot ${status}`;
    const pName = N.SUPPORTED_PLATFORMS[collectorId]?.shortName || collectorId;
    title.textContent = `${pName} 已抓取 ${collectedMap.size} 筆`;

    if (status === 'running') {
      sub.textContent = '自動捲動收集收藏中…';
      actions.innerHTML = '';
      const pauseBtn = document.createElement('button');
      pauseBtn.textContent = '暫停';
      pauseBtn.onclick = pauseCapture;
      const stopBtn = document.createElement('button');
      stopBtn.textContent = '停止';
      stopBtn.onclick = () => finishCapture('已手動停止');
      actions.append(pauseBtn, stopBtn);
    } else if (status === 'paused') {
      sub.textContent = '已暫停捲動';
      actions.innerHTML = '';
      const resumeBtn = document.createElement('button');
      resumeBtn.textContent = '繼續';
      resumeBtn.onclick = resumeCapture;
      const importBtn = document.createElement('button');
      importBtn.className = 'primary';
      importBtn.textContent = '一鍵匯入';
      importBtn.onclick = triggerImportFromHud;
      actions.append(resumeBtn, importBtn);
    } else if (status === 'done') {
      sub.textContent = stopReason || '抓取完成';
      actions.innerHTML = '';
      if (collectedMap.size > 0) {
        const importBtn = document.createElement('button');
        importBtn.className = 'primary';
        importBtn.textContent = '一鍵匯入拾光';
        importBtn.onclick = triggerImportFromHud;
        actions.append(importBtn);
      }
      const closeBtn = document.createElement('button');
      closeBtn.className = 'close';
      closeBtn.textContent = '✕';
      closeBtn.title = '關閉提示';
      closeBtn.onclick = () => {
        status = 'idle';
        removeHud();
      };
      actions.append(closeBtn);
    }
  }

  function triggerImportFromHud() {
    const items = [...collectedMap.values()];
    if (!items.length) return;
    chrome.runtime.sendMessage({
      type: 'IMPORT_TO_SHIGUANG',
      items
    }).catch(() => {});
  }

  // 接收 Popup / Background 指令
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;

    if (msg.type === 'GET_COLLECTOR_STATUS') {
      sendResponse(getSnapshot());
      return true;
    }
    if (msg.type === 'START_CAPTURE') {
      startCapture(msg.options || {}).then(() => sendResponse(getSnapshot()));
      return true;
    }
    if (msg.type === 'PAUSE_CAPTURE') {
      pauseCapture();
      sendResponse(getSnapshot());
      return true;
    }
    if (msg.type === 'RESUME_CAPTURE') {
      resumeCapture();
      sendResponse(getSnapshot());
      return true;
    }
    if (msg.type === 'STOP_CAPTURE') {
      finishCapture('已手動停止');
      sendResponse(getSnapshot());
      return true;
    }
    if (msg.type === 'CLEAR_TAB_CAPTURE') {
      collectedMap.clear();
      status = 'idle';
      stopReason = '';
      removeHud();
      syncProgressToBackground();
      sendResponse(getSnapshot());
      return true;
    }
  });
})();
