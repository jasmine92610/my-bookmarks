/* =========================================================
   拾光書籤收集器 — Background Service Worker (Manifest V3)
   負責：暫存跨平台抓取清單、一鍵匯入拾光書籤分頁、右鍵一鍵收藏
========================================================= */
importScripts('shared/normalize.js');

const N = self.ShiguangNormalize;

const DEFAULT_SETTINGS = {
  appUrl: N.DEFAULT_APP_URL,
  autoSyncCloud: false,
  autoCategorize: true,
  maxItems: 150,
  incremental: true
};

// 初始化右鍵選單
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'shiguang-clip-page',
      title: '收藏此頁面到「拾光書籤」',
      contexts: ['page', 'link']
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'shiguang-clip-page') return;
  const targetUrl = info.linkUrl || info.pageUrl || tab?.url || '';
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return;
  const item = N.normalizeBookmarkItem({
    url: targetUrl,
    title: info.linkUrl ? '' : (tab?.title || ''),
    content: '',
    _source: 'clip'
  });
  if (item) {
    await importItemsToShiguang([item]);
  }
});

async function getSettings() {
  const res = await chrome.storage.local.get(['settings']);
  return { ...DEFAULT_SETTINGS, ...(res.settings || {}) };
}

async function saveSettings(partial) {
  const current = await getSettings();
  const next = { ...current, ...partial };
  await chrome.storage.local.set({ settings: next });
  return next;
}

async function mergeIntoStaging(incomingItems = []) {
  const store = await chrome.storage.local.get(['stagedItems']);
  const map = new Map();
  for (const item of (store.stagedItems || [])) {
    if (item && item._canonicalUrl) map.set(item._canonicalUrl, item);
  }
  for (const raw of incomingItems) {
    const item = raw._canonicalUrl ? raw : N.normalizeBookmarkItem(raw);
    if (!item || !item._canonicalUrl) continue;
    map.set(item._canonicalUrl, N.mergeBookmarkItems(map.get(item._canonicalUrl), item));
  }
  const mergedList = [...map.values()];
  await chrome.storage.local.set({ stagedItems: mergedList });
  updateBadge(mergedList.length);
  return mergedList;
}

function updateBadge(count) {
  try {
    chrome.action.setBadgeText({ text: count > 0 ? String(count > 999 ? '999+' : count) : '' });
    chrome.action.setBadgeBackgroundColor({ color: '#6B8E78' });
  } catch {
    // ignore
  }
}

async function mergeKnownUrls(urls = []) {
  if (!Array.isArray(urls) || !urls.length) return;
  const store = await chrome.storage.local.get(['knownUrls']);
  const set = new Set(Array.isArray(store.knownUrls) ? store.knownUrls : []);
  urls.forEach(u => { if (u) set.add(u); });
  // 限制快取規模避免超出 storage 限制
  const list = [...set].slice(-12000);
  await chrome.storage.local.set({ knownUrls: list });
}

function isMatchingAppTab(tabUrl, configuredAppUrl) {
  if (!tabUrl || !configuredAppUrl) return false;
  try {
    const a = new URL(tabUrl);
    const b = new URL(configuredAppUrl);
    const pathB = b.pathname.replace(/\/+$/, '');
    return a.origin === b.origin && (pathB === '' || a.pathname.startsWith(pathB));
  } catch {
    return false;
  }
}

async function ensureBridgeInjected(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['bridge-shiguang.js']
    });
  } catch {
    // 若已透過 manifest 自動注入或權限不足，忽略錯誤並繼續嘗試通訊
  }
}

async function importItemsToShiguang(rawItems, opts = {}) {
  const items = (rawItems || [])
    .map(it => (it._canonicalUrl ? it : N.normalizeBookmarkItem(it)))
    .filter(Boolean);
  if (!items.length) return { ok: false, error: '沒有可匯入的收藏項目' };

  const settings = await getSettings();
  const appUrl = settings.appUrl || N.DEFAULT_APP_URL;
  const autoCategorize = typeof opts.autoCategorize === 'boolean'
    ? opts.autoCategorize
    : (settings.autoCategorize !== false);

  const batch = {
    batchId: `sg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
    autoSyncCloud: Boolean(settings.autoSyncCloud),
    autoCategorize,
    // 保留 _topicTag 供網頁端自動歸類資料夾使用（index.html 不會把它寫進書籤內文）
    items: items.map(({ _canonicalUrl, _source, ...clean }) => clean)
  };

  // 先寫入 pendingImportBatch，確保即使新開分頁也能自動領取
  await chrome.storage.local.set({ pendingImportBatch: batch });

  // 尋找已開啟的拾光書籤分頁
  const allTabs = await chrome.tabs.query({});
  let targetTab = allTabs.find(t => isMatchingAppTab(t.url, appUrl));

  if (targetTab && targetTab.id) {
    await chrome.tabs.update(targetTab.id, { active: true });
    if (targetTab.windowId) {
      await chrome.windows.update(targetTab.windowId, { focused: true }).catch(() => {});
    }
    await ensureBridgeInjected(targetTab.id);

    try {
      const res = await chrome.tabs.sendMessage(targetTab.id, {
        type: 'DELIVER_IMPORT_BATCH',
        batch
      });
      if (res && res.ok) {
        await chrome.storage.local.remove('pendingImportBatch');
        await mergeKnownUrls(items.map(i => i._canonicalUrl));
        return { ok: true, mode: 'direct', ...res };
      }
      return { ok: false, error: res?.error || '拾光書籤頁面未回應' };
    } catch {
      // 若剛切換或剛重載，頁面就緒後會自行領取 pendingImportBatch
      return { ok: true, mode: 'queued', count: items.length };
    }
  }

  // 尚未開啟拾光書籤 → 開新分頁，由 bridge-shiguang.js 在載入後自動完成匯入
  const created = await chrome.tabs.create({ url: appUrl, active: true });
  if (created?.id) {
    // 若使用者使用自訂網域（非 manifest 預設 matches），待載入完成後補注入橋接腳本
    const onUpdated = (tabId, changeInfo) => {
      if (tabId === created.id && changeInfo.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        ensureBridgeInjected(tabId);
      }
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
  }
  await mergeKnownUrls(items.map(i => i._canonicalUrl));
  return { ok: true, mode: 'opened_tab', count: items.length };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  if (msg.type === 'CAPTURE_UPDATE') {
    const items = msg.payload?.items || [];
    mergeIntoStaging(items).then((staged) => {
      sendResponse({ ok: true, stagedCount: staged.length });
    });
    return true;
  }

  if (msg.type === 'SYNC_KNOWN_URLS') {
    mergeKnownUrls(msg.knownUrls || []).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'SYNC_APP_FOLDERS') {
    const folders = Array.isArray(msg.folders) ? msg.folders : [];
    chrome.storage.local.set({ appFolders: folders }).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'BRIDGE_IMPORT_COMPLETED') {
    chrome.storage.local.set({
      lastImportResult: { ...msg.result, at: Date.now() }
    }).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'GET_STATE') {
    Promise.all([
      getSettings(),
      chrome.storage.local.get(['stagedItems', 'knownUrls', 'appFolders', 'lastImportResult'])
    ]).then(([settings, store]) => {
      const stagedItems = Array.isArray(store.stagedItems) ? store.stagedItems : [];
      updateBadge(stagedItems.length);
      sendResponse({
        settings,
        stagedItems,
        knownCount: Array.isArray(store.knownUrls) ? store.knownUrls.length : 0,
        appFolders: Array.isArray(store.appFolders) ? store.appFolders : [],
        lastImportResult: store.lastImportResult || null
      });
    });
    return true;
  }

  if (msg.type === 'SAVE_SETTINGS') {
    saveSettings(msg.settings || {}).then((settings) => sendResponse({ ok: true, settings }));
    return true;
  }

  if (msg.type === 'CLEAR_STAGED') {
    chrome.storage.local.set({ stagedItems: [] }).then(() => {
      updateBadge(0);
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'IMPORT_TO_SHIGUANG') {
    (async () => {
      let items = msg.items;
      if (!Array.isArray(items) || !items.length) {
        const store = await chrome.storage.local.get(['stagedItems']);
        items = store.stagedItems || [];
      }
      const res = await importItemsToShiguang(items, {
        autoCategorize: msg.autoCategorize
      });
      if (res.ok && msg.clearAfterImport) {
        await chrome.storage.local.set({ stagedItems: [] });
        updateBadge(0);
      }
      sendResponse(res);
    })();
    return true;
  }

  if (msg.type === 'CLIP_ACTIVE_TAB') {
    (async () => {
      const tab = msg.tab;
      if (!tab || !tab.url || !/^https?:\/\//i.test(tab.url)) {
        sendResponse({ ok: false, error: '此分頁無法收藏（僅支援 http/https 網頁）' });
        return;
      }
      const isManualUnfiled = msg.folderChoice === '__unfiled__';
      const explicitFolderId = (msg.folderChoice && msg.folderChoice !== '__auto__' && !isManualUnfiled)
        ? msg.folderChoice
        : null;

      const item = N.normalizeBookmarkItem({
        url: tab.url,
        title: msg.title || tab.title || '',
        content: msg.content || '',
        note: msg.note || '',
        tags: msg.tags || [],
        folderId: explicitFolderId,
        _source: 'clip'
      });
      if (!item) {
        sendResponse({ ok: false, error: '網址格式無效' });
        return;
      }
      const res = await importItemsToShiguang([item], {
        autoCategorize: !isManualUnfiled
      });
      sendResponse(res);
    })();
    return true;
  }
});
