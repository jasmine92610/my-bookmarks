/* 1. 日間手帳色票變數 */
:root {
  --c-paper: 250 247 242;         /* #FAF7F2 溫潤米白 */
  --c-surface: 255 255 255;       /* #FFFFFF 暖純白 */
  --c-ink: 61 53 46;              /* #3D352E 深焙棕 */
  --c-ink-light: 122 111 100;     /* #7A6F64 次要棕 */
  --c-sand: 244 239 230;          /* #F4EFE6 側邊欄/沙色底 */
  --c-sand-border: 229 220 203;   /* #E5DCCB 邊框線 */
  --c-sage: 107 142 120;          /* #6B8E78 鼠尾草綠 */
  --c-sage-soft: 233 241 236;     /* #E9F1EC 淺鼠尾草 */
  --c-apricot: 230 169 114;       /* #E6A972 暖杏色 */
  --c-apricot-dark: 201 131 73;   /* #C98349 深暖杏 */
  --c-apricot-soft: 253 241 229;  /* #FDF1E5 淺暖杏 */
  --c-milktea: 184 159 130;       /* #B89F82 奶茶色 */
  --c-milktea-soft: 243 236 226;  /* #F3ECE2 淺奶茶 */
  --c-berry: 201 112 112;         /* #C97070 莓果紅 */
  --c-berry-soft: 250 236 236;    /* #FAECEC 淺莓果 */
  --dot-color: #E3DAC9;
  --card-shadow: #EFE8DC;
  --card-shadow-hover: #E5DAC8;
}

/* 2. 深色模式：暖深炭灰（Warm Charcoal） */
html.dark {
  --c-paper: 28 26 23;            /* #1C1A17 暖深炭灰 */
  --c-surface: 38 35 31;          /* #26231F 暖深咖灰卡片 */
  --c-ink: 234 228 220;           /* #EAE4DC 柔霧米白 */
  --c-ink-light: 168 158 146;     /* #A89E92 柔霧暖灰 */
  --c-sand: 32 29 26;             /* #201D1A 深咖側邊底 */
  --c-sand-border: 62 56 49;      /* #3E3831 暗棕邊框 */
  --c-sage: 130 168 144;          /* #82A890 柔霧鼠尾草 */
  --c-sage-soft: 42 54 47;        /* #2A362F 深鼠尾草底 */
  --c-apricot: 229 181 103;       /* #E5B567 暖琥珀金 */
  --c-apricot-dark: 236 196 126;  /* #ECC47E 亮琥珀金 */
  --c-apricot-soft: 56 46 34;     /* #382E22 深琥珀底 */
  --c-milktea: 162 142 118;       /* #A28E76 暗奶茶 */
  --c-milktea-soft: 46 41 35;     /* #2E2923 深奶茶底 */
  --c-berry: 222 132 132;         /* #DE8484 柔霧莓果 */
  --c-berry-soft: 58 38 38;       /* #3A2626 深莓果底 */
  --dot-color: #2E2A25;
  --card-shadow: #141210;
  --card-shadow-hover: #0F0E0C;
}

/* 3. 點陣手帳紙張底色與基礎表面 */
body {
  background-color: rgb(var(--c-paper));
  background-image: radial-gradient(var(--dot-color) 0.95px, transparent 0.95px);
  background-size: 22px 22px;
  color: rgb(var(--c-ink));
  -webkit-tap-highlight-color: transparent;
  transition: background-color 0.2s ease, color 0.2s ease;
}

html.dark .bg-white {
  background-color: #26231F;
}
html.dark .bg-white\/80,
html.dark .bg-white\/75,
html.dark .bg-white\/85,
html.dark .bg-white\/90,
html.dark .bg-white\/95 {
  background-color: rgba(38, 35, 31, 0.92);
}
html.dark input,
html.dark textarea,
html.dark select {
  color-scheme: dark;
}

/* 4. 微手繪感卡片與按鈕 */
.sketch-card {
  background-color: rgb(var(--c-surface));
  border: 1.5px solid rgb(var(--c-sand-border));
  box-shadow: 3px 3px 0px var(--card-shadow);
  transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease, background-color 0.2s ease;
}
.sketch-card:hover {
  transform: translateY(-2px);
  box-shadow: 4px 5px 0px var(--card-shadow-hover);
  border-color: rgb(var(--c-milktea));
}

.sketch-btn {
  border: 1.5px solid rgb(var(--c-sand-border));
  box-shadow: 2px 2px 0px var(--card-shadow);
  transition: all 0.15s ease;
}
.sketch-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 3px 3px 0px var(--card-shadow-hover);
}
.sketch-btn:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: 1px 1px 0px var(--card-shadow);
}
.sketch-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.sketch-btn-primary {
  background-color: rgb(var(--c-sage));
  color: #FFFFFF;
  border: 1.5px solid rgba(0, 0, 0, 0.18);
  box-shadow: 2px 2px 0px var(--card-shadow-hover);
  transition: all 0.15s ease;
}
html.dark .sketch-btn-primary {
  color: #161816;
  font-weight: 700;
}
.sketch-btn-primary:hover:not(:disabled) {
  filter: brightness(0.95);
  transform: translateY(-1px);
  box-shadow: 3px 3px 0px var(--card-shadow-hover);
}
.sketch-btn-primary:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: 1px 1px 0px var(--card-shadow);
}

.sketch-btn-apricot {
  background-color: rgb(var(--c-apricot));
  color: #2E251D;
  border: 1.5px solid rgba(0, 0, 0, 0.15);
  box-shadow: 2px 2px 0px var(--card-shadow-hover);
  transition: all 0.15s ease;
}
.sketch-btn-apricot:hover:not(:disabled) {
  filter: brightness(0.96);
  transform: translateY(-1px);
  box-shadow: 3px 3px 0px var(--card-shadow-hover);
}

.dropzone-active {
  border-color: rgb(var(--c-sage)) !important;
  background-color: rgb(var(--c-sage-soft)) !important;
  transform: scale(1.005);
}

/* 5. 主資料夾總覽頁：Bento 便當盒格局展開動畫（Bento Grid Expand） */
.bento-grid {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

/* 僅在支援滑鼠 Hover 的桌機／平板啟用 CSS Grid fr 平滑展開與固定計算列高 */
@media (hover: hover) and (pointer: fine) {
  .bento-grid {
    height: calc(var(--rows, 2) * 185px);
    grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr));
    grid-template-rows: repeat(var(--rows, 2), minmax(0, 1fr));
    transition: grid-template-columns 0.55s ease-in-out, grid-template-rows 0.55s ease-in-out;
  }
  .bento-card:hover .bento-title {
    transform: scale(1.18);
  }
  .bento-card:hover .bento-expand-details {
    opacity: 1;
    max-height: 180px;
    margin-top: 0.75rem;
  }
}

/* 手機與觸控裝置：俐落 2 欄均分方塊，點擊直接進入資料夾 */
@media (hover: none), (pointer: coarse) {
  .bento-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    grid-template-rows: auto !important;
    height: auto !important;
  }
  .bento-card {
    min-height: 132px;
  }
  .bento-expand-details {
    display: none !important;
  }
}

.bento-card {
  background-color: var(--folder-bg, rgb(var(--c-surface)));
  color: var(--folder-fg, rgb(var(--c-ink)));
  border: 1.5px solid rgba(0, 0, 0, 0.08);
  box-shadow: 3px 3px 0px var(--card-shadow);
  transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease;
}
.bento-card:hover {
  box-shadow: 5px 6px 0px var(--card-shadow-hover);
  border-color: rgb(var(--c-milktea));
}

/* 深色模式下的 Bento 卡片：暖深咖基底 + 左側資料夾專屬色飾條與微光暈 */
html.dark .bento-card {
  background-color: rgb(var(--c-surface)) !important;
  color: rgb(var(--c-ink)) !important;
  border-color: rgb(var(--c-sand-border));
  border-left: 6px solid var(--folder-accent, rgb(var(--c-sage)));
  background-image: radial-gradient(
    circle at top right,
    color-mix(in srgb, var(--folder-accent, #82A890) 20%, transparent),
    transparent 68%
  );
}

.bento-title {
  transform-origin: left center;
  transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
}

.bento-expand-details {
  opacity: 0;
  max-height: 0;
  overflow: hidden;
  transition: opacity 0.35s ease 0.14s, max-height 0.42s ease, margin-top 0.35s ease;
}

/* 6. 右下角浮動展開選單（Speed Dial FAB） */
.fab-backdrop {
  opacity: 0;
  pointer-events: none;
  background-color: rgba(61, 53, 46, 0.28);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  transition: opacity 0.24s ease;
}
html.dark .fab-backdrop {
  background-color: rgba(15, 14, 12, 0.52);
}
.fab-backdrop.open {
  opacity: 1;
  pointer-events: auto;
}

.speed-dial-item {
  opacity: 0;
  pointer-events: none;
  transform: translateY(18px) scale(0.65);
  transition: transform 0.24s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.18s ease;
  /* 逆序收回（--i: 3 最先收回，--i: 0 最後收回） */
  transition-delay: calc((3 - var(--i)) * 35ms);
}
.speed-dial.open .speed-dial-item {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0) scale(1);
  transition: transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.22s ease;
  /* 依序彈出（--i: 0 最先彈出，--i: 3 最後彈出） */
  transition-delay: calc(var(--i) * 45ms);
}

.fab-plus-icon {
  transition: transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.speed-dial.open .fab-plus-icon {
  transform: rotate(135deg);
}

/* 7. 資料夾與膠囊拖曳排序指示線 */
.dragging-source {
  opacity: 0.42 !important;
  transform: scale(0.96) !important;
}
.drag-insert-before {
  box-shadow: 0 -3px 0 0 rgb(var(--c-sage)) !important;
}
.drag-insert-after {
  box-shadow: 0 3px 0 0 rgb(var(--c-sage)) !important;
}
.touch-drag-ghost {
  position: fixed;
  z-index: 9999;
  pointer-events: none;
  border-radius: 14px;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.22);
  opacity: 0.92;
  transform: scale(1.05);
}

.sortable-pill {
  position: relative;
  user-select: none;
  -webkit-user-select: none;
}
@media (hover: hover) and (pointer: fine) {
  .sortable-pill { cursor: grab; }
  .sortable-pill:active { cursor: grabbing; }
}
.pill-insert-before::before {
  content: '';
  position: absolute;
  left: -5px; top: 2px; bottom: 2px;
  width: 2.5px;
  background-color: rgb(var(--c-sage));
  border-radius: 999px;
  box-shadow: 0 0 0 2px rgb(var(--c-sage) / 0.25);
  z-index: 30;
  pointer-events: none;
}
.pill-insert-after::after {
  content: '';
  position: absolute;
  right: -5px; top: 2px; bottom: 2px;
  width: 2.5px;
  background-color: rgb(var(--c-sage));
  border-radius: 999px;
  box-shadow: 0 0 0 2px rgb(var(--c-sage) / 0.25);
  z-index: 30;
  pointer-events: none;
}

/* 8. 全卡片毛玻璃遮罩 + 中央水平工具列（不透明度 20% + 模糊度 1.5px） */
.card-frosted-overlay {
  opacity: 0;
  pointer-events: none;
  background-color: rgba(250, 247, 242, 0.2);
  backdrop-filter: blur(1.5px);
  -webkit-backdrop-filter: blur(1.5px);
  transition: opacity 0.18s ease;
}
html.dark .card-frosted-overlay {
  background-color: rgba(28, 26, 23, 0.2);
}
.card-frosted-pill {
  transform: scale(0.92) translateY(4px);
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
}
.card-static-star {
  transition: opacity 0.15s ease;
}
@media (hover: hover) and (pointer: fine) {
  .bm-card-wrap:hover .card-frosted-overlay,
  .bm-card-wrap:focus-within .card-frosted-overlay {
    opacity: 1;
    pointer-events: auto;
  }
  .bm-card-wrap:hover .card-frosted-pill,
  .bm-card-wrap:focus-within .card-frosted-pill {
    transform: scale(1) translateY(0);
  }
  .bm-card-wrap:hover .card-static-star,
  .bm-card-wrap:focus-within .card-static-star {
    opacity: 0;
  }
  .card-touch-toggle,
  .card-touch-close,
  .modal-tag-touch-del {
    display: none !important;
  }
}
@media (hover: none), (pointer: coarse) {
  .card-static-star {
    right: 2.5rem !important;
  }
  .bm-card-wrap.touch-toolbar-open .card-frosted-overlay {
    opacity: 1;
    pointer-events: auto;
  }
  .bm-card-wrap.touch-toolbar-open .card-frosted-pill {
    transform: scale(1) translateY(0);
  }
  .bm-card-wrap.touch-toolbar-open .card-touch-toggle,
  .bm-card-wrap.touch-toolbar-open .card-static-star {
    opacity: 0;
    pointer-events: none;
  }
  .modal-tag-overlay {
    display: none !important;
  }
}

/* 9. 單篇收藏視窗內標籤零位移 Hover 覆蓋遮罩 */
.modal-tag-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 56px;
  user-select: none;
  -webkit-user-select: none;
}
.modal-tag-label { transition: opacity 0.14s ease; }
.modal-tag-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  background-color: rgb(var(--c-paper) / 0.9);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  border-radius: inherit;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.14s ease;
}
@media (hover: hover) and (pointer: fine) {
  .modal-tag-wrap:hover .modal-tag-label { opacity: 0.18; }
  .modal-tag-wrap:hover .modal-tag-overlay { opacity: 1; pointer-events: auto; }
}
body.is-dragging-pill .modal-tag-overlay {
  opacity: 0 !important;
  pointer-events: none !important;
}
body.is-dragging-pill .modal-tag-label { opacity: 1 !important; }

/* 10. 統計環圈圖與斷捨離卡片動畫 */
.donut-slice {
  transition: transform 0.18s ease, opacity 0.18s ease, filter 0.18s ease;
  transform-origin: center;
  cursor: pointer;
}
.donut-slice:hover { filter: brightness(0.95); }

.declutter-card {
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;
  will-change: transform, opacity;
}
.declutter-card.animating {
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease;
}
@keyframes cardPopIn {
  from { opacity: 0; transform: scale(0.94) translateY(14px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}
.declutter-pop-in {
  animation: cardPopIn 0.24s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}