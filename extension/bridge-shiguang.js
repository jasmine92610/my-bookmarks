/* =========================================================
   拾光書籤網頁端橋接腳本（Bridge Content Script）
   執行在拾光書籤網站分頁中，負責將擴充功能暫存的收藏批次
   安全傳遞給 index.html，並回傳已存在的網址清單供增量抓取。
========================================================= */
(function initShiguangBridge() {
  if (window.__SHIGUANG_EXT_BRIDGE__) return;
  window.__SHIGUANG_EXT_BRIDGE__ = true;

  const pendingResolvers = new Map();

  function sendImportBatchToPage(batch) {
    return new Promise((resolve) => {
      const requestId = batch.batchId || `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const timer = setTimeout(() => {
        pendingResolvers.delete(requestId);
        resolve({ ok: false, error: '拾光書籤頁面未回應（請確認網站已更新至支援擴充功能匯入的版本）' });
      }, 8000);

      pendingResolvers.set(requestId, (result) => {
        clearTimeout(timer);
        resolve(result);
      });

      window.postMessage({
        source: 'SHIGUANG_EXT_BRIDGE',
        type: 'SHIGUANG_EXT_IMPORT',
        requestId,
        items: batch.items || [],
        autoSyncCloud: Boolean(batch.autoSyncCloud),
        autoCategorize: batch.autoCategorize !== false
      }, '*');
    });
  }

  function pingPageForKnownUrls() {
    window.postMessage({
      source: 'SHIGUANG_EXT_BRIDGE',
      type: 'SHIGUANG_EXT_PING'
    }, '*');
  }

  async function consumePendingBatchIfAny() {
    try {
      const store = await chrome.storage.local.get(['pendingImportBatch']);
      const batch = store.pendingImportBatch;
      if (!batch || !Array.isArray(batch.items) || !batch.items.length) return;
      // 忽略超過 10 分鐘的過期佇列
      if (batch.createdAt && Date.now() - batch.createdAt > 10 * 60 * 1000) {
        await chrome.storage.local.remove('pendingImportBatch');
        return;
      }

      const res = await sendImportBatchToPage(batch);
      if (res && res.ok) {
        await chrome.storage.local.remove('pendingImportBatch');
        chrome.runtime.sendMessage({
          type: 'BRIDGE_IMPORT_COMPLETED',
          result: res
        }).catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  function syncAppMetadata(data) {
    if (Array.isArray(data.knownUrls)) {
      chrome.runtime.sendMessage({
        type: 'SYNC_KNOWN_URLS',
        knownUrls: data.knownUrls
      }).catch(() => {});
    }
    if (Array.isArray(data.folders)) {
      chrome.runtime.sendMessage({
        type: 'SYNC_APP_FOLDERS',
        folders: data.folders
      }).catch(() => {});
    }
  }

  // 監聽來自拾光書籤頁面（index.html）的回應
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'SHIGUANG_APP') return;
    const { type, requestId } = ev.data;

    if (type === 'SHIGUANG_APP_READY' || type === 'SHIGUANG_APP_PONG') {
      syncAppMetadata(ev.data);
      if (type === 'SHIGUANG_APP_READY') {
        consumePendingBatchIfAny();
      }
      return;
    }

    if (type === 'SHIGUANG_APP_IMPORT_RESULT') {
      syncAppMetadata(ev.data);
      const resolver = pendingResolvers.get(requestId);
      if (resolver) {
        pendingResolvers.delete(requestId);
        resolver({
          ok: true,
          added: ev.data.added || 0,
          categorized: ev.data.categorized || 0,
          uncategorized: ev.data.uncategorized || 0,
          skipped: ev.data.skipped || 0,
          total: ev.data.total || 0
        });
      }
    }
  });

  // 監聽來自 background.js 的即時匯入請求
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'DELIVER_IMPORT_BATCH') {
      sendImportBatchToPage(msg.batch).then((res) => sendResponse(res));
      return true;
    }
    if (msg.type === 'REQUEST_KNOWN_URLS') {
      pingPageForKnownUrls();
      sendResponse({ ok: true });
      return true;
    }
  });

  // 頁面載入完成後主動問候一次，同步已存在網址並消化待匯入佇列
  pingPageForKnownUrls();
  setTimeout(consumePendingBatchIfAny, 600);
})();
