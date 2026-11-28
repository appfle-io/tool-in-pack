#!/usr/bin/env node
/**
 * v1.30.0 실화면 캡처 — 모바일(390×844)과 데스크톱(1180×800)에서
 * 홈(리스트·그리드) · 설정(2단) · 이미지 편집 · 영상 편집 · 원형 런처를 저장한다.
 * 검수용이며 배포에는 쓰지 않는다.  TIP_PLAYWRIGHT 로 playwright 경로를 준다.
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.TIP_PLAYWRIGHT || 'playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'browser', 'v130');
mkdirSync(OUT, { recursive: true });
const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.webm':'video/webm','.woff2':'font/woff2'};
const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let path = normalize(join(ROOT, url === '/' ? 'index.html' : url));
  if (!path.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html');
  if (!existsSync(path)) { res.writeHead(404).end('nf'); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(readFileSync(path));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'] });

const MOCK = `(() => {
  const calls = []; window.__TIP_CALLS__ = calls;
  try { Object.defineProperty(navigator, 'serviceWorker', { value: { register: () => Promise.reject(new Error('no sw')), ready: Promise.reject(new Error('no sw')), controller: null, addEventListener(){}, removeEventListener(){} }, configurable: true }); } catch {}
  const answers = { get_autostart:false, calendar_list:[{id:'c1',title:'개인',color:'#2E5E4E'}], media_state:{app:'Music',playing:false,title:'',artist:'',position:0,duration:0}, notch_metrics:{hasNotch:true,notchWidth:200,notchHeight:32,screenWidth:1512,screenHeight:982}, voice_mic_status:{status:'authorized',label:'허용됨'}, check_app_update:{available:false,current:'1.30.0',message:'최신 버전입니다'}, get_radial_shortcut:'Control+Shift+Space', open_tool:null, hide_radial:null };
  window.__TAURI__ = { core: { invoke(cmd,args){ calls.push({command:cmd,args:args||{}}); if (cmd==='notch_cursor_inside') return Promise.resolve(false); return Promise.resolve(Object.prototype.hasOwnProperty.call(answers,cmd)?answers[cmd]:null); } }, event: { listen:()=>Promise.resolve(()=>{}), emit:()=>Promise.resolve(), emitTo:()=>Promise.resolve() } };
})();`;

async function shot(name, viewport, prepare, { mock = true, dark = false } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: dark ? 'dark' : 'light', acceptDownloads: true, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
  if (mock) await context.addInitScript(MOCK);
  if (dark) await context.addInitScript("try{localStorage.setItem('tip.theme','dark')}catch(e){}");
  const page = await context.newPage();
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('tip.order.v1'); localStorage.removeItem('tip.categoryOrder.v1'); } catch {} });
  await prepare(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, `${name}.png`), fullPage: false });
  console.log('shot', name);
  await context.close();
}

const desktop = { width: 1180, height: 800 };
const mobile = { width: 390, height: 844 };

await shot('desktop-home-list', desktop, async (page) => { await page.reload({ waitUntil: 'networkidle' }); });
await shot('desktop-home-grid', desktop, async (page) => {
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('.home-layout-btn');
  await page.waitForTimeout(400);
});
await shot('desktop-settings-general', desktop, async (page) => {
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('#settings-btn');
  await page.waitForSelector('.sheet .sheet-tabs');
});
await shot('desktop-settings-radial', desktop, async (page) => {
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('#settings-btn');
  await page.waitForSelector('.sheet .sheet-tabs');
  await page.click('.sheet-tab[data-tab="menunotch"]');
});
await shot('desktop-image-editor', desktop, async (page) => {
  await page.goto(`${BASE}/index.html#/image-editor`, { waitUntil: 'networkidle' });
  await page.setInputFiles('#ie-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForTimeout(900);
});
await shot('desktop-image-editor-collage', desktop, async (page) => {
  await page.goto(`${BASE}/index.html#/image-editor`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { document.querySelector('#ie-input').multiple = true; });
  await page.setInputFiles('#ie-input', [join(ROOT, 'samples/sample.jpg'), join(ROOT, 'samples/sample.png'), join(ROOT, 'samples/sample.jpg')]);
  await page.waitForTimeout(900);
  await page.click('.ie-seg-btn:has-text("4분할")');
  await page.waitForTimeout(400);
});
await shot('desktop-video-editor', desktop, async (page) => {
  await page.goto(`${BASE}/index.html#/video-editor`, { waitUntil: 'networkidle' });
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.ve-btn-primary', { hasText: '영상·이미지 추가' }).click();
  await (await chooser).setFiles(join(ROOT, 'browser', 'v130-sample.webm'));
  await page.waitForTimeout(1600);
}, { mock: false });
await shot('mobile-home', mobile, async (page) => { await page.reload({ waitUntil: 'networkidle' }); });
await shot('mobile-settings', mobile, async (page) => {
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('#settings-btn');
  await page.waitForSelector('.sheet .sheet-tabs');
});
await shot('mobile-image-editor', mobile, async (page) => {
  await page.goto(`${BASE}/index.html#/image-editor`, { waitUntil: 'networkidle' });
  await page.setInputFiles('#ie-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForTimeout(900);
});

// 모바일 영상 — 웹 모드(파일 고르기)로 넣는다.
{
  const context = await browser.newContext({ viewport: mobile, locale: 'ko-KR', isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto(`${BASE}/index.html#/video-editor`, { waitUntil: 'networkidle' });
  await page.locator('.ve-mobile-btn', { hasText: '미디어' }).click();
  await page.waitForTimeout(300);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.ve-btn-primary', { hasText: '영상·이미지 추가' }).click();
  await (await chooser).setFiles(join(ROOT, 'browser', 'v130-sample.webm'));
  await page.waitForTimeout(1600);
  await page.screenshot({ path: join(OUT, 'mobile-video.png') });
  await page.locator('.ve-mobile-btn', { hasText: '자막' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(OUT, 'mobile-video-sheet.png') });
  await context.close();
  console.log('shot mobile-video');
}

// 원형 런처 (다크)
{
  const context = await browser.newContext({ viewport: { width: 380, height: 380 }, colorScheme: 'dark' });
  await context.addInitScript(MOCK);
  await context.addInitScript("try{localStorage.setItem('tip.theme','dark')}catch(e){}");
  const page = await context.newPage();
  await page.goto(`${BASE}/radial.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.setItem('tip.radialFavorites.v1', JSON.stringify(['timer','qr-gen','doc-reader','pdf-tools','md-editor','image-editor','unit-converter','color-tools'])));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const first = await page.locator('.radial-sector').nth(2).boundingBox();
  await page.mouse.move(first.x + first.width / 2, first.y + first.height * 0.8);
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(OUT, 'radial-dark.png'), omitBackground: true });
  console.log('shot radial');
  await context.close();
}

await browser.close();
server.close();
