#!/usr/bin/env node
// record.mjs - record a scripted Playwright scenario as REAL screen video.
//
// The scenario drives the live page; what you get is a continuous video of the interaction: typing,
// clicks, scrolls, transitions, loading states, with the injected pointer overlay (cursor.js).
// Two capture modes (--capture):
//
//   screencast (default; macOS and Linux, no display needed)
//     Playwright's Chromium in HEADLESS mode, recorded with the DevTools screencast (CDP
//     Page.startScreencast). The screencast only emits a frame when the page changes, so every frame is
//     stored with its own timestamp and ffmpeg builds a constant-rate video (--fps) from them with their
//     real durations: a frame stays on screen exactly as long as the page stayed unchanged, and the last
//     one is held until the recording stops. Frame timestamps are the wall clock, the same clock as the
//     scenario's at(t), so video time equals scenario time (the end of the red marker in the video falls
//     on the scenario's time 0, within one frame). Frames are JPEG quality 95 (--shot-format png keeps them
//     lossless, slower and heavier). Output size is exactly the viewport x scale in device px (1440x900 at
//     1.5 -> 2160x1350; --frame 1080 -> 1920x1080); the log line says so after checking it with ffprobe.
//     Phone: the whole host window is captured, then ffmpeg crops exactly the prototype iframe rect
//     (dev.x*scale, dev.y*scale, 390*scale x 844*scale), so the clip is 780x1688 at scale 2, as in x11.
//     Limits of headless: there is no real window, so no native scrollbars, native form popups (the
//     <select> list, date pickers) or OS cursor ever show; the pointer is the injected overlay, as always.
//
//   x11 (Linux only)
//     Xvfb virtual display + HEADED Chromium on it + ffmpeg x11grab. Unchanged from earlier versions: use
//     it when something must render in a real window (native popups). Heavier: needs Xvfb and an ffmpeg
//     with x11grab, and leaves a 2 px strip at the right/bottom edge that compose.py trims.
//
// Dependencies: Node 18+, `playwright` (npm), a Chromium binary (npx playwright install chromium, or
// CHROME_PATH), ffmpeg with libx264. x11 also needs Xvfb and x11grab. Run check_env.sh first
// (check_env.sh --x11 for the x11 mode).
//
// Usage:
//   node record.mjs --scenario scenario.mjs --url https://localhost:3000/ --mode desktop --out desktop.mkv
//   node record.mjs --scenario scenario.mjs --url https://localhost:3000/ --mode phone   --out phone.mkv
//   node record.mjs ... --mode desktop --frame 1080 --out desktop.mkv     # a full-screen 16:9 desktop take
//
// Desktop and phone IN PARALLEL on the same clock: use run_pair.sh (two browsers started together; in x11
// mode also two displays), or start the two commands yourself with `&` / wait (x11: different --display and
// --port values).
//
// Options:
//   --scenario FILE   module exporting `run(ctx)` and optionally `setup(ctx)` (required)
//   --url URL         page to open; passed to the scenario as ctx.url (setup() opens it)
//   --mode MODE       desktop | phone (default desktop)
//   --capture C       screencast | x11 (default screencast, see above)
//   --out FILE        output video (default <mode>.mkv). mkv survives an abrupt stop.
//   --cues FILE       JSON cue list (key -> seconds), passed as ctx.cues
//   --frame 1080|1440 desktop only: a full-screen 16:9 take, ready for `compose.py --desktop` alone:
//                     viewport 1920x1080 at scale 1 (1080p, 1920x1080) or 4/3 (1440p, 2560x1440).
//                     Explicit --width/--height/--scale override it
//   --width/--height  desktop: viewport in CSS px (default 1440x900)
//                     phone: size of the host WINDOW in CSS px (default: device + 40 px margin
//                     each side, at least 500 wide, the Chromium minimum); rarely needed
//   --device WxH      phone only: the prototype's screen in CSS px (default 390x844)
//   --scale N         device scale factor (desktop 1.5 -> 2160x1350, phone 2 -> 780x1688 clip)
//   --safe-top N      phone only: top safe-area inset, CSS px (default 47, the status area)
//   --safe-bottom N   phone only: bottom safe-area inset (default 34, the home indicator)
//   --safe-radius N   phone only: screen corner radius at 390 px width (default 44; scales with
//                     the device width). compose.py rounds the screen with the same radius
//   --no-status-bar   phone only: do not draw the fake status bar and home indicator
//   --no-safe-check   phone only: skip the safe-area check (see below)
//   --display N       x11 only: X display number (default 90 desktop, 91 phone)
//   --port N          x11 only: Chromium remote-debugging port (default 9390 desktop, 9391 phone)
//   --fps N           output frame rate (default 30)
//   --crf N           x264 quality of the raw capture (default 12; near-lossless)
//   --shot-format F   screencast only: jpeg (default, quality 95) | png (lossless frames)
//   --lead S          seconds of marker (solid red) before scenario time 0 (default 1.2)
//   --hold S          seconds kept recording after run() returns (default 0.7)
//   --no-cursor       do not draw the pointer (slides and other non-interactive pages only)
//   --keep-ui         keep the pointer overlay's scrollbar/focus-ring/tooltip cleanup off
//   --hide SELECTORS  CSS selectors hidden in every frame during capture: the prototype's own tools
//                     (a control panel, a debug button), e.g. --hide '[data-corner], .pc-root'
//
// Scenario contract (see scenario-example.mjs):
//   export async function setup(ctx) { await ctx.open(ctx.url); ... }        // not recorded
//   export async function run(ctx)   { await ctx.at(ctx.cues.start); ... }   // recorded, t=0 at start
// ctx = { page, app, frame, open(url), pointer, cues, mode, url, vw, vh, device, sleep,
//         at(t), now(), mark(name), checkSafeArea(label), log }
//   app     what the scenario drives: the Page on desktop, a FrameLocator on the phone. Always use
//           app.locator(...), app.getByRole(...) etc. so one scenario works for both modes
//   open(u) opens the prototype: page.goto on desktop, loads it into the phone iframe
//   frame   the Playwright Frame holding the prototype (the main frame on desktop)
//   page    desktop: the prototype page. Phone: the HOST page (use it for the mouse and keyboard,
//           not for locating prototype elements; pointer.* already handles that)
//   device  phone only: the iframe rect in host CSS px { x, y, w, h, safe: {top, bottom, radius} }
//   at(t)   waits until scenario time t seconds; records LATE if the scenario is already behind
//   mark(n) logs an event with its scenario time (written to <out>.json); on the phone it also
//           runs the safe-area check
//
// Phone capture: the prototype runs inside an iframe of exactly --device CSS px (390x844) embedded in a
// host page (phone_host.mjs), centered on a flat background, in a window of at least 500 px (the Chromium
// minimum). The prototype therefore lays out at a real phone width. Only the iframe rect is kept (ffmpeg
// x11grab region, or the crop after the screencast), in screen pixels, so the clip is exactly device x scale
// (780x1688 at 2). The host page tells the prototype its safe areas through CSS custom properties on its
// root element (--safe-area-inset-top/-bottom/-left/-right, --safe-area-corner-radius, in px) and through the
// browser's safe-area emulation when available, so env(safe-area-inset-*) works as well. A fake status bar and
// home indicator are drawn in the insets. The prototype must be framable (no X-Frame-Options /
// frame-ancestors that block the host). The pointer dot is drawn inside the iframe's own document.
//
// Safe-area check (phone): the elements with an interactive role (links, buttons, inputs,
// role=button/tab/..., onclick, focusable) that are visible and whose box touches a rounded
// corner zone, the top inset band or the bottom inset band are reported as events named
// SAFE-AREA (zone, element, rect, fixed) in <out>.json and as warnings on stderr. It runs
// after setup (page at rest) and at every mark(); call ctx.checkSafeArea(label) for more.
// Scrolling content passes through the bands while it moves: judge those at resting points.
//
// Time zero: a red marker covers the page while the capture starts, then disappears. compose.py finds
// the first non-red frame and cuts both clips there, so desktop and phone share t=0. The <out>.json event
// log records the capture mode, sizes and (screencast) the expected marker end.
//
// x11 notes: the 'Chrome for Testing' banner is removed with --test-type --disable-infobars. The window is
// fullscreen (--kiosk) on a display exactly the size of the capture, so the video is the page and nothing
// else. Chromium refuses windows narrower than 500 CSS px, which is why the phone prototype is not the
// window itself but an iframe inside it (see Phone capture; the headless viewport has no such limit but
// keeps the same host layout so both modes look the same).

import { spawn, execSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import cursor from './cursor.js';
import { loadPlaywright, phoneGeometry, hostPage, installPhone, installHide, installHoverStrip } from './phone_host.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg, code = 2) => { console.error('record.mjs: ' + msg); process.exit(code); };

// ---- arguments -------------------------------------------------------------
const argv = process.argv.slice(2);
const flags = new Set(['--no-cursor', '--keep-ui', '--no-status-bar', '--no-safe-check', '--help']);
const opt = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith('--')) fail('unexpected argument ' + a);
  if (flags.has(a)) opt[a.slice(2)] = true;
  else { opt[a.slice(2)] = argv[++i]; if (opt[a.slice(2)] === undefined) fail('missing value for ' + a); }
}
if (opt.help || !opt.scenario) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).slice(0, 112).map((l) => l.slice(3)).join('\n'));
  process.exit(opt.help ? 0 : 2);
}
const mode = opt.mode || 'desktop';
if (!['desktop', 'phone'].includes(mode)) fail('--mode must be desktop or phone');
const phone = mode === 'phone';
const capture = opt.capture || 'screencast';
if (!['screencast', 'x11'].includes(capture)) fail('--capture must be screencast or x11');
const x11 = capture === 'x11';
const shotFormat = opt['shot-format'] || 'jpeg';
if (!['jpeg', 'png'].includes(shotFormat)) fail('--shot-format must be jpeg or png');
if (opt.frame !== undefined) {
  if (phone) fail('--frame is for the desktop take (a full-screen 16:9 frame); the phone clip is always the device screen');
  if (!['1080', '1440'].includes(opt.frame)) fail('--frame must be 1080 or 1440');
}
const dsf = +(opt.scale || (opt.frame ? (opt.frame === '1440' ? 4 / 3 : 1) : phone ? 2 : 1.5));
const [fw, fh] = (opt.device || '390x844').split('x').map(Number);
if (!(fw > 0 && fh > 0)) fail('--device must look like 390x844');
const safe = {
  top: +(opt['safe-top'] ?? 47), bottom: +(opt['safe-bottom'] ?? 34),
  radius: +(opt['safe-radius'] ?? 44) * fw / 390,
};
let vw, vh, dev;
if (phone) {
  try { ({ vw, vh, dev } = phoneGeometry({ fw, fh, width: opt.width, height: opt.height, safe })); } catch (e) { fail(e.message); }
} else {
  vw = +(opt.width || (opt.frame ? 1920 : 1440));
  vh = +(opt.height || (opt.frame ? 1080 : 900));
  dev = null;
}
const display = +(opt.display || (phone ? 91 : 90));
const port = +(opt.port || (phone ? 9391 : 9390));
const fps = +(opt.fps || 30);
const crf = String(opt.crf || 12);
const lead = +(opt.lead || 1.2);
const hold = +(opt.hold || 0.7);
const out = resolve(opt.out || `${mode}.mkv`);
const W = Math.round(vw * dsf), H = Math.round(vh * dsf);                   // the window in device px
const ev = (n) => Math.ceil(n / 2) * 2;                                     // yuv420p needs even sizes
// What ends up in the video: the whole window on desktop, exactly the iframe rect on the phone.
const cap = phone
  ? { x: Math.round(dev.x * dsf), y: Math.round(dev.y * dsf), w: ev(Math.round(fw * dsf)), h: ev(Math.round(fh * dsf)) }
  : { x: 0, y: 0, w: W, h: H };
if (phone && vw < 500 && x11) console.warn('record.mjs: warning: Chromium windows are at least 500 CSS px wide; --width ' + vw + ' will be widened.');
if (phone && (cap.x + cap.w > W || cap.y + cap.h > H)) fail('capture rect falls outside the window');
if (!x11 && (ev(cap.w) !== cap.w || ev(cap.h) !== cap.h || W % 2 || H % 2) && !phone) console.warn(`record.mjs: note: ${W}x${H} has an odd side; the video is padded to even sizes`);
const outW = ev(cap.w), outH = ev(cap.h);

// ---- environment checks (fail loudly, never fall back to stills) ----------
const have = (c) => { try { execSync(`command -v ${c}`, { stdio: 'ignore' }); return true; } catch { return false; } };
if (!have('ffmpeg')) fail('ffmpeg not found. Install it (macOS: brew install ffmpeg; Linux: apt-get install -y ffmpeg).', 3);
if (x11) {
  if (process.platform !== 'linux') fail(`--capture x11 needs Linux (Xvfb and x11grab); this is ${process.platform}. Use the default --capture screencast.`, 3);
  if (!have('Xvfb')) fail('Xvfb not found. Install it (apt-get install -y xvfb). x11 capture is impossible without a virtual display; use --capture screencast, and do NOT substitute screenshots.', 3);
  try { if (!/x11grab/.test(execSync('ffmpeg -hide_banner -devices 2>&1', { stdio: ['ignore', 'pipe', 'pipe'] }).toString())) fail('this ffmpeg has no x11grab device (apt-get install -y ffmpeg).', 3); } catch { /* checked when ffmpeg starts */ }
}

const playwright = loadPlaywright((m) => fail(m, 3));
const chromePath = process.env.CHROME_PATH || '';
if (x11 || chromePath) {
  const p = chromePath || playwright.chromium.executablePath();
  if (!existsSync(p)) fail(`Chromium binary not found at ${p}. Run: npx playwright install chromium (or set CHROME_PATH).`, 3);
}

// ---- processes -------------------------------------------------------------
const procs = [];
let profile = null;
let shotDir = null;
const hostFile = join(tmpdir(), `rec-host-${process.pid}.html`);
async function cleanup() {
  for (const p of procs.reverse()) { try { p.kill('SIGTERM'); } catch { /* gone */ } }
  if (procs.length) await sleep(300);
  for (const p of procs) { try { p.kill('SIGKILL'); } catch { /* gone */ } }
  for (const d of [profile, shotDir]) { if (d) { try { rmSync(d, { recursive: true, force: true }); } catch { /* ignore */ } } }
  try { rmSync(hostFile, { force: true }); } catch { /* ignore */ }
  if (x11) for (const f of [`/tmp/.X${display}-lock`, `/tmp/.X11-unix/X${display}`]) { try { rmSync(f, { force: true }); } catch { /* ignore */ } }
}
process.on('SIGINT', async () => { await cleanup(); process.exit(130); });

if (phone) writeFileSync(hostFile, hostPage({ dev, fw, fh, safe, statusBar: !opt['no-status-bar'] }));

let browser, ctx, page;
if (x11) {
  // A stale lock from a killed Xvfb blocks the display number: remove it only when its owner is dead.
  const lock = `/tmp/.X${display}-lock`;
  if (existsSync(lock)) {
    const pid = parseInt(readFileSync(lock, 'utf8'), 10);
    let alive = false;
    try { process.kill(pid, 0); alive = true; } catch { /* dead */ }
    if (alive) fail(`display :${display} is in use by pid ${pid}. Pick another with --display.`);
    rmSync(lock, { force: true }); rmSync(`/tmp/.X11-unix/X${display}`, { force: true });
  }

  const xvfb = spawn('Xvfb', [`:${display}`, '-screen', '0', `${W}x${H}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' });
  procs.push(xvfb);
  let xvfbExited = false; xvfb.on('exit', () => { xvfbExited = true; });
  await sleep(1200);
  if (xvfbExited) { await cleanup(); fail(`Xvfb :${display} exited at start (display busy or no permission). Try another --display.`, 3); }

  profile = mkdtempSync(join(tmpdir(), 'rec-profile-'));
  writeFileSync(join(profile, 'Local State'), '{}');
  const chrome = spawn(chromePath || playwright.chromium.executablePath(), [
    '--no-sandbox', '--no-first-run', '--no-default-browser-check', '--password-store=basic',
    '--kiosk', '--test-type', '--disable-infobars', '--hide-scrollbars',
    '--disable-features=Translate,TranslateUI,InfiniteSessionRestore', '--disable-translate',
    '--disable-component-update', '--lang=en-US',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--autoplay-policy=no-user-gesture-required',
    `--window-position=0,0`, `--window-size=${vw},${vh}`, `--force-device-scale-factor=${dsf}`,
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { env: { ...process.env, DISPLAY: ':' + display }, stdio: 'ignore' });
  procs.push(chrome);

  for (let i = 0; i < 60 && !browser; i++) {
    try { browser = await playwright.chromium.connectOverCDP('http://127.0.0.1:' + port); } catch { await sleep(250); }
  }
  if (!browser) { await cleanup(); fail(`could not connect to Chromium on port ${port}. Is the port in use? Try another --port.`, 3); }
  ctx = browser.contexts()[0];
  page = ctx.pages()[0] || await ctx.newPage();
} else {
  // Headless Chromium (Playwright's own, or CHROME_PATH). No display, no window.
  try {
    browser = await playwright.chromium.launch({
      headless: true, executablePath: chromePath || undefined,
      // --force-device-scale-factor makes the screencast deliver DEVICE pixels; with the context option alone
      // the frames come out at CSS size and would be upscaled (soft text).
      args: ['--no-sandbox', '--hide-scrollbars', `--force-device-scale-factor=${dsf}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required', '--lang=en-US'],
    });
  } catch (e) { await cleanup(); fail(`could not start headless Chromium: ${e.message.split('\n')[0]}. Run: npx playwright install chromium (or set CHROME_PATH).`, 3); }
  ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dsf });
  page = await ctx.newPage();
}

let ff = null;
let shots = null;           // screencast session
const events = [];
const errors = [];
let exitCode = 0;
try {
  page.on('pageerror', (e) => errors.push('PAGEERR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // Phones get a mobile user agent and safe areas; layout still follows the viewport width.
  if (phone) await installPhone(ctx, page, safe, (m) => console.warn('record.mjs: ' + m));
  // The prototype's own tools (a state panel, a debug button) are not part of what is presented.
  if (opt.hide) await installHide(ctx, opt.hide);
  // Phone: a touch screen has no hover. Drop every :hover rule from the prototype's stylesheets.
  if (phone) await installHoverStrip(ctx);

  const useCursor = !opt['no-cursor'];
  // Phone: the host page has no pointer of its own; the dot is drawn inside the prototype's iframe.
  if (useCursor) await cursor.install(ctx, { mode: phone ? 'phone' : 'desktop', clean: !opt['keep-ui'], where: phone ? 'frames' : 'top' });
  if (phone) await page.goto(pathToFileURL(hostFile).href);
  // Resting area of the pointer: on the phone, inside the screen with dot radius (18) + 8 px of margin
  // from every edge, the rounded corners (radius + margin) and the top/bottom safe-area bands.
  const pm = 26;
  const bounds = phone ? {
    left: dev.x + pm, right: dev.x + dev.w - pm,
    top: dev.y + Math.max(safe.top, safe.radius) + pm, bottom: dev.y + dev.h - Math.max(safe.bottom, 0) - pm,
  } : null;
  const pointer = await cursor.attach(page, { mode: phone ? 'phone' : 'desktop', bounds });
  const appFrame = () => (phone ? page.frame({ name: 'device' }) : page.mainFrame());
  if (phone) {
    // A navigation inside the iframe creates a fresh overlay off-screen: re-emit the pointer position.
    page.on('framenavigated', (f) => { if (f !== page.mainFrame()) setTimeout(() => pointer.reveal().catch(() => {}), 250); });
  }

  const cues = opt.cues ? JSON.parse(readFileSync(opt.cues, 'utf8')) : {};
  const sc = await import(pathToFileURL(resolve(opt.scenario)).href);
  if (typeof sc.run !== 'function') throw new Error('scenario must export an async run(ctx)');

  // ---- safe-area check (phone) ----
  const seen = new Set();
  const checkSafeArea = async (label = '') => {
    if (!phone || opt['no-safe-check']) return [];
    const frame = appFrame();
    if (!frame) return [];
    const found = await frame.evaluate((sa) => {
      const W = innerWidth, H = innerHeight, R = sa.radius;
      const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],' +
        '[role=checkbox],[role=radio],[role=switch],[role=menuitem],[role=option],[role=textbox],[role=searchbox],' +
        '[role=combobox],[role=slider],[onclick],[tabindex]:not([tabindex="-1"])';
      const name = (e) => {
        const t = (e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 30);
        return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.getAttribute('role') ? '[role=' + e.getAttribute('role') + ']' : '') + (t ? ' "' + t + '"' : '');
      };
      const persistent = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
      // A box is cut by a rounded corner when its point nearest to the corner lies outside the arc.
      const cut = (r, cx, cy, sx, sy) => {   // corner (cx, cy); sx, sy = direction into the screen
        const x0 = Math.max(r.left, sx > 0 ? 0 : W - R), x1 = Math.min(r.right, sx > 0 ? R : W);
        const y0 = Math.max(r.top, sy > 0 ? 0 : H - R), y1 = Math.min(r.bottom, sy > 0 ? R : H);
        if (x0 >= x1 || y0 >= y1) return false;               // box does not reach the corner square
        const px = sx > 0 ? x0 : x1, py = sy > 0 ? y0 : y1;   // its point nearest to the corner
        return Math.hypot(px - (cx + sx * R), py - (cy + sy * R)) > R;
      };
      const out = [];
      for (const e of document.querySelectorAll(sel)) {
        const cs = getComputedStyle(e);
        if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
        const r = e.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= H || r.left >= W) continue;
        const zones = [];
        if (cut(r, 0, 0, 1, 1)) zones.push('corner-top-left');
        if (cut(r, W, 0, -1, 1)) zones.push('corner-top-right');
        if (cut(r, 0, H, 1, -1)) zones.push('corner-bottom-left');
        if (cut(r, W, H, -1, -1)) zones.push('corner-bottom-right');
        if (r.top < sa.top) zones.push('top-inset');
        if (r.bottom > H - sa.bottom) zones.push('bottom-inset');
        if (zones.length) out.push({ el: name(e), zones, rect: [r.left, r.top, r.width, r.height].map((v) => Math.round(v)), fixed: persistent(e) });
      }
      return out;
    }, { top: safe.top, bottom: safe.bottom, radius: safe.radius }).catch(() => []);
    const fresh = [];
    for (const f of found) {
      const key = f.el + '|' + f.zones.join(',') + '|' + (f.fixed ? 'fixed' : 'scroll') + (f.fixed ? '' : '|' + f.rect.join(','));
      if (seen.has(key)) continue;
      seen.add(key);
      const ev2 = { name: 'SAFE-AREA', t: base ? +now().toFixed(3) : null, at: label, ...f };
      events.push(ev2); fresh.push(ev2);
      console.warn(`[phone] WARN safe-area: ${f.el} touches ${f.zones.join(' + ')} rect=${f.rect.join(',')}${f.fixed ? ' (fixed/sticky)' : ''}${label ? ' at ' + label : ''}`);
    }
    return fresh;
  };

  let base = 0;
  const now = () => (Date.now() - base) / 1000;
  const ctxObj = {
    page, pointer, cues, mode, url: opt.url, vw, vh, sleep, now, log: console.log, checkSafeArea,
    app: phone ? page.frameLocator('iframe[name=device]') : page,
    get frame() { return appFrame(); },
    device: phone ? dev : null,
    open: async (u, o = {}) => { await appFrame().goto(u || opt.url, { waitUntil: 'load', ...o }); },
    at: async (t) => {
      const w = base + t * 1000 - Date.now();
      if (w > 0) await sleep(w);
      else if (w < -80) events.push({ name: 'LATE', by: +(-w / 1000).toFixed(2), for: t });
    },
    mark: (name) => { const t = +now().toFixed(3); events.push({ name, t }); console.log(`[${mode}] ${name} @ ${t}s`); checkSafeArea(name); },
  };

  if (sc.setup) await sc.setup(ctxObj);          // open the page, wait for it: NOT recorded
  else if (opt.url) await ctxObj.open(opt.url);
  await pointer.reveal().catch(() => {});
  await checkSafeArea('setup');                  // the page at rest, before recording

  // Red marker so the start of the scenario can be found exactly in the video.
  await page.evaluate(() => {
    const m = document.createElement('div');
    m.id = '__marker';
    m.style.cssText = 'position:fixed;inset:0;background:#f00;z-index:2147483647';
    document.documentElement.appendChild(m);
  });

  let markerEnd = null;   // screencast: where the marker ends in the video (s), expected from the clocks
  if (x11) {
    ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', String(fps),
      '-video_size', `${cap.w}x${cap.h}`, '-i', `:${display}+${cap.x},${cap.y}`,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', crf, '-pix_fmt', 'yuv420p', out],
    { stdio: ['pipe', 'inherit', 'inherit'] });
    let ffDied = false; ff.on('exit', (c) => { if (c) ffDied = true; });
    await sleep(lead * 1000);
    if (ffDied) throw new Error('ffmpeg exited while starting; check that x11grab is available and the output path is writable');
  } else {
    shots = await startScreencast();
    await sleep(lead * 1000);
  }
  await page.evaluate(() => document.getElementById('__marker')?.remove());
  base = Date.now();
  if (shots) markerEnd = +(base / 1000 - shots.first()).toFixed(3);

  await sc.run(ctxObj);
  await sleep(hold * 1000);

  if (x11) {
    ff.stdin.write('q');
    await new Promise((res) => ff.on('exit', res));
    ff = null;
  } else {
    await finishScreencast(shots);
    shots = null;
  }
  const size = probeSize(out);
  if (size.w !== outW || size.h !== outH) throw new Error(`output is ${size.w}x${size.h}, expected ${outW}x${outH}`);
  writeFileSync(out.replace(/\.[^.]+$/, '') + '.json', JSON.stringify({ mode, capture, vw, vh, dsf, width: outW, height: outH, device: phone ? dev : undefined, fps, lead, markerEnd, events, errors }, null, 1));
  const warns = events.filter((e) => e.name === 'SAFE-AREA').length;
  console.log(`recorded ${out} (${outW}x${outH} verified with ffprobe, ${mode}, ${capture}${markerEnd !== null ? ', marker ends at ' + markerEnd + ' s' : ''}); page errors: ${errors.length}` + (phone ? `; safe-area warnings: ${warns}` : ''));
} catch (e) {
  console.error('record.mjs: ' + (e && e.stack || e));
  exitCode = 1;
} finally {
  if (ff) { try { ff.stdin.write('q'); await new Promise((r) => { ff.on('exit', r); setTimeout(r, 3000); }); } catch { /* ignore */ } }
  try { await browser.close(); } catch { /* ignore */ }
  await cleanup();
}
process.exit(exitCode);

// ---- screencast capture ----------------------------------------------------
// Frames arrive only when the page changes; each one is written to disk with its timestamp (seconds, wall
// clock = the clock of the scenario's at(t)). finishScreencast() turns them into a constant-rate video.
async function startScreencast() {
  shotDir = mkdtempSync(join(tmpdir(), 'rec-shots-'));
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let firstSeen;
  const firstFrame = new Promise((r) => { firstSeen = r; });
  const ext = shotFormat === 'png' ? 'png' : 'jpg';
  cdp.on('Page.screencastFrame', (f) => {
    const file = join(shotDir, String(frames.length).padStart(6, '0') + '.' + ext);
    writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ file, t: f.metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    if (frames.length === 1) firstSeen();
  });
  await cdp.send('Page.startScreencast', { format: shotFormat, quality: 95, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  await Promise.race([firstFrame, sleep(8000)]);
  if (!frames.length) throw new Error('the screencast produced no frame in 8 s');
  return { cdp, frames, first: () => frames[0].t };
}

async function finishScreencast(s) {
  const stopAt = Date.now() / 1000;
  await s.cdp.send('Page.stopScreencast').catch(() => {});
  await sleep(150);
  const frames = s.frames.filter((f) => f.t <= stopAt);
  if (!frames.length) throw new Error('no screencast frames');
  // ffconcat with the real duration of every frame; the last one is held until the stop time.
  const list = ['ffconcat version 1.0'];
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].t : stopAt;
    list.push(`file '${f.file}'`, `duration ${Math.max(0.001, next - f.t).toFixed(6)}`);
  });
  list.push(`file '${frames[frames.length - 1].file}'`);     // ffconcat ignores the last duration without it
  const listFile = join(shotDir, 'list.ffconcat');
  writeFileSync(listFile, list.join('\n'));
  // Frame size in device px; the screencast may differ by a pixel from the window size.
  const got = probeSize(frames[0].file), gotLast = probeSize(frames[frames.length - 1].file);
  // A scale first in the chain also makes the video robust to a frame of another size (e.g. while the window settles).
  const vf = [`scale=${W}:${H}:flags=lanczos`];
  if (got.w !== W || got.h !== H || gotLast.w !== W || gotLast.h !== H) {
    console.warn(`record.mjs: warning: screencast frames are ${got.w}x${got.h} (first) and ${gotLast.w}x${gotLast.h} (last), expected ${W}x${H}; scaled, so the take may be soft`);
  }
  if (phone) vf.push(`crop=${cap.w}:${cap.h}:${cap.x}:${cap.y}:exact=1`);
  else if (outW !== W || outH !== H) vf.push(`pad=${outW}:${outH}:0:0`);
  vf.push(`fps=${fps}`);
  const secs = stopAt - frames[0].t;
  // -t cuts at the stop time: ffconcat gives the repeated last file the duration of the previous one.
  const args = ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-vf', vf.join(','), '-t', secs.toFixed(3),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', crf, '-pix_fmt', 'yuv420p', out];
  const r = spawnSync('ffmpeg', args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error('ffmpeg failed encoding the screencast:\n' + (r.stderr || '').slice(-1200));
  console.log(`screencast: ${frames.length} frames over ${secs.toFixed(2)} s (frames ${got.w}x${got.h}) -> ${fps} fps constant rate`);
}

function probeSize(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file], { encoding: 'utf8' });
  const m = /^(\d+)x(\d+)/.exec((r.stdout || '').trim());
  if (!m) throw new Error('ffprobe could not read ' + file + ': ' + (r.stderr || '').slice(-200));
  return { w: +m[1], h: +m[2] };
}
