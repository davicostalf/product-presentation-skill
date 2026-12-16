// phone_host.mjs - shared helpers of record.mjs and capture_storyboard.mjs (not run on its own).
//
// What lives here: loading Playwright, the phone "host page" (flat background, the prototype in an iframe of
// exactly 390x844 CSS px, optional fake status bar and home indicator), the phone geometry, and the init
// scripts both tools install in every page of a context (safe areas, hidden prototype tools, extra CSS,
// no :hover on a touch screen).
//
// Dependencies: Node 18+, `playwright` (found with require, then `npm root -g`; NODE_PATH is honoured).
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

/** Playwright from the project, NODE_PATH or the global npm root. Calls onFail(message) when missing. */
export function loadPlaywright(onFail) {
  for (const name of ['playwright', 'playwright-core']) {
    try { return require(name); } catch { /* try next */ }
  }
  try {
    const root = execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    for (const name of ['playwright', 'playwright-core']) {
      try { return require(join(root, name)); } catch { /* try next */ }
    }
  } catch { /* no npm */ }
  return onFail('Playwright is not installed. Run: npm install playwright && npx playwright install chromium');
}

/**
 * Phone geometry. Window (host page viewport) in CSS px and the iframe rect inside it.
 * The window is at least 500 px wide (the Chromium minimum) and keeps the device centered on whole px.
 */
export function phoneGeometry({ fw = 390, fh = 844, width, height, safe }) {
  const even = (n, ref) => ((n - ref) % 2 ? n + 1 : n);
  const vw = even(+(width || Math.max(500, fw + 80)), fw);
  const vh = even(+(height || fh + 80), fh);
  if (vw < fw || vh < fh) throw new Error(`window ${vw}x${vh} is smaller than the device ${fw}x${fh}`);
  return { vw, vh, dev: { x: (vw - fw) / 2, y: (vh - fh) / 2, w: fw, h: fh, safe } };
}

/** The host page: iframe name="device" at the device rect, plus the fake status bar and home indicator. */
export function hostPage({ dev, fw, fh, safe, statusBar = true }) {
  const bar = !statusBar ? '' : `
<div class="sb"><span>9:41</span><span class="ic"><i class="sig"></i><i class="wifi"></i><i class="bat"></i></span></div>
<div class="hi"></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>host</title><style>
html,body{margin:0;height:100%;overflow:hidden;background:#F2F3F5}
iframe{position:absolute;left:${dev.x}px;top:${dev.y}px;width:${fw}px;height:${fh}px;border:0;background:#fff;display:block}
.sb,.hi{position:absolute;pointer-events:none;z-index:2}
.sb{left:${dev.x}px;top:${dev.y}px;width:${fw}px;height:${safe.top}px;box-sizing:border-box;padding:${Math.round(safe.top * 0.3)}px ${Math.round(fw * 0.07)}px 0;
 display:flex;justify-content:space-between;align-items:flex-start;font:600 15px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111}
.ic{display:flex;gap:6px;align-items:center;height:15px}
.ic i{display:block;background:#111}
.sig{width:17px;height:11px;clip-path:polygon(0 100%,0 70%,25% 70%,25% 100%,33% 100%,33% 45%,58% 45%,58% 100%,66% 100%,66% 20%,100% 20%,100% 100%)}
.wifi{width:15px;height:11px;clip-path:polygon(50% 100%,0 35%,15% 20%,50% 60%,85% 20%,100% 35%)}
.bat{width:25px;height:12px;border-radius:3.5px;background:transparent!important;border:1.5px solid rgba(17,17,17,.55);position:relative}
.bat:after{content:"";position:absolute;inset:1.5px;border-radius:1.5px;background:#111}
.hi{left:${dev.x + (fw - 134) / 2}px;top:${dev.y + fh - Math.round(safe.bottom * 0.4) - 5}px;width:134px;height:5px;border-radius:3px;background:#111;opacity:.85}
</style></head><body><iframe name="device" aria-label="prototype"></iframe>${bar}</body></html>`;
}

/** Phone: mobile user agent, safe areas (browser emulation when available + CSS custom properties in every iframe). */
export async function installPhone(ctx, page, safe, warn = console.warn) {
  const s = await ctx.newCDPSession(page);
  await s.send('Emulation.setUserAgentOverride', {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36',
  });
  await s.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: safe.top, bottom: safe.bottom, left: 0, right: 0 } })
    .catch((e) => warn('note: env(safe-area-inset-*) emulation unavailable (' + e.message + '); the --safe-area-* CSS variables are still set'));
  await ctx.addInitScript((sa) => {
    if (window.self === window.top) return;
    const css = ':root{--safe-area-inset-top:' + sa.top + 'px;--safe-area-inset-bottom:' + sa.bottom +
      'px;--safe-area-inset-left:0px;--safe-area-inset-right:0px;--safe-area-corner-radius:' + sa.radius + 'px}';
    const put = () => {
      if (!document.documentElement) return false;
      const st = document.createElement('style'); st.id = '__safe_area_vars'; st.textContent = css;
      document.documentElement.appendChild(st); return true;
    };
    if (!put()) { const mo = new MutationObserver(() => { if (put()) mo.disconnect(); }); mo.observe(document, { childList: true }); }
  }, { top: safe.top, bottom: safe.bottom, radius: +safe.radius.toFixed(2) });
}

/** A style element with the given id and CSS, put in every document of the context as early as possible. */
export async function installStyle(ctx, id, css) {
  await ctx.addInitScript(({ id, css }) => {
    const put = () => {
      if (!document.documentElement) return false;
      const st = document.createElement('style'); st.id = id; st.textContent = css;
      document.documentElement.appendChild(st); return true;
    };
    if (!put()) { const mo = new MutationObserver(() => { if (put()) mo.disconnect(); }); mo.observe(document, { childList: true }); }
  }, { id, css });
}

/** The prototype's own tools (a state panel, a debug button) are not part of what is presented. */
export function installHide(ctx, selectors) {
  return installStyle(ctx, '__capture_hide', selectors + '{display:none!important}');
}

/** Phone: a touch screen has no hover. Drop every :hover rule from the prototype's stylesheets (iframes only). */
export async function installHoverStrip(ctx) {
  await ctx.addInitScript(() => {
    if (window.self === window.top) return;
    const strip = () => {
      for (const sheet of Array.from(document.styleSheets)) {
        let rules; try { rules = sheet.cssRules; } catch { continue; }
        const walk = (list, owner) => {
          for (let i = list.length - 1; i >= 0; i--) {
            const rule = list[i];
            if (rule.selectorText && rule.selectorText.includes(':hover')) owner.deleteRule(i);
            else if (rule.cssRules) walk(rule.cssRules, rule);
          }
        };
        walk(rules, sheet);
      }
    };
    // Stylesheets land in <head> (dev servers inject <style> tags as modules load): watch only that.
    const start = () => { strip(); new MutationObserver(strip).observe(document.head || document.documentElement, { childList: true }); window.addEventListener('load', strip); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  });
}
