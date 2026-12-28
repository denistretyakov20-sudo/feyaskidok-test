(function () {
  "use strict";
  const { categories, offers } = window.FEYA_DATA;
  const bridge = window.MessengerBridge;
  const $ = (selector) => document.querySelector(selector);
  const cards = $("#cards");
  const filters = $("#filters");
  const search = $("#search");
  const dialog = $("#offer-dialog");
  const dialogContent = $("#dialog-content");
  const toastEl = $("#toast");

  let category = "all";
  let favoritesOnly = false;
  let toastTimer;
  let currentOffer = null;
  let lastFocused = null;
  let favorites = new Set();

  try {
    const saved = JSON.parse(localStorage.getItem("feya-favorites") || "[]");
    if (Array.isArray(saved)) favorites = new Set(saved.filter(id => offers.some(o => o.id === id)));
  } catch (_) { /* хранилище может быть недоступно */ }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, c => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
    })[c]);
  }
  const find = id => offers.find(o => o.id === id);
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function toast(message) {
    clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.classList.add("visible");
    if (typeof toastEl.showPopover === "function") {
      try {
        if (toastEl.matches(":popover-open")) toastEl.hidePopover();
        toastEl.showPopover();
      } catch (_) { /* обычное отображение */ }
    }
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("visible");
      if (typeof toastEl.hidePopover === "function") {
        try { if (toastEl.matches(":popover-open")) toastEl.hidePopover(); } catch (_) {}
      }
    }, 2400);
  }

  function filteredOffers() {
    const q = search.value.trim().toLocaleLowerCase("ru").replace(/ё/g, "е");
    return offers.filter(o => {
      if (favoritesOnly && !favorites.has(o.id)) return false;
      if (category !== "all" && o.category !== category) return false;
      if (!q) return true;
      const cat = categories.find(c => c.id === o.category);
      const text = [o.shop,o.title,o.description,o.code,o.location,cat ? cat.label : ""].join(" ");
      return text.toLocaleLowerCase("ru").replace(/ё/g, "е").includes(q);
    });
  }

  function render() {
    filters.innerHTML = categories.map(c =>
      '<button class="filter" type="button" data-category="' + c.id + '" aria-pressed="' +
      (!favoritesOnly && category === c.id) + '">' + escapeHTML(c.label) + '</button>'
    ).join("");

    const list = filteredOffers();
    cards.innerHTML = list.map(o => {
      const id = escapeHTML(o.id);
      const fav = favorites.has(o.id);
      return '<article class="card theme-' + escapeHTML(o.theme) + '" id="offer-' + id + '">' +
        '<button class="card-visual" type="button" data-open="' + id + '" aria-label="Подробнее: ' + escapeHTML(o.title) + '">' +
          '<img src="' + escapeHTML(o.image) + '" width="320" height="220" alt="" loading="lazy" decoding="async">' +
          '<span class="discount">' + escapeHTML(o.discount) + '</span>' +
        '</button>' +
        '<button class="favorite" type="button" data-favorite="' + id + '" aria-pressed="' + fav + '" aria-label="' +
          (fav ? 'Убрать из избранного: ' : 'Добавить в избранное: ') + escapeHTML(o.title) + '">' + (fav ? "♥" : "♡") + '</button>' +
        '<div class="card-body">' +
          '<p class="shop">' + escapeHTML(o.shop) + ' · ' + escapeHTML(o.location) + '</p>' +
          '<h3><button type="button" data-open="' + id + '">' + escapeHTML(o.title) + '</button></h3>' +
          '<div class="prices"><span class="price">' + escapeHTML(o.price) + '</span><del class="old-price">' + escapeHTML(o.oldPrice) + '</del></div>' +
          '<button class="code" type="button" data-copy="' + id + '" aria-label="Скопировать промокод ' + escapeHTML(o.code) + '"><span>промокод</span><span>' + escapeHTML(o.code) + '</span></button>' +
          '<div class="card-actions">' +
            '<button class="btn btn-pink" type="button" data-use="' + id + '">ИСПОЛЬЗОВАТЬ</button>' +
            '<button class="btn btn-lime" type="button" data-copy="' + id + '">СКОПИРОВАТЬ</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join("");

    $("#empty").hidden = list.length !== 0;
    $("#favorites-count").textContent = String(favorites.size);
    $("#favorites-toggle").setAttribute("aria-pressed", String(favoritesOnly));
    $("#results-status").textContent = "Показано предложений: " + list.length;
  }

  function scrollToOffers() {
    $("#offers").scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block:"start" });
  }

  function selectCategory(id, scroll) {
    if (!categories.some(c => c.id === id)) return;
    category = id;
    favoritesOnly = false;
    if (scroll) search.value = "";
    render();
    bridge.haptic("selection");
    if (scroll) scrollToOffers();
  }

  async function copyOffer(id) {
    const o = find(id);
    if (!o) return;
    const ok = await bridge.copyText(o.code);
    if (ok) {
      bridge.haptic("success");
      toast("Промокод скопирован");
    } else {
      bridge.haptic("error");
      toast("Не удалось скопировать. Промокод: " + o.code);
    }
  }

  function showDialog() {
    if (!dialog.open) {
      lastFocused = document.activeElement;
      dialog.showModal();
    }
    document.body.classList.add("modal-open");
    bridge.setBack(closeDialog);
  }

  function closeDialog() {
    if (dialog.open) dialog.close();
  }

  function shareURL(id) {
    const url = new URL(location.href);
    url.hash = "";
    url.search = "";
    if (id) url.searchParams.set("startapp", id);
    return url.href;
  }

  async function share(id) {
    const o = find(id);
    const result = await bridge.share({
      title: o ? o.title + " — Фея скидок" : "Фея скидок",
      text: o ? o.shop + ": " + o.title + ". Промокод " + o.code : "Скидки и промокоды от Феи скидок",
      url: shareURL(o ? o.id : null)
    });
    if (result === "copied") toast("Ссылка скопирована");
    if (result === "failed") toast("Не удалось поделиться ссылкой");
  }

  function openOffer(id, use) {
    const o = find(id);
    if (!o) return;
    currentOffer = o.id;
    dialogContent.innerHTML =
      '<div class="detail-visual theme-' + escapeHTML(o.theme) + '"><img src="' + escapeHTML(o.image) + '" width="320" height="220" alt=""></div>' +
      '<div class="detail-meta"><span>' + escapeHTML(o.shop) + '</span><span>' + escapeHTML(o.location) + '</span><span>Демо</span></div>' +
      '<h2 id="dialog-title">' + escapeHTML(o.title) + '</h2>' +
      '<p class="detail-description">' + escapeHTML(o.description) + '</p>' +
      '<div class="detail-code"><div><small>Ваш промокод</small><strong>' + escapeHTML(o.code) + '</strong></div><span>' + escapeHTML(o.discount) + '</span></div>' +
      '<div class="detail-actions">' +
        '<button class="btn btn-pink" type="button" data-use="' + escapeHTML(o.id) + '">ИСПОЛЬЗОВАТЬ</button>' +
        '<button class="btn btn-lime" type="button" data-copy="' + escapeHTML(o.id) + '">СКОПИРОВАТЬ</button>' +
      '</div>' +
      '<div id="usage" class="usage" tabindex="-1"' + (use ? "" : " hidden") + '></div>' +
      '<p class="detail-terms"><strong>Условия:</strong> ' + escapeHTML(o.terms) + '<br>Это демонстрационное предложение. В тестовой версии промокод не действует в реальных магазинах.</p>' +
      '<button class="share-detail" type="button" data-share="' + escapeHTML(o.id) + '">Поделиться предложением</button>';
    showDialog();
    if (use) activateOffer(o);
  }

  function activateOffer(o) {
    if (o.url) {
      bridge.openLink(o.url);
      return;
    }
    const usage = $("#usage");
    usage.innerHTML = "<strong>Как использовать:</strong> " + escapeHTML(o.terms) +
      "<br>Промокод: <strong>" + escapeHTML(o.code) + "</strong>";
    usage.hidden = false;
    usage.focus({ preventScroll:true });
    usage.scrollIntoView({ block:"nearest", behavior:reducedMotion() ? "auto" : "smooth" });
  }

  function openInfo(type) {
    currentOffer = null;
    const cooperation = type === "cooperation";
    dialogContent.innerHTML = '<div class="info"><h2 id="dialog-title">' +
      (cooperation ? "Сотрудничество" : "Контакты") + '</h2>' +
      (cooperation
        ? '<p>Здесь будет информация для магазинов и заведений, которые хотят предложить свои скидки подписчикам «Феи скидок».</p>'
        : '<p>Здесь будут телефон и электронная почта «Феи скидок».</p>') +
      '<p>Сейчас открыта тестовая версия сайта. Контактные данные пока не добавлены.</p>' +
      '<button class="btn btn-lime" type="button" data-close>Понятно</button></div>';
    showDialog();
  }

  function toggleFavorites() {
    favoritesOnly = !favoritesOnly;
    category = "all";
    render();
    bridge.haptic("selection");
  }

  document.addEventListener("click", event => {
    const target = event.target.closest("button, a");
    if (!target) return;
    const d = target.dataset;

    if (d.close !== undefined) { closeDialog(); return; }
    if (d.copy) { copyOffer(d.copy); return; }
    if (d.open) { openOffer(d.open, false); return; }
    if (d.use) {
      const o = find(d.use);
      if (!o) return;
      if (o.url) bridge.openLink(o.url);
      else if (dialog.open && currentOffer === o.id) activateOffer(o);
      else openOffer(o.id, true);
      return;
    }
    if (d.category) {
      const selected = d.category;
      selectCategory(selected, false);
      const replacement = filters.querySelector('[data-category="' + selected + '"]');
      if (replacement) replacement.focus({ preventScroll:true });
      return;
    }
    if (d.filterTo) { selectCategory(d.filterTo, true); return; }
    if (d.favorite) {
      const id = d.favorite;
      if (favorites.has(id)) favorites.delete(id); else favorites.add(id);
      try { localStorage.setItem("feya-favorites", JSON.stringify([...favorites])); } catch (_) {}
      render();
      const replacement = cards.querySelector('[data-favorite="' + id + '"]');
      if (replacement) replacement.focus({ preventScroll:true });
      bridge.haptic("selection");
      return;
    }
    if (d.info) { openInfo(d.info); return; }
    if (d.share) { share(d.share); }
  });

  $("#favorites-toggle").addEventListener("click", toggleFavorites);
  $("#side-favorites").addEventListener("click", () => {
    favoritesOnly = true;
    category = "all";
    search.value = "";
    render();
    scrollToOffers();
  });
  $("#side-share").addEventListener("click", () => share(null));
  $("#reset").addEventListener("click", () => {
    search.value = "";
    selectCategory("all", false);
  });
  search.addEventListener("input", render);

  dialog.addEventListener("close", () => {
    // Не сбрасываем состояние, если диалог уже открыт повторно.
    if (dialog.open) return;
    document.body.classList.remove("modal-open");
    bridge.setBack(null);
    currentOffer = null;
    if (lastFocused && lastFocused.isConnected) lastFocused.focus({ preventScroll:true });
  });
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) closeDialog();
  });

  let handledDeepLink = null;
  function handleDeepLink(id, force) {
    if (!id) return;
    if (!force && handledDeepLink === id) return;
    handledDeepLink = id;
    const o = find(id);
    if (!o) {
      toast("Предложение по этой ссылке не найдено");
      return;
    }
    category = "all";
    favoritesOnly = false;
    search.value = "";
    render();
    const card = document.getElementById("offer-" + id);
    if (card) {
      card.classList.add("highlighted");
      card.scrollIntoView({ behavior:"auto", block:"center" });
    }
    openOffer(id, false);
  }

  render();
  bridge.onChange(id => handleDeepLink(id, false));
  handleDeepLink(bridge.startParam, false);

  window.addEventListener("popstate", () => {
    const id = new URLSearchParams(location.search).get("startapp");
    if (id) handleDeepLink(id, true);
    else closeDialog();
  });
  window.addEventListener("hashchange", () => {
    const id = new URLSearchParams(location.hash.slice(1)).get("startapp");
    if (id) handleDeepLink(id, true);
  });
})();
