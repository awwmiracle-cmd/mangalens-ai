import { MangaLensEngine } from '../shared/engine';
import { DirectBrowserTransport } from '../shared/transport';
import type { MangaLensSettings } from '../shared/types';
import {
  generateEnglishComicPanel,
  generateJapaneseMangaPanel,
  generateKoreanWebtoonPanel,
} from './demo-panels';

async function bootDemo(): Promise<void> {
  // Populate procedural high-res manga test panels
  const jpImg = document.getElementById('imgJpManga') as HTMLImageElement;
  const enImg = document.getElementById('imgEnComic') as HTMLImageElement;
  const krImg = document.getElementById('imgKrWebtoon') as HTMLImageElement;

  jpImg.src = generateJapaneseMangaPanel();
  enImg.src = generateEnglishComicPanel();
  krImg.src = generateKoreanWebtoonPanel();

  await Promise.all(
    [jpImg, enImg, krImg].map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) resolve();
          else img.onload = () => resolve();
        })
    )
  );

  // Default to built-in Demo Mode (Taiwan Traditional Chinese) unless user already configured a live API key
  const autoStart = new URLSearchParams(window.location.search).get('autostart') === '1';
  const transport = new DirectBrowserTransport({
    provider: 'demo',
    style: 'zh-TW',
    enabled: autoStart,
  });

  const engine = new MangaLensEngine(transport);
  (window as any).__MANGALENS_DEMO__ = engine;
  await engine.init();

  const btnToggle = document.getElementById('btnToggleTranslate') as HTMLButtonElement;
  const btnCompare = document.getElementById('btnCompare') as HTMLButtonElement;
  const selStyle = document.getElementById('selStyle') as HTMLSelectElement;
  const selOrient = document.getElementById('selOrient') as HTMLSelectElement;
  const btnSettings = document.getElementById('btnOpenSettings') as HTMLButtonElement;
  const btnUpload = document.getElementById('btnUpload') as HTMLButtonElement;
  const fileUpload = document.getElementById('fileUpload') as HTMLInputElement;
  const customWrap = document.getElementById('customPreviewWrap') as HTMLDivElement;

  engine.subscribe((s) => {
    btnToggle.textContent = s.enabled ? '● 即時翻譯進行中（點此關閉）' : '開啟即時翻譯';
    selStyle.value = s.style;
    selOrient.value = s.orientationPref;
  });

  btnToggle.addEventListener('click', () => void engine.toggleEnabled());
  btnCompare.addEventListener('click', () => engine.toggleShowOriginal());
  btnSettings.addEventListener('click', () => engine.openSettings());

  selStyle.addEventListener('change', () => {
    void engine.updateSettings({ style: selStyle.value as MangaLensSettings['style'] });
  });

  selOrient.addEventListener('change', () => {
    void engine.updateSettings(
      { orientationPref: selOrient.value as MangaLensSettings['orientationPref'] },
      true
    );
  });

  btnUpload.addEventListener('click', () => fileUpload.click());
  fileUpload.addEventListener('change', () => {
    const file = fileUpload.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    customWrap.innerHTML = '';
    const img = document.createElement('img');
    img.src = url;
    img.alt = file.name;
    // Allow MangaLens to translate this custom uploaded image (note: parent has data-mangalens-ignore)
    customWrap.setAttribute('data-mangalens-ignore', 'false');
    img.onload = () => {
      engine.translateSingleImage(img, true);
    };
    customWrap.appendChild(img);
  });
}

void bootDemo();
