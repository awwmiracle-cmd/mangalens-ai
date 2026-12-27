import { testProviderConnection } from './providers';
import {
  PROVIDER_DEFAULTS,
  STYLE_LABELS,
  type EngineStats,
  type MangaLensSettings,
  type PlatformTransport,
  type ProviderId,
} from './types';

export interface FloatingUiActions {
  onToggleEnabled: () => void;
  onToggleOriginal: () => void;
  onScanNow: () => void;
  onUpdateSettings: (partial: Partial<MangaLensSettings>, rerenderOnly?: boolean) => Promise<void>;
  onClearCacheAndRetranslate: () => Promise<void>;
}

export class FloatingUI {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private drawerOpen = false;
  private showingOriginal = false;
  private activeTab: 'controls' | 'settings' = 'controls';
  private testStatusText = '';
  private testStatusOk: boolean | null = null;

  private pillEl!: HTMLButtonElement;
  private drawerEl!: HTMLDivElement;
  private statsEl!: HTMLDivElement;
  private errEl!: HTMLDivElement;

  constructor(
    private getSettings: () => MangaLensSettings,
    private getStats: () => EngineStats,
    private transport: PlatformTransport,
    private actions: FloatingUiActions
  ) {}

  mount(): void {
    if (this.host && document.documentElement.contains(this.host)) return;

    const host = document.createElement('div');
    host.id = 'mangalens-floating-ui';
    host.setAttribute('data-mangalens-ignore', 'true');
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483640;';
    document.documentElement.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${UI_STYLES}</style>`;

    // Draggable Floating Pill (touch & mouse friendly)
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'ml-pill';
    pill.setAttribute('aria-label', '開啟 MangaLens 翻譯控制面板');
    pill.innerHTML = `
      <span class="ml-pill-dot"></span>
      <span class="ml-pill-icon">譯</span>
      <span class="ml-pill-count"></span>
    `;
    shadow.appendChild(pill);
    this.pillEl = pill;

    // Control + Settings Drawer (bottom sheet on mobile, floating card on tablet/desktop)
    const drawer = document.createElement('div');
    drawer.className = 'ml-drawer';
    shadow.appendChild(drawer);
    this.drawerEl = drawer;

    this.setupDragAndTap(pill);
    this.host = host;
    this.shadow = shadow;
    this.render();
  }

  unmount(): void {
    this.host?.remove();
    this.host = null;
    this.shadow = null;
  }

  setShowingOriginal(val: boolean): void {
    this.showingOriginal = val;
    this.render();
  }

  openDrawer(tab: 'controls' | 'settings' = 'controls'): void {
    this.drawerOpen = true;
    this.activeTab = tab;
    this.render();
  }

  closeDrawer(): void {
    this.drawerOpen = false;
    this.render();
  }

  render(): void {
    if (!this.shadow) return;
    const s = this.getSettings();
    const st = this.getStats();

    this.pillEl.style.display = s.showFloatingPill ? 'inline-flex' : 'none';
    this.pillEl.classList.toggle('is-on', s.enabled);
    this.pillEl.classList.toggle('is-busy', st.inFlight > 0);
    const countEl = this.pillEl.querySelector('.ml-pill-count') as HTMLSpanElement | null;
    if (countEl) {
      if (st.inFlight > 0) {
        countEl.textContent = `${st.inFlight}…`;
      } else if (st.imagesTranslated > 0) {
        countEl.textContent = `${st.imagesTranslated}`;
      } else {
        countEl.textContent = '';
      }
    }

    this.drawerEl.classList.toggle('open', this.drawerOpen);
    if (!this.drawerOpen) return;

    this.drawerEl.innerHTML = `
      <div class="ml-head">
        <div class="ml-brand">
          <span class="ml-logo">譯</span>
          <div>
            <div class="ml-title">MangaLens AI ${s.incognitoMode ? '<span class="ml-incog-tag">無痕</span>' : ''}</div>
            <div class="ml-sub">${PROVIDER_DEFAULTS[s.provider].label}</div>
          </div>
        </div>
        <button type="button" class="ml-icon-btn" data-act="close" aria-label="關閉">✕</button>
      </div>

      <div class="ml-tabs">
        <button type="button" class="ml-tab ${this.activeTab === 'controls' ? 'active' : ''}" data-tab="controls">快速控制</button>
        <button type="button" class="ml-tab ${this.activeTab === 'settings' ? 'active' : ''}" data-tab="settings">引擎與設定</button>
      </div>

      <div class="ml-body">
        ${this.activeTab === 'controls' ? this.renderControlsTab(s, st) : this.renderSettingsTab(s)}
      </div>
    `;

    this.bindDrawerEvents();
  }

  private renderControlsTab(s: MangaLensSettings, st: EngineStats): string {
    const needsKey = s.provider !== 'demo' && s.provider !== 'openai-compatible' && !s.apiKey.trim();

    return `
      ${
        needsKey
          ? `<div class="ml-alert warn">尚未填入 API Key。請切到「引擎與設定」貼上 Gemini / OpenAI Key，或先切換體驗模式。</div>`
          : ''
      }
      ${st.lastError ? `<div class="ml-alert err">${escapeHtml(st.lastError)}</div>` : ''}

      <div class="ml-primary-row">
        <button type="button" class="ml-cta ${s.enabled ? 'is-on' : ''}" data-act="toggle-enabled">
          <span>${s.enabled ? '● 即時翻譯已開啟' : '○ 開啟自動翻譯'}</span>
        </button>
        <button type="button" class="ml-sec-btn ${this.showingOriginal ? 'is-active' : ''}" data-act="toggle-original">
          ${this.showingOriginal ? '切回譯文' : '對照原文'}
        </button>
      </div>

      <div class="ml-quick-row">
        <button type="button" class="ml-sec-btn" data-act="scan-now">掃描目前畫面圖片</button>
        <button type="button" class="ml-sec-btn ${s.incognitoMode ? 'is-incog' : ''}" data-act="toggle-incognito">
          ${s.incognitoMode ? '無痕模式：開' : '無痕模式：關'}
        </button>
      </div>

      ${
        s.provider === 'gemini'
          ? `<div class="ml-group">
              <div class="ml-label">模型模式（對位／速度一鍵切換）</div>
              <div class="ml-seg">
                <button type="button" class="${s.model === 'gemini-3.5-flash-lite' ? 'active' : ''}" data-model-preset="gemini-3.5-flash-lite">極速 3.5-Lite</button>
                <button type="button" class="${s.model === 'gemini-3.8-flash' ? 'active' : ''}" data-model-preset="gemini-3.8-flash">高精準 3.8-Flash</button>
              </div>
            </div>`
          : ''
      }

      <div class="ml-group">
        <div class="ml-label">翻譯範圍</div>
        <div class="ml-seg">
          <button type="button" class="${s.scope === 'both' ? 'active' : ''}" data-scope="both">圖片＋文章</button>
          <button type="button" class="${s.scope === 'images' ? 'active' : ''}" data-scope="images">僅漫畫圖片</button>
          <button type="button" class="${s.scope === 'text' ? 'active' : ''}" data-scope="text">僅網頁文字</button>
        </div>
      </div>

      <div class="ml-group">
        <div class="ml-label">漫畫文字排版方向（即時生效）</div>
        <div class="ml-seg">
          <button type="button" class="${s.orientationPref === 'auto' ? 'active' : ''}" data-orient="auto">自動原排</button>
          <button type="button" class="${s.orientationPref === 'vertical' ? 'active' : ''}" data-orient="vertical">強制直排</button>
          <button type="button" class="${s.orientationPref === 'horizontal' ? 'active' : ''}" data-orient="horizontal">強制橫排</button>
        </div>
      </div>

      <div class="ml-group">
        <div class="ml-label">網頁文章顯示方式</div>
        <div class="ml-seg">
          <button type="button" class="${s.domDisplayMode === 'replace' ? 'active' : ''}" data-dommode="replace">原位替換</button>
          <button type="button" class="${s.domDisplayMode === 'bilingual' ? 'active' : ''}" data-dommode="bilingual">雙語對照</button>
        </div>
      </div>

      <div class="ml-group">
        <div class="ml-label-row">
          <span>嵌字字體縮放（即時重繪）</span>
          <strong id="ml-scale-val">${Math.round(s.fontScale * 100)}%</strong>
        </div>
        <input class="ml-range" type="range" min="0.8" max="1.25" step="0.05" value="${s.fontScale}" data-field="fontScale" />
      </div>

      <div class="ml-stats">
        <div><span>已譯圖片</span><strong>${st.imagesTranslated}</strong></div>
        <div><span>對白框</span><strong>${st.regionsTranslated}</strong></div>
        <div><span>文章段</span><strong>${st.textBlocksTranslated}</strong></div>
        <div><span>快取</span><strong>${st.cacheHits}</strong></div>
      </div>
    `;
  }

  private renderSettingsTab(s: MangaLensSettings): string {
    const provInfo = PROVIDER_DEFAULTS[s.provider];
    const showKey = s.provider !== 'demo';
    const showCustomUrl = s.provider === 'openai-compatible';

    return `
      <div class="ml-group">
        <label class="ml-label">AI 視覺與翻譯供應商</label>
        <select class="ml-input" data-field="provider">
          ${(['gemini', 'openai', 'openai-compatible', 'demo'] as ProviderId[])
            .map(
              (id) =>
                `<option value="${id}" ${s.provider === id ? 'selected' : ''}>${PROVIDER_DEFAULTS[id].label}</option>`
            )
            .join('')}
        </select>
      </div>

      ${
        showCustomUrl
          ? `<div class="ml-group">
              <label class="ml-label">API Base URL</label>
              <input class="ml-input" type="url" placeholder="https://openrouter.ai/api/v1" value="${escapeAttr(s.customBaseUrl)}" data-field="customBaseUrl" />
            </div>`
          : ''
      }

      ${
        showKey
          ? `<div class="ml-group">
              <label class="ml-label">API Key（僅儲存於本機裝置）</label>
              <input class="ml-input" type="password" placeholder="貼上你的 API Key..." value="${escapeAttr(s.apiKey)}" data-field="apiKey" autocomplete="off" />
            </div>`
          : ''
      }

      ${
        s.provider !== 'demo'
          ? `<div class="ml-group">
              <label class="ml-label">模型名稱</label>
              <input class="ml-input" type="text" list="ml-models-list" value="${escapeAttr(s.model)}" placeholder="${escapeAttr(provInfo.defaultModel)}" data-field="model" />
              <datalist id="ml-models-list">
                ${provInfo.models.map((m) => `<option value="${escapeAttr(m)}"></option>`).join('')}
              </datalist>
            </div>`
          : ''
      }

      <div class="ml-group">
        <label class="ml-label">繁體中文翻譯風格</label>
        <select class="ml-input" data-field="style">
          ${(['zh-TW', 'zh-HK-written', 'zh-HK-cantonese'] as const)
            .map(
              (st) =>
                `<option value="${st}" ${s.style === st ? 'selected' : ''}>${STYLE_LABELS[st]}</option>`
            )
            .join('')}
        </select>
      </div>

      <div class="ml-checks">
        <label class="ml-check">
          <input type="checkbox" ${s.incognitoMode ? 'checked' : ''} data-field="incognitoMode" />
          <span>無痕模式（不存本地快取，並停用 API 記錄）</span>
        </label>
        <label class="ml-check">
          <input type="checkbox" ${s.translateSfx ? 'checked' : ''} data-field="translateSfx" />
          <span>同時翻譯漫畫擬聲詞（SFX）</span>
        </label>
        <label class="ml-check">
          <input type="checkbox" ${s.showOriginalOnHover ? 'checked' : ''} data-field="showOriginalOnHover" />
          <span>滑鼠懸停對白框顯示原文提示</span>
        </label>
      </div>

      <div class="ml-quick-row">
        <button type="button" class="ml-cta is-on" data-act="save-settings">儲存設定</button>
        <button type="button" class="ml-sec-btn" data-act="test-api">測試連線</button>
      </div>
      <button type="button" class="ml-sec-btn" data-act="clear-cache">清除快取並重新翻譯</button>

      ${
        this.testStatusText
          ? `<div class="ml-alert ${this.testStatusOk ? 'ok' : 'err'}">${escapeHtml(this.testStatusText)}</div>`
          : ''
      }
      <div class="ml-footnote">執行環境：${this.transport.platformName} · 快捷鍵 Alt+M 開關 / Alt+O 對照原圖</div>
    `;
  }

  private bindDrawerEvents(): void {
    const root = this.drawerEl;

    root.querySelector('[data-act="close"]')?.addEventListener('click', () => this.closeDrawer());

    root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as 'controls' | 'settings';
        this.render();
      });
    });

    root.querySelector('[data-act="toggle-enabled"]')?.addEventListener('click', () => {
      this.actions.onToggleEnabled();
    });

    root.querySelector('[data-act="toggle-original"]')?.addEventListener('click', () => {
      this.actions.onToggleOriginal();
    });

    root.querySelector('[data-act="scan-now"]')?.addEventListener('click', () => {
      this.actions.onScanNow();
    });

    root.querySelector('[data-act="toggle-incognito"]')?.addEventListener('click', () => {
      const next = !this.getSettings().incognitoMode;
      void this.actions.onUpdateSettings({ incognitoMode: next });
    });

    root.querySelector('[data-act="clear-cache"]')?.addEventListener('click', () => {
      void this.actions.onClearCacheAndRetranslate();
    });

    root.querySelectorAll<HTMLButtonElement>('[data-model-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const model = btn.dataset.modelPreset;
        if (model) {
          void this.actions.onUpdateSettings({ provider: 'gemini', model });
        }
      });
    });

    root.querySelectorAll<HTMLButtonElement>('[data-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.actions.onUpdateSettings({ scope: btn.dataset.scope as MangaLensSettings['scope'] });
      });
    });

    root.querySelectorAll<HTMLButtonElement>('[data-orient]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.actions.onUpdateSettings(
          { orientationPref: btn.dataset.orient as MangaLensSettings['orientationPref'] },
          true
        );
      });
    });

    root.querySelectorAll<HTMLButtonElement>('[data-dommode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.actions.onUpdateSettings({
          domDisplayMode: btn.dataset.dommode as MangaLensSettings['domDisplayMode'],
        });
      });
    });

    const range = root.querySelector<HTMLInputElement>('input[data-field="fontScale"]');
    if (range) {
      range.addEventListener('input', () => {
        const val = parseFloat(range.value);
        const label = root.querySelector('#ml-scale-val');
        if (label) label.textContent = `${Math.round(val * 100)}%`;
        void this.actions.onUpdateSettings({ fontScale: val }, true);
      });
    }

    const providerSel = root.querySelector<HTMLSelectElement>('select[data-field="provider"]');
    if (providerSel) {
      providerSel.addEventListener('change', () => {
        const prov = providerSel.value as ProviderId;
        void this.actions.onUpdateSettings({
          provider: prov,
          model: PROVIDER_DEFAULTS[prov].defaultModel,
        });
      });
    }

    root.querySelector('[data-act="save-settings"]')?.addEventListener('click', async () => {
      const partial = this.readSettingsForm();
      this.testStatusText = '設定已儲存！';
      this.testStatusOk = true;
      await this.actions.onUpdateSettings(partial);
    });

    root.querySelector('[data-act="test-api"]')?.addEventListener('click', async () => {
      const partial = this.readSettingsForm();
      await this.actions.onUpdateSettings(partial);
      this.testStatusText = '正在測試連線…';
      this.testStatusOk = true;
      this.render();

      const res = await testProviderConnection(this.getSettings(), this.transport);
      this.testStatusText = res.message;
      this.testStatusOk = res.ok;
      this.render();
    });
  }

  private readSettingsForm(): Partial<MangaLensSettings> {
    const root = this.drawerEl;
    const partial: Partial<MangaLensSettings> = {};
    const provider = root.querySelector<HTMLSelectElement>('select[data-field="provider"]')?.value as ProviderId | undefined;
    if (provider) partial.provider = provider;

    const apiKey = root.querySelector<HTMLInputElement>('input[data-field="apiKey"]')?.value;
    if (apiKey !== undefined) partial.apiKey = apiKey.trim();

    const model = root.querySelector<HTMLInputElement>('input[data-field="model"]')?.value;
    if (model !== undefined && model.trim()) partial.model = model.trim();

    const customBaseUrl = root.querySelector<HTMLInputElement>('input[data-field="customBaseUrl"]')?.value;
    if (customBaseUrl !== undefined) partial.customBaseUrl = customBaseUrl.trim();

    const style = root.querySelector<HTMLSelectElement>('select[data-field="style"]')?.value as MangaLensSettings['style'] | undefined;
    if (style) partial.style = style;

    const incog = root.querySelector<HTMLInputElement>('input[data-field="incognitoMode"]');
    if (incog) partial.incognitoMode = incog.checked;

    const sfx = root.querySelector<HTMLInputElement>('input[data-field="translateSfx"]');
    if (sfx) partial.translateSfx = sfx.checked;

    const hover = root.querySelector<HTMLInputElement>('input[data-field="showOriginalOnHover"]');
    if (hover) partial.showOriginalOnHover = hover.checked;

    return partial;
  }

  private setupDragAndTap(pill: HTMLButtonElement): void {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let origRight = 18;
    let origBottom = 26;

    const onStart = (clientX: number, clientY: number) => {
      dragging = true;
      moved = false;
      startX = clientX;
      startY = clientY;
      const rect = pill.getBoundingClientRect();
      origRight = window.innerWidth - rect.right;
      origBottom = window.innerHeight - rect.bottom;
    };

    const onMove = (clientX: number, clientY: number) => {
      if (!dragging) return;
      const dx = clientX - startX;
      const dy = clientY - startY;
      if (Math.hypot(dx, dy) > 6) moved = true;
      if (!moved) return;

      const nextRight = Math.max(8, Math.min(window.innerWidth - 64, origRight - dx));
      const nextBottom = Math.max(12, Math.min(window.innerHeight - 64, origBottom - dy));
      pill.style.right = `${nextRight}px`;
      pill.style.bottom = `${nextBottom}px`;
    };

    let suppressNextClick = false;
    const onEnd = () => {
      if (!dragging) return;
      dragging = false;
      if (moved) {
        suppressNextClick = true;
        setTimeout(() => {
          suppressNextClick = false;
        }, 80);
      }
    };

    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      if (suppressNextClick) return;
      this.drawerOpen = !this.drawerOpen;
      this.render();
    });

    pill.addEventListener('mousedown', (e) => {
      onStart(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', () => onEnd());

    pill.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        onStart(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );
    window.addEventListener(
      'touchmove',
      (e) => {
        if (!dragging || e.touches.length !== 1) return;
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );
    window.addEventListener('touchend', () => onEnd());
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, '&quot;');
}

const UI_STYLES = `
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif; }

  .ml-pill {
    position: fixed;
    right: 18px;
    bottom: 26px;
    height: 46px;
    min-width: 46px;
    padding: 0 13px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: linear-gradient(135deg, #1e1b4b 0%, #312e81 55%, #4338ca 100%);
    color: #fff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.42);
    cursor: pointer;
    pointer-events: auto;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
    transition: transform 140ms ease, box-shadow 140ms ease;
  }
  .ml-pill:active { transform: scale(0.95); }
  .ml-pill.is-on {
    background: linear-gradient(135deg, #4f46e5 0%, #0284c7 100%);
    box-shadow: 0 10px 30px rgba(79, 70, 229, 0.55);
  }
  .ml-pill-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #94a3b8;
  }
  .ml-pill.is-on .ml-pill-dot {
    background: #4ade80;
    box-shadow: 0 0 8px #4ade80;
  }
  .ml-pill.is-busy .ml-pill-dot {
    background: #38bdf8;
    animation: mlpulse 0.9s ease-in-out infinite;
  }
  .ml-pill-icon {
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 0.02em;
  }
  .ml-pill-count {
    font-size: 11px;
    font-weight: 700;
    color: #e0f2fe;
  }
  .ml-pill-count:empty { display: none; }

  .ml-drawer {
    position: fixed;
    right: 18px;
    bottom: 84px;
    width: 344px;
    max-width: calc(100vw - 24px);
    max-height: min(78vh, 620px);
    display: none;
    flex-direction: column;
    border-radius: 18px;
    background: rgba(15, 23, 42, 0.95);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border: 1px solid rgba(148, 163, 184, 0.22);
    color: #f8fafc;
    box-shadow: 0 22px 54px rgba(0, 0, 0, 0.5);
    overflow: hidden;
    pointer-events: auto;
  }
  .ml-drawer.open { display: flex; }

  @media (max-width: 560px) {
    .ml-drawer {
      left: 10px;
      right: 10px;
      bottom: 82px;
      width: auto;
      max-width: none;
      max-height: 76vh;
      border-radius: 20px;
    }
  }

  .ml-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 13px 15px 10px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.14);
  }
  .ml-brand { display: flex; align-items: center; gap: 10px; }
  .ml-logo {
    width: 30px; height: 30px; border-radius: 9px;
    background: linear-gradient(135deg, #6366f1, #0ea5e9);
    display: inline-flex; align-items: center; justify-content: center;
    font-weight: 900; font-size: 15px; color: #fff;
  }
  .ml-title { font-weight: 800; font-size: 14px; line-height: 1.2; display: flex; align-items: center; gap: 6px; }
  .ml-incog-tag {
    font-size: 10px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(168, 85, 247, 0.25);
    border: 1px solid rgba(192, 132, 252, 0.55);
    color: #e9d5ff;
  }
  .ml-sub { font-size: 11px; color: #94a3b8; margin-top: 2px; }
  .ml-icon-btn {
    width: 28px; height: 28px; border-radius: 8px; border: 0;
    background: rgba(255,255,255,0.08); color: #cbd5e1; cursor: pointer;
    font-size: 13px;
  }
  .ml-icon-btn:hover { background: rgba(255,255,255,0.16); color: #fff; }

  .ml-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    padding: 8px 14px 4px;
  }
  .ml-tab {
    border: 0;
    border-radius: 9px;
    padding: 7px 10px;
    background: rgba(255,255,255,0.06);
    color: #94a3b8;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .ml-tab.active {
    background: rgba(99, 102, 241, 0.25);
    color: #e0e7ff;
    box-shadow: inset 0 0 0 1px rgba(129, 140, 248, 0.5);
  }

  .ml-body {
    padding: 12px 14px 15px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }

  .ml-primary-row, .ml-quick-row {
    display: grid;
    grid-template-columns: 1.4fr 1fr;
    gap: 8px;
  }
  .ml-quick-row { grid-template-columns: 1fr 1fr; }

  .ml-cta {
    border: 0;
    border-radius: 11px;
    padding: 10px 12px;
    background: rgba(255,255,255,0.1);
    color: #f8fafc;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    transition: background 140ms ease;
  }
  .ml-cta.is-on {
    background: linear-gradient(135deg, #4f46e5, #0284c7);
  }
  .ml-sec-btn {
    border: 1px solid rgba(148,163,184,0.24);
    border-radius: 11px;
    padding: 9px 10px;
    background: rgba(255,255,255,0.05);
    color: #e2e8f0;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .ml-sec-btn.is-active {
    background: rgba(245, 158, 11, 0.22);
    border-color: rgba(251, 191, 36, 0.6);
    color: #fde68a;
  }
  .ml-sec-btn.is-incog {
    background: rgba(168, 85, 247, 0.2);
    border-color: rgba(192, 132, 252, 0.55);
    color: #e9d5ff;
  }

  .ml-group { display: flex; flex-direction: column; gap: 5px; }
  .ml-label, .ml-label-row {
    font-size: 11.5px;
    font-weight: 600;
    color: #94a3b8;
  }
  .ml-label-row { display: flex; justify-content: space-between; align-items: center; }
  .ml-label-row strong { color: #e2e8f0; }

  .ml-seg {
    display: flex;
    gap: 4px;
    background: rgba(255,255,255,0.05);
    padding: 3px;
    border-radius: 10px;
  }
  .ml-seg button {
    flex: 1;
    border: 0;
    border-radius: 8px;
    padding: 6px 4px;
    background: transparent;
    color: #cbd5e1;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .ml-seg button.active {
    background: #4f46e5;
    color: #fff;
  }

  .ml-input {
    width: 100%;
    padding: 8px 10px;
    border-radius: 9px;
    border: 1px solid rgba(148,163,184,0.28);
    background: rgba(15, 23, 42, 0.85);
    color: #f8fafc;
    font-size: 12.5px;
    outline: none;
  }
  .ml-input:focus { border-color: #6366f1; }

  .ml-range { width: 100%; accent-color: #6366f1; }

  .ml-checks { display: flex; flex-direction: column; gap: 7px; }
  .ml-check {
    display: flex; align-items: center; gap: 8px;
    font-size: 12.5px; color: #e2e8f0; cursor: pointer;
  }
  .ml-check input { accent-color: #6366f1; width: 15px; height: 15px; }

  .ml-stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    padding-top: 6px;
    border-top: 1px solid rgba(148,163,184,0.14);
  }
  .ml-stats > div {
    background: rgba(255,255,255,0.04);
    border-radius: 9px;
    padding: 6px 4px;
    text-align: center;
  }
  .ml-stats span { display: block; font-size: 10px; color: #94a3b8; }
  .ml-stats strong { display: block; font-size: 14px; color: #f8fafc; margin-top: 2px; }

  .ml-alert {
    padding: 8px 10px;
    border-radius: 9px;
    font-size: 12px;
    line-height: 1.45;
  }
  .ml-alert.warn { background: rgba(245,158,11,0.16); border: 1px solid rgba(251,191,36,0.4); color: #fde68a; }
  .ml-alert.err { background: rgba(239,68,68,0.16); border: 1px solid rgba(248,113,113,0.4); color: #fecaca; }
  .ml-alert.ok { background: rgba(34,197,94,0.16); border: 1px solid rgba(74,222,128,0.4); color: #bbf7d0; }

  .ml-footnote {
    font-size: 10.5px;
    color: #64748b;
    text-align: center;
  }

  @keyframes mlpulse {
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.45); opacity: 0.65; }
  }
`;
