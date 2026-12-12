/*
 * charm-scale.js — runtime scale compensation for Muse Charm apps.
 * Dependency-free. Include it in any app built on charm-kit.css.
 *
 * WHY THIS EXISTS (measured on a real device — see
 * docs/CHARM-REAL-DIMENSIONS.md):
 *
 *   The Charm host lays the page out at 480x480 CSS px, then fit-scales
 *   it by visualViewport.scale (~0.49 on the measured device) down to
 *   the physical 233x233-logical display. Everything therefore renders
 *   at roughly HALF its CSS size: 24px text reads as ~12 logical px,
 *   and a 48px tap target feels like ~24. Pixel guidance written
 *   assuming 1 CSS px = 1 device unit does not hold on this host.
 *
 * WHAT IT DOES:
 *
 *   Reads visualViewport.scale (fallback: screen.width / innerWidth)
 *   and sets ONE root CSS variable, --charm-comp, to
 *   clamp(1 / scale, 1, 2.2) — about 2.04 on the measured device.
 *   charm-kit.css applies that variable as the .charm-stage transform,
 *   so fonts, tap targets and layout all compensate together. Never
 *   hand-tweak individual elements; the single root factor is the
 *   whole mechanism.
 *
 *   The factor is recomputed whenever the visual viewport resizes.
 *   On a desktop browser (scale 1) the factor is 1 and nothing changes.
 *
 * TESTING (design rule: verify at the real factor, not only at 1):
 *
 *   Force the measured device factor in a browser or simulator with
 *       window.CHARM_COMP_FORCE = 2.04;   // before this script runs
 *   or by adding ?comp=2.04 to the page URL.
 *
 * API: window.CharmScale = { factor(), hostScale(), refresh() }
 */
(function () {
  "use strict";

  var MIN = 1, MAX = 2.2;

  function hostScale() {
    if (window.visualViewport && window.visualViewport.scale) {
      return window.visualViewport.scale;
    }
    if (window.screen && window.screen.width && window.innerWidth) {
      return window.screen.width / window.innerWidth;
    }
    return 1;
  }

  function forced() {
    if (typeof window.CHARM_COMP_FORCE === "number" && window.CHARM_COMP_FORCE > 0) {
      return window.CHARM_COMP_FORCE;
    }
    var m = /[?&]comp=([0-9]*\.?[0-9]+)/.test(window.location.search || "")
      ? parseFloat(RegExp.$1) : NaN;
    return isNaN(m) ? null : m;
  }

  var current = 1;

  function refresh() {
    var f = forced();
    if (f === null) {
      var s = hostScale();
      f = s > 0 ? 1 / s : 1;
    }
    f = Math.min(MAX, Math.max(MIN, f));
    current = f;
    document.documentElement.style.setProperty("--charm-comp", String(f));
    return f;
  }

  window.CharmScale = {
    factor: function () { return current; },
    hostScale: hostScale,
    refresh: refresh
  };

  refresh();
  if (window.visualViewport && window.visualViewport.addEventListener) {
    window.visualViewport.addEventListener("resize", refresh);
  }
  window.addEventListener("resize", refresh);
})();
