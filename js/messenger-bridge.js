/* Локальный мост: в обычном браузере не загружает SDK мессенджеров. */
(function () {
  "use strict";

  const root = document.documentElement;
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(location.search);
  const scriptBase = new URL(".", document.currentScript.src);

  function stored(key) {
    try { return sessionStorage.getItem(key); } catch (_) { return null; }
  }
  function safe(fn, fallback) {
    try {
      const result = fn();
      if (result && typeof result.catch === "function") result.catch(() => {});
      return result;
    } catch (_) {
      return fallback;
    }
  }
  function parse(raw) {
    return Object.fromEntries(new URLSearchParams(raw || ""));
  }

  let platform = "browser";
  let app = null;
  let backHandler = null;
  let backVisible = false;
  const listeners = [];

  const tgLaunch = hash.has("tgWebAppData") || hash.has("tgWebAppPlatform") ||
    Boolean(window.TelegramWebviewProxy) || Boolean(stored("__telegram__initParams"));
  const maxLaunch = hash.has("WebAppData") || hash.has("WebAppPlatform") ||
    Boolean(stored("WebAppData"));

  function telegram() {
    const tg = window.Telegram && window.Telegram.WebApp;
    if (!tg) return null;
    if (tg.platform === "unknown" && !tg.initData && !tgLaunch) return null;
    return tg;
  }

  function detect() {
    const tg = telegram();
    if (tg) return { platform: "telegram", app: tg };
    if (window.WebApp && (maxLaunch || window.WebApp.platform || window.WebApp.initData ||
        window.WebApp.BackButton || window.WebApp.HapticFeedback)) {
      return { platform: "max", app: window.WebApp };
    }
    return { platform: "browser", app: null };
  }

  function onBack() {
    if (backHandler) backHandler();
  }

  function setBack(handler) {
    backHandler = handler || null;
    const visible = Boolean(backHandler);
    if (!app || !app.BackButton) {
      backVisible = false;
      return;
    }
    if (visible === backVisible) return;
    backVisible = visible;
    safe(() => visible ? app.BackButton.show() : app.BackButton.hide());
  }

  function applyInsets() {
    if (!app) return;
    const a = app.safeAreaInset || {};
    const b = app.contentSafeAreaInset || {};
    for (const side of ["top", "right", "bottom", "left"]) {
      const value = (Number(a[side]) || 0) + (Number(b[side]) || 0);
      root.style.setProperty("--app-safe-" + side, Math.max(0, value) + "px");
    }
  }

  function startParam() {
    const direct = query.get("startapp") || query.get("tgWebAppStartParam") ||
      hash.get("startapp");
    if (direct) return direct;
    if (app) {
      const unsafe = app.initDataUnsafe || {};
      const value = unsafe.start_param || parse(app.initData).start_param;
      if (value) return value;
    }
    return parse(hash.get("tgWebAppData")).start_param ||
      parse(hash.get("WebAppData")).start_param || null;
  }

  function attach() {
    const found = detect();
    if (!found.app || found.app === app) return false;
    app = found.app;
    platform = found.platform;
    root.dataset.platform = platform;
    safe(() => typeof app.ready === "function" && app.ready());
    if (platform === "telegram") {
      safe(() => typeof app.expand === "function" && app.expand());
      safe(() => typeof app.setHeaderColor === "function" && app.setHeaderColor("#ffffff"));
      safe(() => typeof app.setBackgroundColor === "function" && app.setBackgroundColor("#ffffff"));
      safe(() => {
        if (typeof app.onEvent === "function") {
          app.onEvent("safeAreaChanged", applyInsets);
          app.onEvent("contentSafeAreaChanged", applyInsets);
          app.onEvent("fullscreenChanged", applyInsets);
        }
      });
    }
    applyInsets();
    if (app.BackButton && typeof app.BackButton.onClick === "function") {
      safe(() => app.BackButton.onClick(onBack));
    }
    backVisible = false;
    if (backHandler) setBack(backHandler);
    listeners.forEach(fn => fn(startParam()));
    return true;
  }

  function haptic(type) {
    const kind = type || "success";
    if (app && app.HapticFeedback) {
      safe(() => {
        if (kind === "selection" && app.HapticFeedback.selectionChanged) {
          app.HapticFeedback.selectionChanged();
        } else if (app.HapticFeedback.notificationOccurred) {
          app.HapticFeedback.notificationOccurred(kind);
        }
      });
      return;
    }
    if (platform !== "browser" && navigator.vibrate) safe(() => navigator.vibrate(15));
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) { /* fallback ниже */ }
    }
    const active = document.activeElement;
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px";
    const host = document.querySelector("dialog[open]") || document.body;
    host.appendChild(area);
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, area.value.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    area.remove();
    if (active && active.focus) active.focus({ preventScroll: true });
    return ok;
  }

  async function share(data) {
    try {
      if (platform === "max" && app && typeof app.shareContent === "function") {
        await app.shareContent({ text: data.text, link: data.url });
        return "shared";
      }
      if (platform === "telegram" && app && typeof app.openTelegramLink === "function") {
        app.openTelegramLink("https://t.me/share/url?url=" + encodeURIComponent(data.url) +
          "&text=" + encodeURIComponent(data.text));
        return "shared";
      }
      if (navigator.share) {
        await navigator.share(data);
        return "shared";
      }
    } catch (error) {
      if (error && error.name === "AbortError") return "cancelled";
    }
    return (await copyText(data.url)) ? "copied" : "failed";
  }

  function openLink(url) {
    let target;
    try { target = new URL(url, location.href); } catch (_) { return; }
    if (target.protocol !== "https:" && target.protocol !== "http:") return;
    if (app && typeof app.openLink === "function") {
      safe(() => app.openLink(target.href));
    } else {
      window.open(target.href, "_blank", "noopener,noreferrer");
    }
  }

  function loadLocalSDK(file) {
    const script = document.createElement("script");
    script.src = new URL(file, scriptBase).href;
    script.async = true;
    script.onload = () => attach();
    script.onerror = () => {};
    document.head.appendChild(script);
  }

  window.MessengerBridge = {
    get platform() { return platform; },
    get startParam() { return startParam(); },
    haptic, copyText, share, openLink, setBack,
    onChange(fn) { listeners.push(fn); },
    refresh: attach
  };

  attach();
  if (!app) {
    if (tgLaunch) loadLocalSDK("telegram-web-app.js");
    else if (maxLaunch) loadLocalSDK("max-web-app.js");
  }
  window.addEventListener("load", attach, { once: true });
})();
