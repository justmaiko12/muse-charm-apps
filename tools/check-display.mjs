import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { checkHost } from './check-host.mjs';
import { chromium } from 'playwright-chromium';

const { pages, constants } = JSON.parse(readFileSync(0, 'utf8'));
const origin = 'http://charm.test';
const kitCss = (await readFile('kit/charm-kit.css', 'utf8')).trim().replaceAll('\r\n', '\n');
const kitJs = (await readFile('kit/charm-scale.js', 'utf8')).trim().replaceAll('\r\n', '\n');

// Runs inside the app so cascade, script execution and transforms are measured together.
function inspect({ constants, factor, kitCss, kitJs }) {
  const errors = new Set();
  const fail = message => errors.add(message);
  const sameFactor = value => Math.abs(value - factor) < 0.00001;
  const near = (a, b) => Math.abs(a - b) < 0.05;
  const style = el => getComputedStyle(el);
  const rect = el => el.getBoundingClientRect();
  const asset = name => new URL('/kit/' + name, location.href).href;
  const activeCss = Array.from(document.styleSheets).some(sheet =>
    !sheet.disabled && matchMedia(sheet.media.mediaText || 'all').matches &&
    (sheet.href === asset('charm-kit.css') || sheet.ownerNode.textContent.trim() === kitCss));
  if (!activeCss) fail('load kit/charm-kit.css or inline the canonical stylesheet');
  if (!Array.from(document.scripts).some(s =>
    s.src === asset('charm-scale.js') || (!s.src && s.textContent.trim() === kitJs))) {
    fail('include kit/charm-scale.js or inline the canonical module');
  }
  if (!sameFactor(window.CharmScale?.factor()) ||
      !sameFactor(Number(style(document.documentElement).getPropertyValue('--charm-comp')))) {
    fail('compensation inactive: expected --charm-comp = ' + factor.toFixed(3));
  }
  const stage = document.querySelector('body > .charm-stage');
  const clip = stage?.querySelector(':scope > .charm-clip');
  if (!clip || document.querySelectorAll('.charm-stage').length !== 1 ||
      document.querySelectorAll('.charm-clip').length !== 1) {
    fail('all app UI must use one body > .charm-stage > .charm-clip');
    return [...errors];
  }
  const nonUI = 'style, script, template, link, noscript';
  for (const parent of [document.body, stage]) {
    for (const node of parent.childNodes) {
      if (node === stage || node === clip || node.matches?.(nonUI)) continue;
      if (node.nodeType === Node.ELEMENT_NODE || (node.nodeType === Node.TEXT_NODE && node.textContent.trim())) {
        fail('app content outside the calibrated clip');
      }
    }
  }
  const bounds = rect(stage);
  const size = constants['--stage'];
  if (![stage.offsetWidth, stage.offsetHeight].every(n => n === size) ||
      !near(bounds.width, size * factor) || !near(bounds.height, size * factor) ||
      !near(bounds.left + bounds.width / 2, innerWidth / 2) ||
      !near(bounds.top + bounds.height / 2, innerHeight / 2)) {
    fail('stage must be centered, 480 x 480 and transformed by the active factor');
    return [...errors]; // Geometry below uses this transform to check the visible host coordinates.
  }
  const box = rect(clip);
  if (!near(box.width, size) || !near(box.height, size) ||
      !near(box.left + size / 2, innerWidth / 2) || !near(box.top + size / 2, innerHeight / 2) ||
      !['overflowX', 'overflowY'].every(key => style(clip)[key] === 'hidden') ||
      !['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].every(corner =>
        near(parseFloat(style(clip)['border' + corner + 'Radius']) * factor, constants['--radius']))) {
    fail('clip must fit the host and retain its rounded mask');
  }
  const elements = [stage, clip, ...clip.querySelectorAll('*')];
  for (const el of elements) {
    const css = style(el);
    for (const [token, expected] of Object.entries(constants)) {
      if (css.getPropertyValue(token).trim() !== expected + 'px') fail(token + ' must be ' + expected + 'px');
    }
    if (el.matches('.charm-safe') && [css.paddingLeft, css.paddingRight].some(
      value => parseFloat(value) * factor < constants['--inset-safe'] - 0.05)) fail('.charm-safe lost its 48px inset');
  }
  const headers = [...clip.querySelectorAll('header, .charm-header, [role="banner"]')];
  for (const header of headers) {
    const h = rect(header);
    if (!h.width) continue; // No layout box while hidden.
    const css = style(header);
    const left = h.left - box.left + parseFloat(css.paddingLeft) * factor;
    const right = box.right - h.right + parseFloat(css.paddingRight) * factor;
    const top = h.top - box.top + parseFloat(css.paddingTop) * factor;
    if (!near(left, constants['--inset-header-x']) || !near(right, constants['--inset-header-x']) ||
        !near(top, constants['--header-top'])) fail('header content must start at y=72 with symmetric 88px insets');
  }
  // Check the painted portions of text and controls in stage coordinates.
  // A list may scroll inside its safe region; content beyond its scrollport is offscreen.
  for (const el of clip.querySelectorAll('*')) {
    if (el.matches(nonUI) || style(el).visibility !== 'visible') continue;
    const boxes = [];
    if (el.matches('button, input, select, textarea, a[href], [role="button"], canvas, img, video')) {
      boxes.push(rect(el));
    }
    for (const child of el.childNodes) {
      if (child.nodeType !== Node.TEXT_NODE || !child.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(child);
      boxes.push(...range.getClientRects());
    }
    for (const item of boxes) {
      let { left, right, top, bottom } = item;
      for (let parent = el.parentElement; parent && parent !== clip; parent = parent.parentElement) {
        const css = style(parent);
        const region = rect(parent);
        if (/auto|scroll/.test(css.overflowY)) {
          top = Math.max(top, region.top);
          bottom = Math.min(bottom, region.bottom);
        }
        if (/auto|scroll/.test(css.overflowX)) {
          left = Math.max(left, region.left);
          right = Math.min(right, region.right);
        }
      }
      if (right <= left || bottom <= top) continue;
      const x0 = left - box.left, x1 = right - box.left;
      const y0 = top - box.top, y1 = bottom - box.top;
      const safe = constants['--inset-safe'];
      const inBand = y0 >= constants['--fullwidth-top'] && y1 <= constants['--fullwidth-bottom'];
      const xInset = inBand ? 0 : safe;
      if (x0 < xInset - 0.1 || x1 > size - xInset + 0.1 || y0 < safe - 0.1 || y1 > size - safe + 0.1) {
        fail(el.tagName + ' ' + el.className + ' escapes the safe region at ' + [x0, y0, x1, y1].map(n => n.toFixed(1)).join(', ') + ' (factor ' + factor.toFixed(2) + ')');
      }
      if (x1 > constants['--camera-x-min'] && x0 < constants['--camera-x-max'] && y0 < constants['--camera-h']) {
        fail(el.tagName + ' enters camera keep-clear band');
      }
      if (el.closest('header, .charm-header, [role="banner"]') &&
          (x0 < constants['--inset-header-x'] - 0.1 || x1 > size - constants['--inset-header-x'] + 0.1 ||
           y0 < constants['--header-top'] - 0.1)) fail(el.tagName + ' escapes the calibrated header at x=' + x0.toFixed(1) + '..' + x1.toFixed(1) + ', y=' + y0.toFixed(1));
    }
  }
  if (!clip.innerText.trim() && !clip.querySelector('canvas, svg, img, input, button, video')) fail('empty kit stage');
  return [...errors];
}

const browser = await chromium.launch();
try {
  for (const entry of pages) {
    const page = await browser.newPage({ viewport: { width: 480, height: 480 }, deviceScaleFactor: 2,
      screen: { width: 233, height: 233 }, serviceWorkers: 'block' });
    const failures = new Set();
    page.on('pageerror', error => failures.add(error.message));
    // Serve only repository app assets, without a listening server or live data sources.
    const serveAssets = async route => {
      const url = new URL(route.request().url());
      const path = resolve('.' + decodeURIComponent(url.pathname));
      const allowed = ['apps', 'kit', 'templates'].some(dir => path.startsWith(resolve(dir) + sep));
      if (url.origin !== origin || !allowed) return route.abort();
      try {
        await route.fulfill({ path });
      } catch {
        failures.add('missing asset ' + url.pathname);
        await route.abort();
      }
    };
    await page.route('**/*', serveAssets);
    await page.addInitScript(() => {
      Object.defineProperty(visualViewport, 'scale', { configurable: true, value: location.search ? 1 : 0.49 });
    });
    async function measure(factor) {
      for (const message of await page.evaluate(inspect, { constants, factor, kitCss, kitJs })) failures.add(message);
    }
    try {
      for (const error of await checkHost(browser, origin + '/' + entry, serveAssets, constants)) {
        failures.add('no hash, host scale ~0.49: ' + error);
      }
      await page.goto(origin + '/' + entry);
      await measure(1 / 0.49);
      for (const scale of [1, 0.8, 1.25, 0.25]) {
        await page.evaluate(scale => {
          Object.defineProperty(visualViewport, 'scale', { configurable: true, value: scale });
          visualViewport.dispatchEvent(new Event('resize'));
        }, scale);
        await measure(Math.min(2.2, Math.max(1, 1 / scale)));
      }
      await page.goto(origin + '/' + entry + '?comp=2.04');
      await measure(2.04);
    } catch (error) {
      failures.add(error.message);
    } finally {
      await page.close();
    }
    if (failures.size) {
      for (const message of failures) console.error('  FAIL ' + entry + ': ' + message);
      process.exitCode = 1;
    } else {
      console.log('  ok   ' + entry + ': no hash at native host scale ~0.49, resize clamps and ?comp=2.04');
    }
  }
} finally {
  await browser.close();
}
