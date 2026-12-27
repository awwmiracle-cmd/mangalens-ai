import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import esbuild from 'esbuild';
import { generateAllIcons } from './generate-icons.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const EXT_DIR = path.join(DIST, 'chrome-extension');
const FIREFOX_DIR = path.join(DIST, 'firefox-extension');
const USERSCRIPT_DIR = path.join(DIST, 'userscript');
const DEMO_DIR = path.join(DIST, 'demo');

const USERSCRIPT_HEADER = `// ==UserScript==
// @name         MangaLens AI — 漫畫圖片與網頁自動翻譯（繁體中文）
// @name:en      MangaLens AI — Manga Image & Web Auto-Translator
// @namespace    https://github.com/awwmiracle-cmd/mangalens-ai
// @version      1.0.0
// @description  自動識別網頁圖片、漫畫對白框與網頁文章的外語，保留原位排版與字型風格即時轉換為繁體中文（支援 Android Firefox/Edge、iPhone/iPad Safari 與電腦）
// @author       MangaLens
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @connect      *
// @downloadURL  https://raw.githubusercontent.com/awwmiracle-cmd/mangalens-ai/main/dist/userscript/mangalens-translator.user.js
// @updateURL    https://raw.githubusercontent.com/awwmiracle-cmd/mangalens-ai/main/dist/userscript/mangalens-translator.user.js
// @run-at       document-idle
// ==/UserScript==
`;

async function buildAll() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(EXT_DIR, { recursive: true });
  fs.mkdirSync(FIREFOX_DIR, { recursive: true });
  fs.mkdirSync(USERSCRIPT_DIR, { recursive: true });
  fs.mkdirSync(DEMO_DIR, { recursive: true });

  const common = {
    bundle: true,
    minify: false,
    sourcemap: false,
    target: ['es2022', 'chrome114', 'firefox120', 'safari16'],
    logLevel: 'info',
  };

  // 1. Chrome MV3 Extension bundles
  await Promise.all([
    esbuild.build({
      ...common,
      entryPoints: [path.join(ROOT, 'src/extension/background.ts')],
      outfile: path.join(EXT_DIR, 'background.js'),
      format: 'esm',
    }),
    esbuild.build({
      ...common,
      entryPoints: [path.join(ROOT, 'src/extension/content.ts')],
      outfile: path.join(EXT_DIR, 'content.js'),
      format: 'iife',
    }),
    esbuild.build({
      ...common,
      entryPoints: [path.join(ROOT, 'src/extension/popup.ts')],
      outfile: path.join(EXT_DIR, 'popup.js'),
      format: 'iife',
    }),
  ]);

  // Copy extension static files
  fs.copyFileSync(path.join(ROOT, 'src/extension/manifest.json'), path.join(EXT_DIR, 'manifest.json'));
  fs.copyFileSync(path.join(ROOT, 'src/extension/popup.html'), path.join(EXT_DIR, 'popup.html'));
  fs.copyFileSync(path.join(ROOT, 'src/extension/popup.css'), path.join(EXT_DIR, 'popup.css'));
  generateAllIcons(path.join(EXT_DIR, 'icons'));

  // 2. Firefox MV3 Extension (Desktop + Firefox for Android)
  fs.cpSync(EXT_DIR, FIREFOX_DIR, { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, 'src/extension/manifest.firefox.json'),
    path.join(FIREFOX_DIR, 'manifest.json')
  );

  // 3. Cross-platform Userscript bundle (Android Firefox/Edge Tampermonkey + iOS/iPadOS Safari)
  await esbuild.build({
    ...common,
    entryPoints: [path.join(ROOT, 'src/userscript/entry.ts')],
    outfile: path.join(USERSCRIPT_DIR, 'mangalens-translator.user.js'),
    format: 'iife',
    banner: { js: USERSCRIPT_HEADER },
  });

  // 4. Interactive Demo & Live Test Bench
  await esbuild.build({
    ...common,
    entryPoints: [path.join(ROOT, 'src/demo/main.ts')],
    outfile: path.join(DEMO_DIR, 'demo.js'),
    format: 'iife',
  });
  fs.copyFileSync(path.join(ROOT, 'src/demo/index.html'), path.join(DEMO_DIR, 'index.html'));

  // 5. Package .zip (Chrome) and .xpi (Firefox)
  try {
    const zipPath = path.join(DIST, 'mangalens-chrome-extension.zip');
    execSync(`zip -rq "${zipPath}" .`, { cwd: EXT_DIR });
    console.log(`Packaged ${zipPath}`);

    const xpiPath = path.join(DIST, 'mangalens-firefox-extension.xpi');
    execSync(`zip -rq "${xpiPath}" .`, { cwd: FIREFOX_DIR });
    console.log(`Packaged ${xpiPath}`);
  } catch {
    console.warn('zip CLI not available; skipping .zip/.xpi creation.');
  }

  console.log('\nBuild completed successfully:');
  console.log(`  Chrome MV3 Extension : ${EXT_DIR}`);
  console.log(`  Firefox MV3 Extension: ${FIREFOX_DIR}`);
  console.log(`  Userscript (All Mob.): ${path.join(USERSCRIPT_DIR, 'mangalens-translator.user.js')}`);
  console.log(`  Interactive Demo     : ${path.join(DEMO_DIR, 'index.html')}`);
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
