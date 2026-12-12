/** Launch inside a 480 CSS-pixel WebView on the measured 233-point screen.
 * Chromium fit-scales the outer page. An iframe keeps app viewport meta tags
 * from overriding the host, just as the Charm supplies its own viewport.
 */
export async function checkHost(browser, url, serveAssets, constants) {
  const page = await browser.newPage({
    isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    viewport: { width: 233, height: 233 }, screen: { width: 233, height: 233 },
    serviceWorkers: 'block'
  });
  const errors = new Set();
  page.on('pageerror', error => errors.add(error.message));
  try {
    const host = new URL('/__charm_host__', url).href;
    await page.route('**/*', route => {
      if (route.request().url() !== host) return serveAssets(route);
      return route.fulfill({ contentType: 'text/html', body:
        '<!doctype html><meta name="viewport" content="width=480">' +
        '<style>*{margin:0}iframe{display:block;width:480px;height:480px;border:0}</style>' });
    });
    // Chromium reports scale 1 inside all subframes. Expose the actual outer
    // page scale to app scripts from their first instruction. Leave targeting
    // and the entire app document under the control of the app.
    await page.addInitScript(() => {
      if (self !== top) Object.defineProperty(visualViewport, 'scale', {
        configurable: true, get: () => top.visualViewport.scale
      });
    });
    await page.goto(host);
    await page.evaluate(src => {
      const frame = document.createElement('iframe');
      frame.src = src;
      document.body.append(frame);
    }, url);
    const frame = await (await page.locator('iframe').elementHandle()).contentFrame();
    await frame.waitForURL(url, { waitUntil: 'load', timeout: 10000 });
    await frame.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    for (const message of await frame.evaluate(inspectHost, constants)) errors.add(message);
  } finally {
    await page.close();
  }
  return [...errors];
}

function inspectHost(constants) {
  const errors = new Set();
  const fail = reason => errors.add(reason);
  const vv = visualViewport;
  const size = constants['--stage'];
  const root = document.documentElement;
  if (location.hash || location.search || innerWidth !== size || innerHeight !== size ||
      screen.width !== 233 || screen.height !== 233 || devicePixelRatio !== 2 ||
      Math.abs(vv.scale - 233 / size) > 0.001) fail('unexpected device launch metrics or URL');
  if (root.dataset.target !== 'charm') fail('expected html[data-target="charm"], got ' + (root.dataset.target || 'unset'));
  const comp = parseFloat(getComputedStyle(root).getPropertyValue('--charm-comp'));
  if (!Number.isFinite(comp) || Math.abs(comp - 1 / vv.scale) > 0.01) fail('device compensation is inactive');

  const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    el.getClientRects().length > 0;
  const clip = document.querySelector('body > .charm-stage > .charm-clip');
  if (!clip || !visible(clip) || !clip.innerText.trim() && !clip.querySelector('canvas,svg,img,button,input,video')) {
    fail('Charm view did not mount visible content');
  }
  for (const el of document.querySelectorAll('[data-view="phone"],[data-target="phone"],.phone-view,#phone-view')) {
    if (visible(el)) fail('phone view mounted');
  }
  if (!clip) return [...errors];

  const regions = 'header, footer, [role="banner"], [role="contentinfo"], [role="row"], [role="listitem"], li, tr, .charm-header, .charm-footer, .row, .task-row, .bottom, [data-charm-row]';
  const controls = 'button,input,select,textarea,a[href],[role="button"],img,svg,canvas,video';
  // Test against the host window, independent of any app stage transform.
  const radius = constants['--radius'];
  function outsideMask(x, y) {
    const dx = Math.max(radius - x, 0, x - (size - radius));
    const dy = Math.max(radius - y, 0, y - (size - radius));
    return dx * dx + dy * dy > (radius + 1) ** 2 ||
      x < -1 || y < -1 || x > size + 1 || y > size + 1;
  }
  function inspectBox(el, rect, isText) {
    let { left, top, right, bottom } = rect;
    if (right <= left || bottom <= top) return;
    const label = el.closest(regions)?.localName || el.localName;
    for (let parent = isText ? el : el.parentElement; parent && parent !== clip; parent = parent.parentElement) {
      const css = getComputedStyle(parent);
      const b = parent.getBoundingClientRect();
      for (const [overflow, lo, hi, pLo, pHi] of [
        [css.overflowX, left, right, b.left, b.right],
        [css.overflowY, top, bottom, b.top, b.bottom]
      ]) {
        if (/^(hidden|clip)$/.test(overflow) && (lo < pLo - 1 || hi > pHi + 1)) {
          fail(label + ' clipped by ancestor ' + parent.localName);
        }
      }
      if (/^(auto|scroll)$/.test(css.overflowX)) { left = Math.max(left, b.left); right = Math.min(right, b.right); }
      if (/^(auto|scroll)$/.test(css.overflowY)) { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
    }
    if (right <= left || bottom <= top) return;
    if ([left, right].some(x => [top, bottom].some(y => outsideMask(x, y)))) {
      fail(label + ' clipped by the host mask');
    }
    if (right > constants['--camera-x-min'] && left < constants['--camera-x-max'] && top < constants['--camera-h']) {
      fail(label + ' overlaps the host camera band');
    }
  }
  for (const el of clip.querySelectorAll('*')) {
    if (!visible(el)) continue;
    // Header and footer backgrounds may be full bleed. Measure their content
    // box (excluding intentional safe padding), controls and individual text.
    if (el.matches(regions + ',' + controls)) {
      const b = el.getBoundingClientRect();
      if (el.matches(regions) && !el.matches(controls)) {
        const css = getComputedStyle(el);
        const sx = b.width / (el.offsetWidth || b.width);
        const sy = b.height / (el.offsetHeight || b.height);
        inspectBox(el, { left: b.left + parseFloat(css.paddingLeft) * sx, right: b.right - parseFloat(css.paddingRight) * sx,
          top: b.top + parseFloat(css.paddingTop) * sy, bottom: b.bottom - parseFloat(css.paddingBottom) * sy }, false);
      } else inspectBox(el, b, false);
    }
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const b of range.getClientRects()) inspectBox(el, b, true);
    }
  }
  return [...errors];
}
