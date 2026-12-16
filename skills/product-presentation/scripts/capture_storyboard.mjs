#!/usr/bin/env node
// capture_storyboard.mjs - one still frame per spoken line, from the LIVE prototype, in one offline HTML file.
//
// The storyboard is for review: the presenter and the team read the script line by line with the screen that goes
// with it, and approve or change the screens and the words before anything is recorded. Each frame is a real
// screenshot of the running prototype in headless Chromium (Playwright's test Chromium; never a drawn mock-up),
// with the exact text of the line under it. The page is ONE file: images embedded as data URIs, no external
// requests, so it opens offline and can be sent as is. After writing it the script reads the file back, takes the
// captions out of it and checks that the concatenated text of all frames equals the script, word for word
// (whitespace-normalised). A mismatch prints the first difference with context and exits 1.
//
// Dependencies: Node 18+, `playwright` (npm; found with require, then `npm root -g`; NODE_PATH is honoured) with
// its Chromium (npx playwright install chromium) or CHROME_PATH. No ffmpeg, no display. Run check_env.sh first.
//
// Usage:
//   node capture_storyboard.mjs --script script.json --scenario storyboard-scenario.mjs --url URL --out storyboard.html
//        [--layout desktop|phone|pair] [--frame 1080|1440 | --width W --height H --scale N]
//        [--hide SELECTORS] [--css FILE_OR_STRING] [--clock] [--title T]
//   node capture_storyboard.mjs --self-test            # the text check on synthetic inputs, no browser
//   node capture_storyboard.mjs --check-html storyboard.html --script script.json   # the text check alone, on a written file
//   Worked example: storyboard-example.mjs and ../assets/example-script.json (see the header of the example).
//
// Options:
//   --script FILE      the script, same shape teleprompter.py reads: {"title", "sections": [{"id", "title"|"head"|"cover",
//                      "lines": [{"text", "screen", "slide", "parts"}]}]} or a list [{"head", "lines": [...]}] (a line
//                      may be a plain string). "screen" says what is on screen (shown as a label; it carries over to the
//                      next lines of the section until it changes). "slide": a URL or local path of a slide page,
//                      optionally "#state" (see Slides). "parts": ["...", "..."] splits ONE line over several frames:
//                      the parts must join (whitespace-normalised) to the line's text, and each part is one frame
//   --scenario FILE    module exporting frame(ctx, info) and optionally setup(ctx) (required, see Scenario contract)
//   --url URL          the prototype; passed to the scenario as ctx.url (setup() opens it)
//   --out FILE         the HTML to write (default storyboard.html)
//   --layout L         desktop (default) | phone | pair (desktop and phone side by side in every frame)
//   --frame 1080|1440  desktop viewport 1920x1080 at scale 1 or 4/3 (1440p: 2560x1440 px); explicit
//                      --width/--height/--scale override it
//   --width/--height   desktop viewport in CSS px (default 1440x900)
//   --scale N          device scale factor (default 1 desktop, 2 phone: 780x1688 px)
//   --device WxH       phone: the prototype's screen in CSS px (default 390x844)
//   --safe-top N / --safe-bottom N / --safe-radius N / --no-status-bar   phone host, as in record.mjs (47, 34, 44)
//   --hide SELECTORS   CSS selectors hidden in every shot: the prototype's own tools (a state panel, a debug button)
//   --css FILE|STRING  a stylesheet (a path, or CSS text) injected into every page and frame. Use it to pin a header that
//                      collapses on scroll, stop a carousel, hide a cookie bar...
//   --clock            install Playwright's clock (page.clock) before the page loads, to hold transient states (see below)
//   --format F         png (default) | jpeg (quality 90, lighter file)
//   --settle MS        wait after the scenario's frame() and before the shot (default 250)
//   --title T          page title and heading (default: the script's title, else "Storyboard")
//   --lang CODE        the page's lang attribute (default en)
//   --check-html FILE  with --script: only check that the captions of an existing storyboard equal the script (exit 1 if not)
//   --self-test        run the text check on synthetic inputs (match, part mismatch, missing line) and exit
//
// Scenario contract (see storyboard-example.mjs):
//   export async function setup(ctx) { await ctx.open(ctx.url); ... }          // optional; default: ctx.open(ctx.url)
//   export async function frame(ctx, info) { ... }                              // called BEFORE each shot, in order
// frame() brings the prototype to the state that this frame shows (type, click, scroll, wait for the results...); the
// state carries over from one frame to the next, so a scenario is the journey, just like a recording. The script takes
// the shot after frame() returns. In a pair, the whole scenario runs twice, once per pass (ctx.mode 'desktop' then
// 'phone'), so branch on ctx.mode where the two UIs differ.
// info = { section, sectionTitle, line, part, index, total, text, lineText, screen, slide }
//   section the section id (its title if it has none); line the line's index in the section; part the index of the
//   part in the line (0 without parts); index the frame's number in the whole storyboard (0-based); text the words
//   under this frame (the part, or the whole line); screen and slide as in the script.
// ctx = { page, app, open, mode, clock, hold, release, scrollTo, sleep, url, vw, vh, device, slidePage, log }
//   page    desktop: the prototype page. Phone: the HOST page (the prototype is an iframe in it)
//   app     what you drive: the Page on desktop, the iframe's FrameLocator on the phone (as in record.mjs); always
//           use app.locator(...), app.getByRole(...)
//   open(u) opens the prototype (page.goto, or the phone iframe)
//   hold(ms) / release()   with --clock: freeze the page's time ms of FAKE time from now, so a timer-driven state
//           (a "Searching..." skeleton, a typing indicator, a toast) stays on screen for the shot; release() lets time
//           flow again. Call hold() right after the action that starts the transient state. Timers up to that point
//           have fired, the later ones wait. Pure CSS animations are not stopped (a shimmer is a still anyway).
//           ctx.clock is page.clock for finer control (pauseAt, runFor, fastForward, resume). See the example
//   scrollTo(locator, { offset = 16, header, scroller })   scroll so the element's top rests offset px below the
//           sticky/fixed header, with scrollTo({behavior:'instant'}) (no smooth scroll, nothing still moving in the
//           shot). header: the header's selector (default: the first `header, [role=banner]` that is fixed or sticky);
//           scroller: a selector for the scrolling container when it is not the page. If the header collapses on
//           scroll, pin it with --css
//   slidePage  the page of the slide when this frame's line has a slide (see Slides), else null
//
// Slides: a frame whose line has "slide" is shot from that slide page, opened in a separate page of the desktop size
// (1920x1080 in the phone layout), not from the prototype. The page is open when frame() runs (ctx.slidePage), so the
// scenario may start an animation state; info.slide is the reference. In a pair the slide takes the whole frame.
//
// The size of every shot is checked against what it must be: viewport x scale on desktop, the phone iframe rect x scale
// on the phone, slide: its own viewport x scale. A shot of another size fails the frame, the storyboard still gets
// written (the frame shows the error) and the exit code is 1. The same for a scenario that throws.
// Exit codes: 0 all frames shot and the text matches the script; 1 a frame failed or the text differs; 2 bad usage.
//
// Notes: the text under a frame is the script's text as written, inline marks included ("/" breath, _word_ stress).

import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const fail = (msg, code = 2) => { console.error('capture_storyboard.mjs: ' + msg); process.exit(code); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the text check (pure, no browser) -------------------------------------
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0*39;/g, "'").replace(/&amp;/g, '&');

/** A line's parts must join to its text (with a space, or with none when the split is inside a word). */
export function checkParts(text, parts) {
  const t = norm(text);
  const sp = norm(parts.map(norm).join(' '));
  const nosp = parts.map(norm).join('');
  if (sp === t || nosp === t.replace(/ /g, '') || norm(parts.join('')) === t) return null;
  return `the parts do not join to the line's text.\n    line : ${t}\n    parts: ${sp}`;
}

/** The captions in the HTML: the text of every <p class="say"> in order. */
export function extractCaptions(html) {
  const out = [];
  const re = /<p class="say"[^>]*>([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(html))) out.push(unesc(m[1]));
  return out;
}

/** expected: the script's frame texts; got: the captions read back from the HTML. Returns null when they match. */
export function compareText(expected, got) {
  const a = norm(expected.map(norm).join(' ')), b = norm(got.map(norm).join(' '));
  if (a === b) return null;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const ctx = (s) => JSON.stringify(s.slice(Math.max(0, i - 40), i + 40));
  // which frame holds the first difference
  let pos = 0, frame = expected.length;
  for (let k = 0; k < expected.length; k++) { pos += norm(expected[k]).length + 1; if (i < pos) { frame = k; break; } }
  return `the captions differ from the script at character ${i} (frame ${frame + 1} of ${expected.length} in the script; ` +
    `${got.length} captions found)\n    script : ${ctx(a)}\n    storyboard: ${ctx(b)}`;
}

function selfTest() {
  let bad = 0;
  const expect = (name, cond) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) bad++; };
  const lines = ['Hello there, this is a "test" & more <b>.', 'Second line   with  spaces.', 'Third.'];
  const html = (caps) => caps.map((c) => `<figure><p class="say">${esc(c)}</p></figure>`).join('\n');
  expect('captions equal the script', compareText(lines, extractCaptions(html(lines))) === null);
  expect('whitespace differences are ignored', compareText(lines, extractCaptions(html(lines.map((l) => l.replace(/ /g, '  '))))) === null);
  expect('special characters round-trip', extractCaptions(html(lines))[0] === lines[0]);
  const missing = compareText(lines, extractCaptions(html([lines[0], lines[2]])));
  expect('a missing line is reported', missing !== null && /frame 2/.test(missing));
  const changed = compareText(lines, extractCaptions(html([lines[0], 'Second line with spice.', lines[2]])));
  expect('a changed word is reported', changed !== null && /frame 2/.test(changed));
  expect('parts that join to the line pass', checkParts('One two three four.', ['One two', 'three four.']) === null);
  expect('parts split inside a word pass', checkParts('Overview', ['Over', 'view']) === null);
  expect('parts with different text fail', checkParts('One two three four.', ['One two', 'three five.']) !== null);
  expect('parts missing a word fail', checkParts('One two three four.', ['One two', 'four.']) !== null);
  console.log(bad ? `${bad} self-test(s) FAILED` : 'self-test OK');
  return bad;
}

// ---- image size (PNG IHDR, JPEG SOF) ---------------------------------------
function imageSize(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) { i++; continue; }
    const mk = buf[i + 1];
    if (mk >= 0xc0 && mk <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('not a PNG or JPEG image');
}

// ---- the script ------------------------------------------------------------
/** Normalise both accepted shapes to { title, sections: [{ id, title, lines: [{ text, screen, slide, parts }] }] }. */
export function normaliseScript(data) {
  let secs, title = null;
  if (Array.isArray(data)) secs = data;
  else if (data && Array.isArray(data.sections)) { secs = data.sections; title = data.title || null; }
  else throw new Error('the script must be {"sections": [...]} or a list of sections');
  const sections = secs.map((s, i) => ({
    id: s.id || s.head || s.title || s.cover || `section-${i + 1}`,
    title: s.head || s.title || s.cover || s.id || `Section ${i + 1}`,
    cue: s.cue || '',
    lines: (s.lines || []).map((l) => (typeof l === 'string' ? { text: l } : l)).filter((l) => norm(l.text || '')),
  })).filter((s) => s.lines.length);
  if (!sections.length) throw new Error('the script has no lines');
  return { title, sections };
}

/** The flat list of frames, with every line's parts checked. Throws with all problems at once. */
export function frameList(script) {
  const frames = [], problems = [];
  script.sections.forEach((s, si) => {
    let screen = s.cue || '';
    s.lines.forEach((l, li) => {
      screen = l.screen || l.cue || screen;
      const text = norm(l.text);
      const parts = Array.isArray(l.parts) && l.parts.length ? l.parts.map((p) => norm(p)) : null;
      if (parts) {
        const p = checkParts(text, parts);
        if (p) problems.push(`section "${s.title}", line ${li + 1}: ${p}`);
      }
      (parts || [text]).forEach((t, pi) => frames.push({
        section: s.id, sectionTitle: s.title, sectionIndex: si, line: li, part: pi, parts: parts ? parts.length : 1,
        text: t, lineText: text, screen, slide: l.slide || '', firstInSection: li === 0 && pi === 0,
      }));
    });
  });
  if (problems.length) throw new Error(problems.join('\n'));
  frames.forEach((f, i) => { f.index = i; f.total = frames.length; });
  return frames;
}

// ---- main ------------------------------------------------------------------
async function main() {
  const argv = process.argv.slice(2);
  const flags = new Set(['--clock', '--self-test', '--no-status-bar', '--help']);
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) fail('unexpected argument ' + a);
    if (flags.has(a)) opt[a.slice(2)] = true;
    else { opt[a.slice(2)] = argv[++i]; if (opt[a.slice(2)] === undefined) fail('missing value for ' + a); }
  }
  if (opt['self-test']) process.exit(selfTest() ? 1 : 0);
  if (opt['check-html']) {            // the text check alone, on a storyboard written earlier
    if (!opt.script) fail('--check-html needs --script');
    let fr; try { fr = frameList(normaliseScript(JSON.parse(readFileSync(opt.script, 'utf8')))); } catch (e) { fail('script: ' + e.message); }
    const caps = extractCaptions(readFileSync(opt['check-html'], 'utf8'));
    const d = compareText(fr.map((f) => f.text), caps);
    if (d) { console.error('capture_storyboard.mjs: TEXT CHECK FAILED: ' + d); process.exit(1); }
    console.log(`TEXT CHECK OK: ${caps.length} captions identical to the script`); process.exit(0);
  }
  if (opt.help || !opt.script || !opt.scenario) {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).slice(0, 100).map((l) => l.slice(3)).join('\n'));
    process.exit(opt.help ? 0 : 2);
  }

  const layout = opt.layout || 'desktop';
  if (!['desktop', 'phone', 'pair'].includes(layout)) fail('--layout must be desktop, phone or pair');
  if (opt.frame !== undefined && !['1080', '1440'].includes(opt.frame)) fail('--frame must be 1080 or 1440');
  const format = opt.format || 'png';
  if (!['png', 'jpeg'].includes(format)) fail('--format must be png or jpeg');
  const settle = +(opt.settle ?? 250);

  // script and frames
  let script, frames;
  try { script = normaliseScript(JSON.parse(readFileSync(opt.script, 'utf8'))); frames = frameList(script); }
  catch (e) { fail('script: ' + e.message); }
  const expectedTexts = frames.map((f) => f.text);

  // geometry
  const { loadPlaywright, phoneGeometry, hostPage, installPhone, installHide, installStyle, installHoverStrip } = await import('./phone_host.mjs');
  const [fw, fh] = (opt.device || '390x844').split('x').map(Number);
  if (!(fw > 0 && fh > 0)) fail('--device must look like 390x844');
  const safe = { top: +(opt['safe-top'] ?? 47), bottom: +(opt['safe-bottom'] ?? 34), radius: +(opt['safe-radius'] ?? 44) * fw / 390 };
  const deskDsf = +(opt.scale || (opt.frame === '1440' ? 4 / 3 : 1));
  const phoneDsf = +(opt.scale || 2);
  const desk = { vw: +(opt.width || (opt.frame ? 1920 : 1440)), vh: +(opt.height || (opt.frame ? 1080 : 900)), dsf: deskDsf };
  let ph;
  try { ph = phoneGeometry({ fw, fh, width: undefined, height: undefined, safe }); } catch (e) { fail(e.message); }
  const slideSize = layout === 'phone' ? { vw: 1920, vh: 1080, dsf: opt.frame === '1440' ? 4 / 3 : 1 } : desk;

  let css = null;
  if (opt.css) css = existsSync(opt.css) ? readFileSync(opt.css, 'utf8') : opt.css;

  const playwright = loadPlaywright((m) => fail(m, 3));
  const chromePath = process.env.CHROME_PATH || '';
  if (chromePath && !existsSync(chromePath)) fail(`CHROME_PATH points to a missing file: ${chromePath}`, 3);
  const sc = await import(pathToFileURL(resolve(opt.scenario)).href);
  if (typeof sc.frame !== 'function') fail('the scenario must export an async frame(ctx, info)');

  const tmp = mkdtempSync(join(tmpdir(), 'storyboard-'));
  const hostFile = join(tmp, 'host.html');
  writeFileSync(hostFile, hostPage({ dev: ph.dev, fw, fh, safe, statusBar: !opt['no-status-bar'] }));

  let browser;
  try {
    browser = await playwright.chromium.launch({
      headless: true, executablePath: chromePath || undefined,
      args: ['--no-sandbox', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--lang=en-US'],
    });
  } catch (e) { fail(`could not start headless Chromium: ${e.message.split('\n')[0]}. Run: npx playwright install chromium (or set CHROME_PATH).`, 3); }

  const shotOpts = format === 'jpeg' ? { type: 'jpeg', quality: 90 } : { type: 'png' };
  const results = frames.map(() => ({}));   // per frame: { desktop, phone, slide: {buf,w,h}, error }
  const failures = [];

  async function newContext(size) {
    const ctx = await browser.newContext({ viewport: { width: size.vw, height: size.vh }, deviceScaleFactor: size.dsf });
    ctx.setDefaultTimeout(15000);
    return ctx;
  }
  async function commonInit(ctx, isPhone) {
    if (opt.hide) await installHide(ctx, opt.hide);
    if (css) await installStyle(ctx, '__storyboard_css', css);
    if (isPhone) await installHoverStrip(ctx);
    if (opt.clock) await ctx.clock.install();
  }
  async function shootSlide(frame, size, ctxObj, run) {
    // a separate page of the slide's size
    const sctx = await newContext(size);
    try {
      await commonInit(sctx, false);
      const p = await sctx.newPage();
      const ref = frame.slide;
      const [file, frag] = ref.split('#');
      let url;
      if (/^(https?|file):/.test(ref)) url = ref;
      else {
        const cand = [resolve(file), resolve(dirname(resolve(opt.script)), file), resolve(dirname(resolve(opt.scenario)), file)].find(existsSync);
        if (!cand) throw new Error(`slide not found: ${file}`);
        url = pathToFileURL(cand).href + (frag !== undefined ? '#' + frag : '');
      }
      await p.goto(url, { waitUntil: 'load' });
      await p.evaluate(() => document.fonts && document.fonts.ready);
      ctxObj.slidePage = p;
      await run();                       // the scenario's frame() runs with the slide page open
      await sleep(settle);
      const buf = await p.screenshot(shotOpts);
      const want = { w: Math.round(size.vw * size.dsf), h: Math.round(size.vh * size.dsf) };
      const got = imageSize(buf);
      if (got.w !== want.w || got.h !== want.h) throw new Error(`slide shot is ${got.w}x${got.h}, expected ${want.w}x${want.h}`);
      return { buf, ...got };
    } finally { ctxObj.slidePage = null; await sctx.close().catch(() => {}); }
  }

  async function pass(mode) {
    const isPhone = mode === 'phone';
    const size = isPhone ? { vw: ph.vw, vh: ph.vh, dsf: phoneDsf } : desk;
    const ctx = await newContext(size);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      if (isPhone) await installPhone(ctx, page, safe, (m) => console.warn('capture_storyboard.mjs: ' + m));
      await commonInit(ctx, isPhone);
      if (isPhone) await page.goto(pathToFileURL(hostFile).href);
      const appFrame = () => (isPhone ? page.frame({ name: 'device' }) : page.mainFrame());
      const ctxObj = {
        page, mode, url: opt.url, vw: size.vw, vh: size.vh, sleep, log: console.log, slidePage: null,
        app: isPhone ? page.frameLocator('iframe[name=device]') : page,
        device: isPhone ? ph.dev : null,
        clock: opt.clock ? page.clock : null,
        open: async (u, o = {}) => { await appFrame().goto(u || opt.url, { waitUntil: 'load', ...o }); },
        hold: async (ms = 500) => {
          if (!opt.clock) throw new Error('ctx.hold() needs --clock');
          const now = await page.evaluate(() => Date.now());
          await page.clock.pauseAt(now + Math.max(1, ms));
        },
        release: async () => { if (!opt.clock) throw new Error('ctx.release() needs --clock'); await page.clock.resume(); },
        scrollTo: async (locator, { offset = 16, header, scroller } = {}) => {
          await locator.evaluate((el, o) => {
            const doc = el.ownerDocument;
            let h = null;
            if (o.header) h = doc.querySelector(o.header);
            else for (const c of doc.querySelectorAll('header, [role=banner]')) { const p = getComputedStyle(c).position; if (p === 'fixed' || p === 'sticky') { h = c; break; } }
            const hh = h ? Math.max(0, h.getBoundingClientRect().bottom) : 0;
            if (o.scroller) {
              const sc2 = doc.querySelector(o.scroller);
              const top = el.getBoundingClientRect().top - sc2.getBoundingClientRect().top + sc2.scrollTop - hh - o.offset;
              sc2.scrollTo({ top, behavior: 'instant' });
            } else {
              const top = el.getBoundingClientRect().top + (doc.defaultView.scrollY || 0) - hh - o.offset;
              doc.defaultView.scrollTo({ top, behavior: 'instant' });
            }
          }, { offset, header, scroller });
          await sleep(60);
        },
      };
      if (sc.setup) await sc.setup(ctxObj); else await ctxObj.open(opt.url);
      await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});

      for (const f of frames) {
        const r = results[f.index];
        const info = { ...f };
        try {
          if (f.slide) {
            if (layout === 'pair' && isPhone) { await sc.frame(ctxObj, info); continue; }   // the desktop pass took the slide
            r.slide = await shootSlide(f, slideSize, ctxObj, () => sc.frame(ctxObj, info));
            console.log(`[${mode}] frame ${f.index + 1}/${f.total} slide ${r.slide.w}x${r.slide.h}`);
            continue;
          }
          await sc.frame(ctxObj, info);
          await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
          await sleep(settle);
          const clip = isPhone ? { x: ph.dev.x, y: ph.dev.y, width: fw, height: fh } : undefined;
          const buf = await page.screenshot({ ...shotOpts, clip });
          const want = isPhone ? { w: Math.round(fw * phoneDsf), h: Math.round(fh * phoneDsf) } : { w: Math.round(size.vw * size.dsf), h: Math.round(size.vh * size.dsf) };
          const got = imageSize(buf);
          if (got.w !== want.w || got.h !== want.h) throw new Error(`${mode} shot is ${got.w}x${got.h}, expected ${want.w}x${want.h}`);
          r[mode] = { buf, ...got };
          console.log(`[${mode}] frame ${f.index + 1}/${f.total} ${got.w}x${got.h}  ${f.text.slice(0, 60)}`);
        } catch (e) {
          const msg = `frame ${f.index + 1} (${f.sectionTitle}, line ${f.line + 1}${f.parts > 1 ? ', part ' + (f.part + 1) : ''}) ${mode}: ${String(e.message || e).split('\n')[0]}`;
          console.error('capture_storyboard.mjs: FAILED ' + msg);
          failures.push(msg); r.error = (r.error ? r.error + '; ' : '') + msg;
        }
      }
      if (errors.length) console.warn(`capture_storyboard.mjs: ${errors.length} page error(s) in the ${mode} pass, first: ${errors[0]}`);
    } finally { await ctx.close().catch(() => {}); }
  }

  const passes = layout === 'pair' ? ['desktop', 'phone'] : [layout];
  try { for (const m of passes) await pass(m); }
  catch (e) { console.error('capture_storyboard.mjs: ' + (e && e.stack || e)); failures.push('pass aborted: ' + e.message); }
  finally { await browser.close().catch(() => {}); rmSync(tmp, { recursive: true, force: true }); }

  // ---- the HTML ----
  const title = opt.title || script.title || 'Storyboard';
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const img = (s, alt, cls = '') => `<img${cls ? ` class="${cls}"` : ''} src="data:${mime};base64,${s.buf.toString('base64')}" width="${s.w}" height="${s.h}" alt="${esc(alt)}">`;
  const body = [];
  let lastSection = -1;
  for (const f of frames) {
    const r = results[f.index];
    if (f.sectionIndex !== lastSection) {
      if (lastSection >= 0) body.push('</section>');
      body.push(`<section><h2>${f.sectionIndex + 1} · ${esc(f.sectionTitle)}</h2>`);
      lastSection = f.sectionIndex;
    }
    let shot;
    const alt = `Frame ${f.index + 1}: ${f.text}`;
    if (r.error) shot = `<div class="failed">Capture failed: ${esc(r.error)}</div>`;
    else if (r.slide) shot = `<div class="shots one slide">${img(r.slide, alt)}</div>`;
    else if (layout === 'pair' && r.desktop && r.phone) {
      shot = `<div class="shots pair"><div style="flex:${(r.desktop.w / r.desktop.h).toFixed(3)} 1 0">${img(r.desktop, alt + ' (desktop)')}</div><div class="ph" style="flex:${(r.phone.w / r.phone.h).toFixed(3)} 1 0">${img(r.phone, alt + ' (phone)')}</div></div>`;
    } else {
      const s = r.desktop || r.phone;
      shot = s ? `<div class="shots one ${layout === 'phone' ? 'phone' : ''}">${img(s, alt)}</div>` : '<div class="failed">No image</div>';
    }
    const kind = f.slide ? '<span class="tag">slide</span>' : '';
    body.push(`<figure class="frame" id="f${f.index + 1}">${shot}<figcaption>` +
      `<div class="meta"><span class="n">${f.index + 1} / ${f.total}</span>${kind}${f.screen ? `<span class="screen">${esc(f.screen)}</span>` : ''}${f.parts > 1 ? `<span class="tag">part ${f.part + 1} of ${f.parts}</span>` : ''}</div>` +
      `<p class="say">${esc(f.text)}</p></figcaption></figure>`);
  }
  if (lastSection >= 0) body.push('</section>');
  const words = frames.reduce((n, f) => n + norm(f.text).split(' ').length, 0);
  const html = `<!doctype html>
<html lang="${esc(opt.lang || 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{--ink:#1f2328;--mute:#6b7280;--line:#e3e6ea;--bg:#f5f6f8;--card:#fff;--accent:#2f5bd8}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header.top{padding:28px 32px 8px;max-width:1280px;margin:0 auto}
h1{margin:0 0 4px;font-size:26px}
.sub{color:var(--mute);margin:0}
main{max-width:1280px;margin:0 auto;padding:8px 32px 64px}
section{margin-top:28px}
h2{font-size:15px;letter-spacing:.04em;text-transform:uppercase;color:var(--mute);margin:0 0 12px;padding-top:12px;border-top:1px solid var(--line)}
.frame{margin:0 0 20px;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.shots{background:#eceef1;padding:16px;display:flex;justify-content:center}
.shots img{display:block;width:100%;height:auto;border:1px solid var(--line);background:#fff;border-radius:6px}
.shots.one{} .shots.phone img{max-width:320px;border-radius:26px}
.shots.pair{gap:18px;align-items:flex-start} .shots.pair .ph img{border-radius:18px}
.shots.one.slide img{border-radius:4px}
figcaption{padding:14px 18px 16px}
.meta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:6px;font-size:13px;color:var(--mute)}
.n{font-variant-numeric:tabular-nums;font-weight:600}
.screen{background:#eef2ff;color:var(--accent);border-radius:999px;padding:1px 10px}
.tag{border:1px solid var(--line);border-radius:999px;padding:0 8px}
.say{margin:0;font-size:19px;line-height:1.45}
.failed{padding:32px;background:#fff1f0;color:#a8071a;font-weight:600}
@media (max-width:700px){header.top,main{padding-left:14px;padding-right:14px}.shots{padding:8px}}
</style></head><body>
<header class="top"><h1>${esc(title)}</h1><p class="sub">${frames.length} frames, ${script.sections.length} sections, ${words} words. One screen per spoken line. Layout: ${layout}${opt.frame ? ', ' + opt.frame + 'p' : ''}. Captured from the live prototype.</p></header>
<main>
${body.join('\n')}
</main>
</body></html>
`;
  const outFile = resolve(opt.out || 'storyboard.html');
  writeFileSync(outFile, html);
  console.log(`wrote ${outFile} (${(Buffer.byteLength(html) / 1048576).toFixed(1)} MB, ${frames.length} frames, ${layout})`);

  // ---- read the file back and check its text against the script ----
  const back = readFileSync(outFile, 'utf8');
  const caps = extractCaptions(back);
  const diff = compareText(expectedTexts, caps);
  let code = 0;
  if (/(src|href)=["']https?:/i.test(back) || /url\(["']?https?:/i.test(back)) { console.error('capture_storyboard.mjs: the HTML refers to an external resource'); code = 1; }
  if (diff) { console.error('capture_storyboard.mjs: TEXT CHECK FAILED: ' + diff); code = 1; }
  else console.log(`TEXT CHECK OK: ${caps.length} captions, ${words} words, identical to the script`);
  if (failures.length) { console.error(`capture_storyboard.mjs: ${failures.length} frame failure(s):\n  - ` + failures.join('\n  - ')); code = 1; }
  process.exit(code);
}

// Import-safe: the check functions are exported; run main() only when this file is the entry point.
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
