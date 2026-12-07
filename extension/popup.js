/* =========================================================
   拾光書籤收集器 — Popup 控制邏輯
========================================================= */
(() => {
  const N = window.ShiguangNormalize;
  const XlsxWriter = window.ShiguangXlsxWriter;

  let activeTab = null;
  let collectorState = null;
  let stagedItems = [];
  let appFolders = [];
  let settings = {
    appUrl: N.DEFAULT_APP_URL,
    autoSyncCloud: false,
    autoCategorize: true,
    maxItems: 150,
    incremental: true
  };
  let previewExpanded = false;
  let pollTimer = null;

  const $ = (id) => document.getElementById(id);

  function showToast(message, isError = false) {
    const el = $('toastBanner');
    el.textContent = message;
    el.className = `toast${isError ? ' error' : ''}`;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 5000);
  }

  function platformDisplayName(key) {
    const map = {
      threads: 'Threads',
      instagram: 'Instagram',
      facebook: 'Facebook',
      custom_x: 'X',
      custom_xiaohongshu: '小紅書',
      youtube: 'YouTube',
      shopping: '購物',
      web: '網頁'
    };
    return map[key] || key || '網頁';
  }

  // 匯出 XLSX 時依同步回來的拾光書籤資料夾名稱，預先填入最匹配的「主題分類」路徑
  function guessFolderPathForExport(item) {
    if (!appFolders.length) return item._topicTag || '';
    const titleL = String(item.title || '').toLowerCase();
    const contentL = String(item.content || '').toLowerCase();
    const topicL = String(item._topicTag || '').toLowerCase();
    const tagsL = (item.tags || []).map(t => String(t).toLowerCase());

    let bestPath = '';
    let bestScore = 0;

    for (const f of appFolders) {
      const nameL = String(f.name || '').trim().toLowerCase();
      if (!nameL || nameL.length < 2) continue;
      let score = 0;
      if (topicL && (topicL === nameL || topicL.includes(nameL))) score += 10;
      if (tagsL.some(t => t === nameL || t.includes(nameL))) score += 8;
      if (titleL.includes(nameL)) score += 6;
      else if (contentL.includes(nameL)) score += 4;
      if (score > 0 && f.parentId) score += 1;
      if (score > bestScore) {
        bestScore = score;
        bestPath = f.path || f.name;
      }
    }
    return bestScore >= 4 ? bestPath : (item._topicTag || '');
  }

  function renderClipFolderSelect() {
    const sel = $('clipFolderSelect');
    if (!sel) return;
    const prevVal = sel.value || '__auto__';
    sel.innerHTML = '';

    const optAuto = document.createElement('option');
    optAuto.value = '__auto__';
    optAuto.textContent = appFolders.length
      ? `✨ 自動辨識資料夾（已同步 ${appFolders.length} 個）`
      : '✨ 自動辨識資料夾';
    sel.appendChild(optAuto);

    const optUnfiled = document.createElement('option');
    optUnfiled.value = '__unfiled__';
    optUnfiled.textContent = '先放流浪收藏（未分類）';
    sel.appendChild(optUnfiled);

    appFolders.forEach((f) => {
      const opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = `${f.emoji || '📁'} ${f.path || f.name}`;
      sel.appendChild(opt);
    });

    if ([...sel.options].some(o => o.value === prevVal)) {
      sel.value = prevVal;
    }
  }

  async function refreshGlobalState() {
    const res = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    if (!res) return;
    settings = res.settings || settings;
    stagedItems = Array.isArray(res.stagedItems) ? res.stagedItems : [];
    appFolders = Array.isArray(res.appFolders) ? res.appFolders : [];

    $('inputAppUrl').value = settings.appUrl || N.DEFAULT_APP_URL;
    $('chkAutoSyncCloud').checked = Boolean(settings.autoSyncCloud);
    $('chkAutoCategorize').checked = settings.autoCategorize !== false;
    $('selectMaxItems').value = String(settings.maxItems ?? 150);
    $('chkIncremental').checked = settings.incremental !== false;
    $('knownCountHint').textContent = `已同步：${res.knownCount || 0} 筆網址 · ${appFolders.length} 個資料夾`;

    renderClipFolderSelect();
    renderStagedSection();
  }

  async function queryActiveCollector() {
    if (!activeTab || !activeTab.id || !activeTab.url) return null;
    const cid = N.detectCollectorId(activeTab.url);
    if (!cid) return null;
    try {
      return await chrome.tabs.sendMessage(activeTab.id, { type: 'GET_COLLECTOR_STATUS' });
    } catch {
      return {
        collectorId: cid,
        platformName: N.SUPPORTED_PLATFORMS[cid]?.name || cid,
        isSavedPage: N.SUPPORTED_PLATFORMS[cid]?.isSavedPage(activeTab.url) || false,
        savedHint: N.SUPPORTED_PLATFORMS[cid]?.savedHint || '',
        savedUrl: N.SUPPORTED_PLATFORMS[cid]?.savedUrl || activeTab.url,
        status: 'needs_reload',
        count: 0
      };
    }
  }

  function renderPlatformCard() {
    const dot = $('statusDot');
    const title = $('platformTitle');
    const sub = $('platformSubtitle');
    const btnGoSaved = $('btnGoSaved');
    const quickPlatforms = $('quickPlatforms');
    const captureControls = $('captureControls');
    const liveNote = $('liveProgressNote');

    if (!collectorState) {
      dot.className = 'dot';
      title.textContent = '目前不在支援的平台頁面';
      sub.textContent = '可切換「收藏當前分頁」或快速開啟下方收藏夾';
      btnGoSaved.classList.add('hidden');
      quickPlatforms.classList.remove('hidden');
      captureControls.classList.add('hidden');
      return;
    }

    quickPlatforms.classList.add('hidden');

    if (collectorState.status === 'needs_reload') {
      dot.className = 'dot warn';
      title.textContent = `${collectorState.platformName}（請重新整理分頁）`;
      sub.textContent = '剛安裝或更新擴充功能時，請按 F5 重整此頁即可開始抓取';
      btnGoSaved.textContent = '重新整理';
      btnGoSaved.classList.remove('hidden');
      btnGoSaved.onclick = () => {
        chrome.tabs.reload(activeTab.id);
        window.close();
      };
      captureControls.classList.add('hidden');
      return;
    }

    captureControls.classList.remove('hidden');
    const isRunning = collectorState.status === 'running';
    const isPaused = collectorState.status === 'paused';

    $('actionRowIdle').classList.toggle('hidden', isRunning || isPaused);
    $('actionRowRunning').classList.toggle('hidden', !isRunning);
    $('actionRowPaused').classList.toggle('hidden', !isPaused);

    if (isRunning) {
      dot.className = 'dot running';
      title.textContent = `正在抓取 ${collectorState.platformName} 收藏…`;
      sub.textContent = `本次分頁已抓 ${collectorState.count} 筆（可關閉視窗，背景繼續跑）`;
      btnGoSaved.classList.add('hidden');
      liveNote.classList.remove('hidden');
      liveNote.textContent = `擬人捲動中… 目前已收集 ${collectorState.count} 筆（網路攔截緩衝 ${collectorState.networkBuffered || 0} 筆）`;
    } else if (isPaused) {
      dot.className = 'dot warn';
      title.textContent = `${collectorState.platformName} 已暫停`;
      sub.textContent = `已收集 ${collectorState.count} 筆，可繼續或直接匯入`;
      btnGoSaved.classList.add('hidden');
      liveNote.classList.remove('hidden');
      liveNote.textContent = `已暫停於 ${collectorState.count} 筆`;
    } else if (collectorState.isSavedPage) {
      dot.className = 'dot ready';
      title.textContent = `${collectorState.platformName} 收藏夾就緒`;
      sub.textContent = collectorState.status === 'done'
        ? `${collectorState.stopReason || '抓取完成'}（本次 ${collectorState.count} 筆）`
        : (collectorState.networkBuffered > 0
          ? `已預載 ${collectorState.networkBuffered} 筆網路資料，點擊即可自動捲動抓取`
          : '點擊下方按鈕開始自動捲動並擷取收藏');
      btnGoSaved.classList.add('hidden');
      liveNote.classList.toggle('hidden', collectorState.status !== 'done');
      if (collectorState.status === 'done') {
        liveNote.textContent = `✔ ${collectorState.stopReason || '已完成'}，本次共抓 ${collectorState.count} 筆`;
      }
    } else {
      dot.className = 'dot warn';
      title.textContent = `目前在 ${collectorState.platformName}`;
      sub.textContent = collectorState.savedHint || '請先切換到收藏夾頁面';
      btnGoSaved.textContent = '前往收藏夾';
      btnGoSaved.classList.remove('hidden');
      btnGoSaved.onclick = () => {
        chrome.tabs.update(activeTab.id, { url: collectorState.savedUrl });
        window.close();
      };
      liveNote.classList.add('hidden');
    }
  }

  function renderStagedSection() {
    const count = stagedItems.length;
    $('stagedBadge').textContent = `${count} 筆`;
    $('btnImportShiguang').disabled = count === 0;
    $('btnDownloadXlsx').disabled = count === 0;
    $('btnDownloadJson').disabled = count === 0;
    $('btnClearStaged').disabled = count === 0;
    $('emptyStagedHint').classList.toggle('hidden', count > 0);
    $('btnTogglePreview').classList.toggle('hidden', count === 0);

    const breakdownEl = $('platformBreakdown');
    if (count === 0) {
      breakdownEl.classList.add('hidden');
      $('previewList').classList.add('hidden');
      return;
    }

    const counts = {};
    stagedItems.forEach((it) => {
      const k = it.platform || 'web';
      counts[k] = (counts[k] || 0) + 1;
    });

    breakdownEl.innerHTML = '';
    Object.entries(counts).forEach(([key, n]) => {
      const span = document.createElement('span');
      span.className = 'mini-tag';
      span.textContent = `${platformDisplayName(key)} ${n}`;
      breakdownEl.appendChild(span);
    });
    breakdownEl.classList.remove('hidden');

    const previewEl = $('previewList');
    previewEl.classList.toggle('hidden', !previewExpanded);
    $('btnTogglePreview').textContent = previewExpanded ? '收合清單' : '預覽清單';

    if (previewExpanded) {
      previewEl.innerHTML = '';
      stagedItems.slice(0, 40).forEach((item) => {
        const div = document.createElement('div');
        div.className = 'preview-item';
        const t = document.createElement('div');
        t.className = 'preview-item-title';
        t.textContent = item.title || item.url;
        const meta = document.createElement('div');
        meta.className = 'preview-item-meta';
        const left = document.createElement('span');
        left.textContent = `${platformDisplayName(item.platform)}${item.author ? ` · @${item.author}` : ''}`;
        const right = document.createElement('span');
        right.textContent = item.likes > 0 ? `♥ ${item.likes}` : '';
        meta.append(left, right);
        div.append(t, meta);
        previewEl.appendChild(div);
      });
      if (stagedItems.length > 40) {
        const more = document.createElement('div');
        more.className = 'muted-xs';
        more.style.textAlign = 'center';
        more.style.padding = '4px';
        more.textContent = `…其餘還有 ${stagedItems.length - 40} 筆`;
        previewEl.appendChild(more);
      }
    }
  }

  function populateClipPanel() {
    if (!activeTab || !activeTab.url || !/^https?:\/\//i.test(activeTab.url)) {
      $('clipTitle').value = '';
      $('clipUrl').value = '（此分頁不支援收藏）';
      $('btnClipSubmit').disabled = true;
      $('clipPlatformTag').textContent = '不支援';
      return;
    }
    $('clipTitle').value = activeTab.title || '';
    $('clipUrl').value = activeTab.url;
    $('btnClipSubmit').disabled = false;
    $('clipPlatformTag').textContent = platformDisplayName(N.detectPlatformFromUrl(activeTab.url));
  }

  async function syncCollectorTick() {
    collectorState = await queryActiveCollector();
    renderPlatformCard();
    await refreshGlobalState();
  }

  function startPolling() {
    clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
      if (!collectorState || (collectorState.status !== 'running' && collectorState.status !== 'paused')) return;
      await syncCollectorTick();
    }, 1200);
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function bindEvents() {
    // 分頁切換
    document.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        document.querySelectorAll('.tab').forEach(b => {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
        });
        $('panelBatch').classList.toggle('hidden', target !== 'batch');
        $('panelClip').classList.toggle('hidden', target !== 'clip');
      });
    });

    // 開啟拾光書籤
    $('btnOpenApp').addEventListener('click', () => {
      chrome.tabs.create({ url: settings.appUrl || N.DEFAULT_APP_URL });
    });

    // 設定面板
    $('btnToggleSettings').addEventListener('click', () => {
      $('settingsPanel').classList.toggle('hidden');
    });
    $('btnCloseSettings').addEventListener('click', () => {
      $('settingsPanel').classList.add('hidden');
    });
    $('btnSaveSettings').addEventListener('click', async () => {
      const appUrl = ($('inputAppUrl').value || '').trim() || N.DEFAULT_APP_URL;
      const autoSyncCloud = $('chkAutoSyncCloud').checked;

      try {
        const originPattern = new URL(appUrl).origin + '/*';
        const hasPerm = await chrome.permissions.contains({ origins: [originPattern] });
        if (!hasPerm) {
          await chrome.permissions.request({ origins: [originPattern] }).catch(() => {});
        }
      } catch {
        showToast('請輸入正確的網址（需含 https:// 或 http://）', true);
        return;
      }

      const res = await chrome.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        settings: { appUrl, autoSyncCloud }
      });
      if (res?.ok) {
        settings = res.settings;
        showToast('設定已儲存');
        $('settingsPanel').classList.add('hidden');
      }
    });

    // 自動歸類資料夾開關即時保存
    $('chkAutoCategorize').addEventListener('change', async () => {
      const autoCategorize = $('chkAutoCategorize').checked;
      settings.autoCategorize = autoCategorize;
      await chrome.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        settings: { autoCategorize }
      });
    });

    // 快捷開啟五大平台收藏夾
    document.querySelectorAll('[data-open-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chrome.tabs.create({ url: btn.dataset.openUrl });
        window.close();
      });
    });

    // 抓取控制
    $('btnStartCapture').addEventListener('click', async () => {
      if (!activeTab?.id) return;
      const maxItems = Number($('selectMaxItems').value || 150);
      const incremental = $('chkIncremental').checked;
      await chrome.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        settings: { maxItems, incremental }
      });
      collectorState = await chrome.tabs.sendMessage(activeTab.id, {
        type: 'START_CAPTURE',
        options: { maxItems, incremental, reset: true }
      });
      renderPlatformCard();
      startPolling();
    });

    $('btnPauseCapture').addEventListener('click', async () => {
      if (!activeTab?.id) return;
      collectorState = await chrome.tabs.sendMessage(activeTab.id, { type: 'PAUSE_CAPTURE' });
      renderPlatformCard();
    });

    $('btnResumeCapture').addEventListener('click', async () => {
      if (!activeTab?.id) return;
      collectorState = await chrome.tabs.sendMessage(activeTab.id, { type: 'RESUME_CAPTURE' });
      renderPlatformCard();
      startPolling();
    });

    const handleStop = async () => {
      if (!activeTab?.id) return;
      collectorState = await chrome.tabs.sendMessage(activeTab.id, { type: 'STOP_CAPTURE' });
      await syncCollectorTick();
    };
    $('btnStopCapture').addEventListener('click', handleStop);
    $('btnStopCapture2').addEventListener('click', handleStop);

    // 預覽切換
    $('btnTogglePreview').addEventListener('click', () => {
      previewExpanded = !previewExpanded;
      renderStagedSection();
    });

    // 一鍵匯入拾光書籤
    $('btnImportShiguang').addEventListener('click', async () => {
      if (!stagedItems.length) return;
      const btn = $('btnImportShiguang');
      const autoCategorize = $('chkAutoCategorize').checked;
      btn.disabled = true;
      btn.textContent = '正在匯入拾光書籤…';
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'IMPORT_TO_SHIGUANG',
          autoCategorize,
          clearAfterImport: true
        });
        if (res?.ok) {
          if (res.mode === 'direct') {
            const catText = res.categorized > 0 ? `，已自動歸類 ${res.categorized} 筆` : '';
            const skipText = res.skipped ? `（略過 ${res.skipped} 筆重複）` : '';
            showToast(`匯入成功！新增 ${res.added} 筆${catText}${skipText}`);
          } else {
            showToast(`已開啟拾光書籤並傳送 ${res.count || stagedItems.length} 筆收藏！`);
          }
          await refreshGlobalState();
        } else {
          showToast(res?.error || '匯入失敗，請改用下載 XLSX 或 JSON', true);
        }
      } catch (err) {
        showToast(`匯入異常：${err.message || err}`, true);
      } finally {
        btn.textContent = '一鍵匯入拾光書籤';
        btn.disabled = stagedItems.length === 0;
      }
    });

    // 下載標準 Excel (.xlsx)
    $('btnDownloadXlsx').addEventListener('click', () => {
      if (!stagedItems.length || !XlsxWriter) return;
      const blob = XlsxWriter.createBookmarksXlsxBlob(stagedItems, {
        platformNameFn: platformDisplayName,
        folderResolver: $('chkAutoCategorize').checked ? guessFolderPathForExport : () => ''
      });
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      triggerBlobDownload(blob, `拾光書籤_擴充抓取_${stamp}.xlsx`);
      showToast(`已下載 ${stagedItems.length} 筆 Excel (.xlsx) 檔案`);
    });

    // 下載拾光書籤 v6 JSON 備份
    $('btnDownloadJson').addEventListener('click', () => {
      if (!stagedItems.length) return;
      const payload = N.buildExportPayload(stagedItems);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      triggerBlobDownload(blob, `拾光書籤_擴充抓取_${stamp}.json`);
      showToast(`已下載 ${stagedItems.length} 筆 JSON 備份檔`);
    });

    // 清空暫存
    $('btnClearStaged').addEventListener('click', async () => {
      await chrome.runtime.sendMessage({ type: 'CLEAR_STAGED' });
      if (activeTab?.id && collectorState && collectorState.status !== 'needs_reload') {
        await chrome.tabs.sendMessage(activeTab.id, { type: 'CLEAR_TAB_CAPTURE' }).catch(() => {});
      }
      await syncCollectorTick();
      showToast('已清空暫存清單');
    });

    // 一鍵收藏當前分頁
    $('btnClipSubmit').addEventListener('click', async () => {
      if (!activeTab) return;
      const btn = $('btnClipSubmit');
      btn.disabled = true;
      btn.textContent = '傳送中…';
      try {
        const rawTags = ($('clipTags').value || '')
          .split(/[,，、]+/)
          .map(s => s.trim())
          .filter(Boolean);
        const folderChoice = $('clipFolderSelect').value || '__auto__';
        const res = await chrome.runtime.sendMessage({
          type: 'CLIP_ACTIVE_TAB',
          tab: { url: activeTab.url, title: activeTab.title },
          title: $('clipTitle').value.trim(),
          note: $('clipNote').value.trim(),
          tags: rawTags,
          folderChoice
        });
        if (res?.ok) {
          if (res.mode === 'direct') {
            if (res.added > 0) {
              showToast(res.categorized > 0 ? '已收進拾光書籤並歸入對應資料夾！' : '已收進拾光書籤（流浪收藏）！');
            } else {
              showToast('此網址已在拾光書籤中囉');
            }
          } else {
            showToast('已開啟拾光書籤並完成收藏！');
          }
          $('clipNote').value = '';
          $('clipTags').value = '';
        } else {
          showToast(res?.error || '收藏失敗', true);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = '立即收進拾光書籤';
      }
    });
  }

  async function init() {
    bindEvents();
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs[0] || null;

    await refreshGlobalState();
    populateClipPanel();
    collectorState = await queryActiveCollector();
    renderPlatformCard();
    startPolling();
  }

  init();
})();
