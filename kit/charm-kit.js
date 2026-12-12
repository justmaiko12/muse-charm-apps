/*
 * charm-kit.js — runtime guard for Muse Charm apps. Dependency-free.
 *
 * On load (and whenever window.CharmKit.check() is called), it walks the
 * visible text and interactive elements inside .charm-stage and
 * console.warns about anything that breaks the kit rules:
 *
 *   1. computed font-size below the element's role minimum
 *      (role comes from a kit class — t-label / t-body / t-title /
 *       t-value / t-hero — or a data-font-role attribute;
 *       anything else defaults to the 13px absolute floor)
 *   2. a text or interactive element escaping the 48px safe box
 *   3. a text or interactive element inside the camera keep-clear
 *      band (x 176-304, y 0-64)
 *
 * Add ?debug=1 to the URL (or set window.CHARM_DEBUG = true before this
 * script runs) to also outline offenders in red on screen.
 *
 * This is a safety net, not a substitute for the static check:
 * run tools/check.py before shipping.
 */
(function () {
  "use strict";

  var ROLE_MIN = { label: 13, body: 17, title: 17, value: 28, hero: 48 };
  var CLASS_ROLE = {
    "t-label": "label",
    "t-body": "body",
    "t-title": "title",
    "t-value": "value",
    "t-hero": "hero"
  };
  var STAGE = 480;
  var SAFE = 48;
  var CAMERA = { x0: 176, x1: 304, h: 64 };
  var INTERACTIVE = { BUTTON: 1, A: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1 };

  var debug =
    window.CHARM_DEBUG === true ||
    /[?&]debug=1(&|$)/.test(window.location.search || "");

  function roleOf(el) {
    var role = el.getAttribute("data-font-role");
    if (role && ROLE_MIN[role]) return role;
    var classes = (el.className && el.className.baseVal !== undefined)
      ? el.className.baseVal
      : el.className;
    if (typeof classes === "string") {
      var parts = classes.split(/\s+/);
      for (var i = 0; i < parts.length; i++) {
        if (CLASS_ROLE[parts[i]]) return CLASS_ROLE[parts[i]];
      }
    }
    return null;
  }

  function hasDirectText(el) {
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && /\S/.test(n.nodeValue || "")) return true;
    }
    return false;
  }

  function flag(el, msg) {
    console.warn("[charm-kit] " + msg, el);
    if (debug) el.style.outline = "2px solid #ff5d5d";
  }

  function check() {
    var stage = document.querySelector(".charm-stage");
    if (!stage) return 0;
    var sRect = stage.getBoundingClientRect();
    var problems = 0;
    var els = stage.querySelectorAll("*");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.classList.contains("charm-stage") || el.classList.contains("charm-clip")) continue;
      var interactive = !!INTERACTIVE[el.tagName] || el.getAttribute("role") === "button";
      var textual = hasDirectText(el);
      if (!interactive && !textual) continue;
      var style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;

      /* 1. font-size floor */
      if (textual) {
        var role = roleOf(el);
        var min = role ? ROLE_MIN[role] : 13;
        var size = parseFloat(style.fontSize);
        if (!isNaN(size) && size < min) {
          flag(el, "font-size " + size + "px is below the " + min + "px minimum for role '" + (role || "text") + "'");
          problems++;
        }
      }

      /* 2 + 3. safe box and camera band */
      var r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      var x0 = r.left - sRect.left, x1 = r.right - sRect.left;
      var y0 = r.top - sRect.top, y1 = r.bottom - sRect.top;
      if (x0 < SAFE - 1 || x1 > STAGE - SAFE + 1 || y0 < SAFE - 1 || y1 > STAGE - SAFE + 1) {
        flag(el, "element escapes the 48px safe box (x " + Math.round(x0) + "-" + Math.round(x1) + ", y " + Math.round(y0) + "-" + Math.round(y1) + ")");
        problems++;
      }
      if (x1 > CAMERA.x0 && x0 < CAMERA.x1 && y0 < CAMERA.h) {
        flag(el, "element sits in the camera keep-clear band (x 176-304, y 0-64)");
        problems++;
      }
    }
    if (problems === 0) console.info("[charm-kit] layout check passed");
    return problems;
  }

  window.CharmKit = { check: check, ROLE_MIN: ROLE_MIN };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", check);
  } else {
    check();
  }
})();
