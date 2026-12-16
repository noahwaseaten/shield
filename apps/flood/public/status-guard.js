/*!
 * status-guard v1
 *
 * When a project does not load, tell the visitor whether it is their internet or the project, and point
 * them to the project's status page on status.noahwaseaten.com (like Discord's "check our status page").
 *
 * The same file runs in three places:
 *   - in the page (a plain <script> in <head>), configured with data-* attributes, see below;
 *   - in a service worker (importScripts), which answers a failed page load with the trouble page;
 *   - in the status-redirect Cloudflare Worker (edge/worker.js), for the proxied *.noahwaseaten.com hosts.
 *
 * Canonical copy: noahwaseaten/noahs-uppies, edge/guard/status-guard.js. Each project keeps an identical copy
 * in its public folder; copy this file over to update one (the version above says which copy a project has).
 *
 * Page attributes (<script src="/status-guard.js" data-…>):
 *   data-name    the project's name as visitors know it ("Valordle")             required
 *                (where config is code, name can also be { en: "Fire Shield", bg: "ОгнеЩит" })
 *   data-slug    its page on the status site (/s/<slug>)                          required
 *   data-lang    "en", "bg" or "auto" (the page's lang, then the browser's)       default auto
 *   data-accent  colour of the main button                                        default #3b5bdb
 *   data-root    for single-page apps: the element the app renders into. If it is still empty after
 *                data-wait ms (default 12000), or the app's scripts fail to load, the guard checks why.
 *   data-sw      a service worker to register that only answers failed page loads (/status-sw.js).
 *                Leave it out where the project registers its own worker; that worker calls
 *                StatusGuard.navigate itself.
 *
 * Testing: add ?status-test=down, ?status-test=offline, ?status-test=slow or ?status-test=check to any page.
 */
(function (root) {
  "use strict";

  var VERSION = 1;

  /**
   * Draws the trouble screen into `host` and works out what is wrong. It must not use anything outside
   * itself: the service worker and the edge worker send it to the browser as source (run.toString()).
   */
  function run(cfg, host) {
    var STATUS = "https://status.noahwaseaten.com";
    var T = {
      en: {
        check: ["Checking the connection", "One moment."],
        down: ["{name} isn’t loading right now", "It’s not your internet. Something is wrong on our side."],
        offline: ["You’re offline", "{name} can’t be reached from this device. Check your Wi-Fi or mobile data. This page reloads by itself once you’re back online."],
        slow: ["{name} is taking longer than usual", "Your connection may be slow, or something may be wrong on our side."],
        back: ["You’re back online", "Reloading…"],
        openStatus: "Open the status page",
        tryAgain: "Try again",
        reload: "Reload",
        stuck: "Still stuck? Check the status page",
        preview: "Preview",
        status: "Status",
      },
      bg: {
        check: ["Проверявам връзката", "Един момент."],
        down: ["{name} не се зарежда в момента", "Не е от твоя интернет. Нещо при нас не работи."],
        offline: ["Нямаш връзка", "Няма връзка до {name} от това устройство. Провери Wi-Fi или мобилните данни. Страницата ще се презареди сама, щом връзката се върне."],
        slow: ["{name} се зарежда по-бавно от обикновено", "Връзката ти може да е бавна или нещо при нас да не работи."],
        back: ["Връзката се върна", "Презареждам…"],
        openStatus: "Отвори страницата за състоянието",
        tryAgain: "Опитай пак",
        reload: "Презареди",
        stuck: "Пак не става? Виж страницата за състоянието",
        preview: "Преглед",
        status: "Състояние",
      },
    };
    var ICONS = {
      check: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
      down: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
      offline: '<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2-1.44"/><path d="M2 8.82a15 15 0 0 1 4.18-2.65"/><path d="M22 8.82a15 15 0 0 0-11.29-3.76"/><path d="m2 2 20 20"/>',
      slow: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
      back: '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.86a10 10 0 0 1 14 0"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/>',
    };
    var CSS =
      ":host{all:initial}" +
      ".sg{--bg:#f6f5f2;--fg:#1c1b19;--mute:#5c5953;--soft:rgba(0,0,0,.06);position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;overflow:auto;" +
      "padding:max(24px,env(safe-area-inset-top)) 24px max(24px,env(safe-area-inset-bottom));box-sizing:border-box;background:var(--bg);color:var(--fg);" +
      "font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;-webkit-font-smoothing:antialiased;text-align:center}" +
      "@media (prefers-color-scheme:dark){.sg{--bg:#131313;--fg:#eeece8;--mute:#a7a39c;--soft:rgba(255,255,255,.08)}}" +
      ".card{width:100%;max-width:400px;display:grid;justify-items:center;gap:12px;animation:sg-in .25s ease-out both}" +
      ".brand{font-size:13px;font-weight:650;letter-spacing:.04em;text-transform:uppercase;color:var(--mute);display:flex;gap:8px;align-items:center}" +
      ".tag{font-size:11px;letter-spacing:.02em;padding:2px 8px;border-radius:99px;background:var(--soft);color:var(--fg)}" +
      ".ic{width:64px;height:64px;border-radius:20px;display:grid;place-items:center;margin-top:8px;background:color-mix(in srgb,var(--a) 13%,transparent);color:var(--a)}" +
      ".is-offline .ic,.is-check .ic,.is-back .ic,.is-slow .ic{background:var(--soft);color:var(--mute)}" +
      ".ic svg{width:30px;height:30px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}" +
      "h1{margin:4px 0 0;font-size:22px;line-height:1.25;font-weight:700;letter-spacing:-.01em;text-wrap:balance}" +
      "p{margin:0;color:var(--mute);text-wrap:pretty}" +
      ".btns{display:grid;gap:8px;width:100%;margin-top:10px}" +
      ".btn{appearance:none;box-sizing:border-box;border:0;border-radius:12px;min-height:48px;padding:10px 18px;font:inherit;font-weight:620;cursor:pointer;" +
      "text-decoration:none;display:flex;align-items:center;justify-content:center;transition:transform .12s ease,filter .12s ease;-webkit-tap-highlight-color:transparent}" +
      ".btn:active{transform:scale(.97)}" +
      ".pri{background:var(--a);color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}" +
      "@media (hover:hover){.pri:hover{filter:brightness(1.08)}.sec:hover{filter:brightness(.96)}}" +
      ".sec{background:var(--soft);color:var(--fg)}" +
      ".lnk{background:none;color:var(--mute);min-height:40px;text-decoration:underline;text-underline-offset:3px;font-weight:520}" +
      ".foot{margin-top:14px;font-size:13px;color:var(--mute)}.foot a{color:inherit}" +
      ".spin svg{animation:sg-spin .9s linear infinite}" +
      ":focus-visible{outline:3px solid var(--a);outline-offset:2px}" +
      "@keyframes sg-spin{to{transform:rotate(360deg)}}" +
      "@keyframes sg-in{from{opacity:0;transform:translateY(6px)}}" +
      "@media (prefers-reduced-motion:reduce){.card,.spin svg{animation:none}}";

    var doc = host.ownerDocument;
    var nav = typeof navigator !== "undefined" ? navigator : {};
    var guess = (doc.documentElement.getAttribute("lang") || (nav.languages && nav.languages[0]) || nav.language || "").toLowerCase();
    var lang = cfg.lang === "bg" || cfg.lang === "en" ? cfg.lang : guess.indexOf("bg") === 0 ? "bg" : "en";
    var t = T[lang];
    var name = cfg.name && typeof cfg.name === "object" ? cfg.name[lang] || cfg.name.en : cfg.name;
    var statusUrl = STATUS + "/s/" + encodeURIComponent(cfg.slug);
    var framed = (function () { try { return window.self !== window.top; } catch { return true; } })();
    var accent = /^#[0-9a-f]{3,8}$/i.test(cfg.accent || "") ? cfg.accent : "#3b5bdb";
    var esc = function (s) {
      return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
    };
    var fill = function (s, v) { return s.replace(/\{(\w+)\}/g, function (_, k) { return v[k] == null ? "" : v[k]; }); };
    var shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
    var timers = [];
    var stop = function () { timers.forEach(function (x) { clearTimeout(x); clearInterval(x); }); timers = []; };
    var mode = null;

    // A reload that keeps failing should not spin forever: after two in a minute, say the site is down.
    function reloadOnce() {
      var key = "status-guard:reloads", now = Date.now(), list = [];
      try { list = JSON.parse(sessionStorage.getItem(key) || "[]").filter(function (x) { return now - x < 60000; }); } catch { /* storage off */ }
      if (list.length >= 2) return false;
      list.push(now);
      try { sessionStorage.setItem(key, JSON.stringify(list)); } catch { /* storage off */ }
      location.reload();
      return true;
    }
    function leaveTest() {
      var u = new URL(location.href);
      u.searchParams.delete("status-test");
      location.replace(u.href);
    }
    var retry = function () { if (cfg.test) leaveTest(); else check(); };

    function btn(kind, label, attrs) {
      return attrs && attrs.href
        ? '<a class="btn ' + kind + '" href="' + esc(attrs.href) + '"' + (framed ? ' target="_blank" rel="noopener"' : "") + ">" + esc(label) + "</a>"
        : '<button type="button" class="btn ' + kind + '" data-do="' + attrs.act + '">' + esc(label) + "</button>";
    }

    function render(next) {
      stop();
      mode = next;
      var words = t[next], v = { name: esc(name) };
      var actions = "";
      if (next === "down") actions = btn("pri", t.openStatus, { href: statusUrl }) + btn("sec", t.tryAgain, { act: "retry" });
      if (next === "offline") actions = btn("pri", t.tryAgain, { act: "retry" });
      if (next === "slow") actions = btn("pri", t.reload, { act: "reload" }) + btn("sec", t.openStatus, { href: statusUrl });
      var foot = next === "offline" || next === "check" ? '<div class="foot"><a href="' + statusUrl + '"' + (framed ? ' target="_blank" rel="noopener"' : "") + ">" + esc(t.stuck) + "</a></div>" : "";
      shadow.innerHTML =
        "<style>" + CSS + "</style>" +
        '<div class="sg is-' + next + '" style="--a:' + accent + '" role="alertdialog" aria-modal="true" aria-labelledby="sg-t" aria-describedby="sg-d" lang="' + lang + '">' +
        '<div class="card">' +
        '<div class="brand">' + esc(name) + (cfg.test ? '<span class="tag">' + esc(t.preview) + "</span>" : "") + "</div>" +
        '<div class="ic' + (next === "check" || next === "back" ? " spin" : "") + '" aria-hidden="true"><svg viewBox="0 0 24 24">' + ICONS[next] + "</svg></div>" +
        '<h1 id="sg-t">' + fill(words[0], v) + "</h1>" +
        '<p id="sg-d">' + fill(words[1], v) + "</p>" +
        (actions ? '<div class="btns">' + actions + "</div>" : "") + foot +
        "</div></div>";
      shadow.querySelectorAll("[data-do]").forEach(function (b) {
        b.addEventListener("click", function () {
          var act = b.getAttribute("data-do");
          if (act === "retry") retry();
          else if (act === "reload") { if (cfg.test) leaveTest(); else location.reload(); }
        });
      });
      if (next === "offline" && !cfg.test) watchForReturn();
      if (cfg.onMode) cfg.onMode(next);
    }

    // Two probes: the page that was asked for (uncached, and with a marker that the projects' own service workers
    // leave alone; not followed to another host), and the status site's health check without CORS (an opaque
    // answer still proves the internet works). Not HEAD: some hosts answer HEAD with an error.
    function probe(url, opts) {
      return new Promise(function (resolve) {
        var settled = false, ctl = typeof AbortController === "function" ? new AbortController() : null;
        var tm = setTimeout(function () { settled = true; if (ctl) ctl.abort(); resolve(-1); }, cfg.probeTimeout || 5000);
        var o = { cache: "no-store", signal: ctl ? ctl.signal : undefined };
        for (var k in opts) o[k] = opts[k];
        fetch(url, o).then(
          function (r) { if (settled) return; clearTimeout(tm); resolve(r.type === "opaque" || r.type === "opaqueredirect" ? 0 : r.status); },
          function () { if (settled) return; clearTimeout(tm); resolve(-1); },
        );
      });
    }
    var siteOk = function (s) { return s === 0 || (s >= 200 && s < 500 && s !== 402 && s !== 429); };
    function diagnose() {
      if (nav.onLine === false) return Promise.resolve("offline");
      var ping = new URL(cfg.ping || location.href, location.href);
      ping.searchParams.set("status-guard", String(Date.now()));
      return Promise.all([
        probe(ping.href, { credentials: "same-origin", redirect: "manual" }),
        probe(STATUS + "/healthz", { mode: "no-cors", credentials: "omit" }),
      ]).then(function (r) {
        if (siteOk(r[0])) return "ok";
        return r[1] === -1 ? "offline" : "down";
      });
    }

    function check() {
      render("check");
      diagnose().then(function (what) {
        if (mode !== "check") return;
        if (what !== "ok") return render(what);
        // The site answers. A page that failed to load can just try again; an app that is merely slow waits.
        if (cfg.whenOk === "slow") return render("slow");
        if (cfg.whenOk === "close") return cfg.onClose && cfg.onClose();
        if (!reloadOnce()) render("down");
      });
    }

    function watchForReturn() {
      var again = function () {
        if (nav.onLine === false) return;
        diagnose().then(function (what) {
          if (mode !== "offline") return;
          if (what === "ok") { render("back"); if (!reloadOnce()) render("down"); }
          else if (what === "down") render("down");
        });
      };
      timers.push(setInterval(again, 5000));
      var on = function () { window.removeEventListener("online", on); again(); };
      window.addEventListener("online", on);
    }

    if (cfg.mode && cfg.mode !== "check") render(cfg.mode);
    else check();
    return { render: render, check: check, stop: stop, mode: function () { return mode; } };
  }

  // ───────────────────────── service worker and edge ─────────────────────────

  var STATUS_BAD = function (s) { return s >= 500 || s === 402 || s === 429; };

  function page(cfg) {
    var c = JSON.stringify(cfg).replace(/</g, "\\u003c");
    var title = String((cfg.name && typeof cfg.name === "object" ? cfg.name.en : cfg.name) || "").replace(/[&<>"]/g, "");
    return (
      '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">' +
      '<meta name="color-scheme" content="light dark"><meta name="robots" content="noindex">' +
      "<title>" + title + "</title></head><body style=\"margin:0;background:Canvas\"><div id=\"status-guard\"></div>" +
      "<script>(" + run.toString() + ")(" + c + ',document.getElementById("status-guard"));</script></body></html>'
    );
  }

  /** The trouble page as a response. It checks for itself whether it is the visitor's internet or the site. */
  function response(cfg, status) {
    return new Response(page(cfg), {
      status: status || 503,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "30", "x-status-guard": String(VERSION) },
    });
  }

  function within(ms, p) {
    return new Promise(function (resolve, reject) {
      var tm = setTimeout(function () { reject(new Error("timeout")); }, ms);
      p.then(function (v) { clearTimeout(tm); resolve(v); }, function (e) { clearTimeout(tm); reject(e); });
    });
  }

  /**
   * For a service worker's fetch event on a page load. Passes the page through, unless the host fails it
   * (5xx, or 402/429 when a Vercel or Cloudflare limit is hit) or there is no answer in `timeout` ms; then a
   * saved copy if the project keeps one, else the trouble page. `saved(request, why)` finds that copy; `why`
   * is "offline" (no answer) or "failed" (the host answered with an error), so a project can offer a page
   * it keeps for having no signal only when there is none.
   */
  function navigate(event, cfg, saved) {
    var req = event.request;
    var fallback = function (status, why) {
      return Promise.resolve(saved ? saved(req, why) : null)
        .catch(function () { return null; })
        .then(function (hit) { return hit || response(cfg, status); });
    };
    var net = Promise.resolve(event.preloadResponse)
      .catch(function () { return null; })
      .then(function (pre) { return pre || fetch(req); });
    return within(cfg.timeout || 12000, net).then(
      function (res) { return STATUS_BAD(res.status) ? fallback(res.status, "failed") : res; },
      function () { return fallback(503, "offline"); },
    );
  }

  /** A whole service worker that only looks after page loads, for projects without one of their own. */
  function installWorker(sw, cfg) {
    sw.addEventListener("install", function () { sw.skipWaiting(); });
    sw.addEventListener("activate", function (e) {
      e.waitUntil(Promise.resolve(sw.registration.navigationPreload && sw.registration.navigationPreload.enable()).catch(function () {}).then(function () { return sw.clients.claim(); }));
    });
    sw.addEventListener("fetch", function (e) {
      if (e.request.method !== "GET" || e.request.mode !== "navigate") return;
      e.respondWith(navigate(e, cfg));
    });
  }

  // ───────────────────────── in the page ─────────────────────────

  var shown = null;
  function show(cfg) {
    var d = root.document;
    if (shown) { shown.ui.stop(); shown.el.remove(); }
    var el = d.createElement("status-guard");
    el.setAttribute("style", "position:fixed;inset:0;z-index:2147483647");
    (d.body || d.documentElement).appendChild(el);
    var close = function () { if (shown && shown.el === el) { shown.ui.stop(); el.remove(); shown = null; } };
    cfg.onClose = close;
    shown = { el: el, ui: run(cfg, el), close: close };
    return shown;
  }

  function startInPage(script) {
    var d = root.document, ds = script ? script.dataset : {};
    var cfg = { name: ds.name || d.title || location.hostname, slug: ds.slug || "", lang: ds.lang || "auto", accent: ds.accent };
    if (!cfg.slug) return;
    var framed = (function () { try { return root.self !== root.top; } catch { return true; } })();
    var api = {
      version: VERSION,
      /** Show the trouble screen: "check" works out whether it is the internet or the site. */
      show: function (mode) { return show(Object.assign({}, cfg, { mode: mode || "check" })); },
      close: function () { if (shown) shown.close(); },
    };
    root.StatusGuard = Object.assign(root.StatusGuard || {}, api);

    var when = function (fn) { if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", fn, { once: true }); else fn(); };
    var test = new URLSearchParams(location.search).get("status-test");
    if (test && /^(down|offline|slow|check)$/.test(test)) {
      when(function () { show(Object.assign({}, cfg, { mode: test, test: true, whenOk: "slow" })); });
      return;
    }
    // Inside another site's frame (Discord activities) the guard stays out of the way.
    if (framed) return;

    if (ds.sw && "serviceWorker" in navigator) {
      var q = new URLSearchParams({ name: cfg.name, slug: cfg.slug, lang: cfg.lang, accent: cfg.accent || "" });
      var reg = function () { navigator.serviceWorker.register(ds.sw + "?" + q, { scope: "/" }).catch(function () {}); };
      // After the page has loaded, so it does not compete with it. An async tag can run after that already happened.
      if (d.readyState === "complete") reg();
      else root.addEventListener("load", reg, { once: true });
    }

    if (!ds.root) return;
    // Single-page apps: if the app has not drawn anything, work out why instead of leaving a blank page.
    var empty = function () { var el = d.querySelector(ds.root); return !el || el.childElementCount === 0; };
    var started = false;
    var stuck = function () {
      if (started || !empty()) return;
      started = true;
      var s = show(Object.assign({}, cfg, { mode: "check", whenOk: "slow" }));
      // The app may still arrive: then step aside.
      var watch = setInterval(function () {
        if (!shown || shown !== s) return clearInterval(watch);
        var m = s.ui.mode();
        if (!empty() && (m === "slow" || m === "check")) { clearInterval(watch); s.close(); started = false; }
      }, 500);
    };
    setTimeout(stuck, Number(ds.wait) || 12000);
    // The app's own scripts or styles failed to load: no need to wait the full time.
    root.addEventListener("error", function (e) {
      var el = e.target;
      if (!el || (el.tagName !== "SCRIPT" && el.tagName !== "LINK")) return;
      var src = el.src || el.href || "";
      if (src && new URL(src, location.href).origin === location.origin) setTimeout(stuck, 1500);
    }, true);
  }

  var api = { version: VERSION, run: run, page: page, response: response, navigate: navigate, installWorker: installWorker };
  root.StatusGuard = Object.assign(root.StatusGuard || {}, api);
  if (typeof root.document !== "undefined" && root.document && typeof root.document.createElement === "function") {
    startInPage(root.document.currentScript);
  } else if (typeof root.registration !== "undefined" && typeof root.location !== "undefined") {
    // Loaded by /status-sw.js?name=…&slug=…: that worker is configured by its own address.
    var p = new URL(root.location.href).searchParams;
    if (p.get("slug") && /status-sw\.js$/.test(root.location.pathname)) {
      installWorker(root, { name: p.get("name") || "", slug: p.get("slug"), lang: p.get("lang") || "auto", accent: p.get("accent") || undefined });
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
