/* =========================================================
   MAHAR MAUNG — SITE SCRIPT
   ---------------------------------------------------------
   All content (texts, contact channels, mascot, league logos,
   odds guide, FAQ, theme) comes from ONE content object:
     1. window.DEFAULT_CONTENT  (content.default.js)
     2. cached / published content from Firebase
        (content-loader.js → window.SiteContent)
     3. live draft from the Admin Dashboard preview (?preview=1)
   Site.render(content) is idempotent, so the page can be
   re-rendered whenever newer content arrives.
   ========================================================= */

/* ---------- small helpers ---------- */
const escapeHTML = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* allows only a tiny set of formatting tags in admin-edited text:
   <br>, <b>, <strong>, <em>, <i>, <span class="hl">, <a href="https://…"> */
function safeHTML(s) {
  return escapeHTML(s)
    .replace(/&lt;br\s*\/?&gt;/gi, "<br />")
    .replace(/&lt;(\/?)(b|strong|em|i)&gt;/gi, "<$1$2>")
    .replace(/&lt;span class=(?:&quot;|&#39;)hl(?:&quot;|&#39;)&gt;/gi, '<span class="hl">')
    .replace(/&lt;\/span&gt;/gi, "</span>")
    .replace(/&lt;a href=&quot;(.*?)&quot;&gt;/gi, (m, url) => {
      const raw = url.replace(/&amp;/g, "&");
      return /^(https?:|tg:|line:|mailto:|tel:)/i.test(raw) ? `<a href="${url}" target="_blank" rel="noopener noreferrer">` : "";
    })
    .replace(/&lt;\/a&gt;/gi, "</a>")
    // Editor-escaped characters stay text, even when they resemble allowed markup.
    .replace(/&amp;(amp|lt|gt|quot);/g, "&$1;");
}

/* Validate admin-edited image sources. */
const safeSrc = (u) => {
  const s = String(u || "").trim();
  return /^(https?:|data:image\/|blob:)/i.test(s) || /^[\w./-]+$/.test(s) ? s : "";
};

/* site name shown next to the logo: explicit brand.name, else the part of the
   tab title before " – " / " — " / " - " (e.g. "Mahar Maung – Contact" → "Mahar Maung") */
const brandName = (b) => String((b && (b.name || (b.siteTitle || "").split(/\s+[–—-]\s+/)[0])) || "").trim();

/* site state */
const S = {
  content: null,
  lang: localStorage.getItem("mm-lang") || "en",
  json: "", // last rendered JSON (to skip identical re-renders)
};

/* =========================================================
   SHARED SHEET (modal on desktop / bottom sheet on mobile)
   Used by the contact channel picker AND the odds guide
   examples. Handles: open/close, backdrop + ✕ click, Escape,
   focus trap, background scroll lock, swipe-down on mobile.
   Markup: .mm-modal > .mm-modal-backdrop + .mm-modal-panel
   ========================================================= */
const mqSheetMobile = window.matchMedia("(max-width: 767px)");
let sheetLocks = 0;

function createSheet(modal) {
  const panel = modal.querySelector(".mm-modal-panel");
  const backdrop = modal.querySelector(".mm-modal-backdrop");
  const closeBtn = modal.querySelector(".mm-modal-close");
  const scroller = modal.querySelector(".mm-modal-list");
  let lastTrigger = null;

  const isOpen = () => modal.classList.contains("is-open");

  function lockScroll() {
    if (sheetLocks++ > 0) return;
    const sbw = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (sbw > 0) document.body.style.paddingRight = sbw + "px"; // avoid layout jump
  }
  function unlockScroll() {
    if (--sheetLocks > 0) return;
    sheetLocks = 0;
    document.body.style.overflow = "";
    document.body.style.paddingRight = "";
  }

  function open(trigger) {
    lastTrigger = trigger || document.activeElement;
    if (scroller) scroller.scrollTop = 0;
    if (isOpen()) return;
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    lockScroll();
    setTimeout(() => closeBtn && closeBtn.focus({ preventScroll: true }), 50);
  }

  function close() {
    if (!isOpen()) return;
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    unlockScroll();
    if (lastTrigger && lastTrigger.focus) lastTrigger.focus({ preventScroll: true });
  }

  modal.querySelectorAll("[data-mm-close]").forEach((el) => el.addEventListener("click", close));

  document.addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      // keep keyboard focus inside the dialog
      const items = panel.querySelectorAll("a[href], button");
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  /* swipe down to close (mobile bottom sheet) */
  let startY = 0, dy = 0, startT = 0, dragging = false;

  panel.addEventListener("touchstart", (e) => {
    if (!mqSheetMobile.matches || !isOpen()) return;
    // inside the scroll area, only drag when it is scrolled to the top
    if (scroller && e.target.closest(".mm-modal-list") && scroller.scrollTop > 0) return;
    dragging = true;
    startY = e.touches[0].clientY;
    startT = Date.now();
    dy = 0;
    panel.style.transition = "none";
  }, { passive: true });

  panel.addEventListener("touchmove", (e) => {
    if (!dragging) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    panel.style.transform = `translateY(${dy}px)`;
    backdrop.style.opacity = String(Math.max(0.25, 1 - dy / 400));
  }, { passive: true });

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    const velocity = dy / Math.max(1, Date.now() - startT); // px per ms
    panel.style.transition = "";
    panel.style.transform = "";
    backdrop.style.opacity = "";
    if (dy > 110 || (dy > 40 && velocity > 0.5)) close();
  }
  panel.addEventListener("touchend", endDrag);
  panel.addEventListener("touchcancel", endDrag);

  return { open, close, isOpen };
}

/* =========================================================
   CONTACT CHANNEL MODAL / BOTTOM SHEET
   Data: content.contact = { platforms, channels, modal }
   ========================================================= */
const ContactModal = (() => {
  const modal = document.getElementById("mmModal");
  if (!modal) return { render() {}, setLang() {} };

  const sheet = createSheet(modal);
  const iconEl = document.getElementById("mmModalIcon");
  const titleGold = modal.querySelector(".mm-modal-title-gold");
  const titleRest = modal.querySelector(".mm-modal-title-rest");
  const listEl = document.getElementById("mmModalList");
  const footerEl = document.getElementById("mmModalFooter");
  const closeBtn = modal.querySelector(".mm-modal-close");

  let data = { platforms: {}, channels: {}, modal: {} };
  let current = null; // platform key currently shown

  const t = () => data.modal[S.lang] || data.modal.en || {};
  const action = (platform) => window.ContactSettings.platformAction(data.platforms[platform], data.channels[platform], platform);

  /* ---------- main buttons: badge / direct link / modal ---------- */
  function setupButtons() {
    document.querySelectorAll(".cbtn[data-contact]").forEach((btn) => {
      // "messenger" kept as an alias for older markup
      const platform = btn.dataset.contact === "messenger" ? "facebook" : btn.dataset.contact;
      const { available, mode, visible } = action(platform);
      const meta = data.platforms[platform] || {};
      btn.dataset.platform = platform;
      btn.querySelector(".mm-multi-badge")?.remove();
      btn.style.display = "";

      const icon = btn.querySelector(".cbtn__icon");
      if (icon) icon.src = safeSrc(meta.icon) || window.ContactSettings.platforms[platform]?.icon || icon.src;
      const name = btn.querySelector("strong");
      if (name) name.textContent = meta.name || window.ContactSettings.platforms[platform]?.name || platform;

      btn.removeAttribute("aria-haspopup");
      delete btn.dataset.multi;
      if (!visible) {
        btn.style.display = "none";
        btn.removeAttribute("href");
        return;
      }

      if (mode === "direct") {
        btn.href = window.ContactSettings.channelUrl(available[0].url, platform);
        btn.target = "_blank";
        btn.rel = "noopener noreferrer";
        return;
      }

      // multiple channels → open picker
      btn.href = "#";
      btn.removeAttribute("target");
      btn.removeAttribute("rel");
      btn.setAttribute("aria-haspopup", "dialog");
      btn.dataset.multi = "true";

      const badge = document.createElement("em");
      badge.className = "mm-multi-badge";
      badge.textContent = t().badge || "";
      btn.insertBefore(badge, btn.querySelector(".arrow"));
    });
  }

  /* ---------- render modal content ---------- */
  function renderModal() {
    if (!current) return;
    const meta = data.platforms[current] || {};
    const txt = t();

    iconEl.src = safeSrc(meta.icon);
    iconEl.alt = meta.name || "";
    titleGold.textContent = (txt.titleGold || "").replace("{p}", meta.name || "");
    titleRest.textContent = (txt.titleRest || "").replace("{p}", meta.name || "");
    footerEl.textContent = txt.footer || "";
    closeBtn.setAttribute("aria-label", txt.close || "Close");

    listEl.innerHTML = "";
    action(current).available.forEach((ch) => {
      const a = document.createElement("a");
      a.className = "mm-modal-card";
      a.href = window.ContactSettings.channelUrl(ch.url, current);
      a.target = "_blank";
      a.rel = "noopener noreferrer";

      const img = document.createElement("img");
      img.className = "mm-modal-card-icon";
      img.src = safeSrc(meta.icon);
      img.alt = "";

      const body = document.createElement("span");
      body.className = "mm-modal-card-body";

      const title = document.createElement("strong");
      title.className = "mm-modal-card-title";
      title.textContent = (S.lang === "my" && ch.title_my) || ch.title_en;

      const status = document.createElement("em");
      status.className = "mm-modal-status";
      status.textContent = (txt.status && txt.status[ch.status]) || ch.status || "Active";

      const arrow = document.createElement("i");
      arrow.className = "mm-modal-arrow";
      arrow.setAttribute("aria-hidden", "true");
      // external-link icon (opens in new tab)
      arrow.innerHTML =
        '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>';

      body.append(title, status);
      a.append(img, body, arrow);
      a.addEventListener("click", () => setTimeout(sheet.close, 150));
      listEl.appendChild(a);
    });
  }

  function open(platform, trigger) {
    const { visible, mode } = action(platform);
    if (!visible || mode !== "picker") return;
    current = platform;
    renderModal();
    sheet.open(trigger);
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest('.cbtn[data-multi="true"]');
    if (!btn) return;
    e.preventDefault();
    open(btn.dataset.platform, btn);
  });

  return {
    render(contact) {
      data = contact || data;
      setupButtons();
      if (sheet.isOpen()) {
        const { visible, mode } = action(current);
        if (visible && mode === "picker") renderModal();
        else sheet.close();
      }
    },
    setLang() {
      document.querySelectorAll(".mm-multi-badge").forEach((b) => (b.textContent = t().badge || ""));
      if (sheet.isOpen()) renderModal();
    },
    open,
    close: sheet.close,
  };
})();

/* public helper kept from earlier versions */
function setContactModalLang(lang) {
  S.lang = lang;
  ContactModal.setLang();
}
window.setContactModalLang = setContactModalLang;

/* =========================================================
   MYANMAR ODDS GUIDE — 4 "live match odds ticket" cards
   Data: content.oddsGuide = { currencies, ui, cards }
   ========================================================= */
const OddsGuide = (() => {
  const grid = document.getElementById("oddsGrid");
  const modal = document.getElementById("ogModal");
  if (!grid || !modal) return { render() {}, setLang() {} };

  const sheet = createSheet(modal);
  const numEl = document.getElementById("ogModalNum");
  const titleGold = modal.querySelector(".mm-modal-title-gold");
  const titleRest = modal.querySelector(".mm-modal-title-rest");
  const bodyEl = document.getElementById("ogModalBody");
  const footerEl = document.getElementById("ogModalFooter");
  const closeBtn = modal.querySelector(".mm-modal-close");

  let data = { currencies: [], ui: {}, cards: [] };
  let currentCard = null;
  let currencyCode = localStorage.getItem("mm-og-cur") || "";

  const e = escapeHTML;
  const ui = () => data.ui[S.lang] || data.ui.en || {};
  const text = (card) => card[S.lang] || card.en || {};
  const currency = () =>
    data.currencies.find((c) => c.code === currencyCode) || data.currencies[0] || { stake: 0, format: "{n}" };

  /* money → "+10,000 Ks" / "−฿500" / "+RM 50" */
  function money(amount, withSign) {
    const cur = currency();
    const n = Math.abs(Math.round(amount)).toLocaleString("en-US");
    const sign = withSign ? (amount > 0 ? "+" : amount < 0 ? "−" : "±") : "";
    return sign + String(cur.format || "{n}").replace("{n}", n);
  }

  /* ---------- mini ticket widgets (pure HTML/CSS) ---------- */
  const TICKETS = {
    handicap: (d, tk) => `
      <div class="og-ticket-body">
        <div class="og-match">
          <b>${e(d.home)}</b><i class="og-crest og-crest--red" aria-hidden="true"></i>
          <span class="og-vs">vs</span>
          <i class="og-crest og-crest--blue" aria-hidden="true"></i><b>${e(d.away)}</b>
        </div>
        <span class="og-pill og-pill--gold">${e(d.line)}<small>${e(tk.pillTag)}</small></span>
        <p class="og-caption">${e(tk.caption)}</p>
      </div>`,

    overunder: (d, tk) => `
      <div class="og-ticket-body">
        <span class="og-pill og-pill--outline">${e(tk.lineLabel)} <b>${e(d.line)}</b> <em>${e(d.price)}</em></span>
        <div class="og-choices">
          <div class="og-choice og-choice--green"><strong>▲ ${e(tk.over)}</strong><small>${e(tk.overSub)}</small></div>
          <div class="og-choice og-choice--red"><strong>▼ ${e(tk.under)}</strong><small>${e(tk.underSub)}</small></div>
        </div>
      </div>`,

    maung: (d, tk) => `
      <ul class="og-slip">
        ${(d.picks || [])
          .map(([team, price]) => `<li><i class="og-check" aria-hidden="true">✓</i><span>${e(team)}</span><em>${e(price)}</em></li>`)
          .join("")}
      </ul>
      <div class="og-slip-foot"><span class="og-pill og-pill--gold og-pill--sm">${e(tk.multiplier)} ${e(d.multi)}</span></div>`,

    parity: (d, tk) => `
      <div class="og-ticket-body">
        <p class="og-score"><small>${e(tk.scoreLabel)}</small><strong>${e(tk.score)}</strong></p>
        <div class="og-choices">
          <div class="og-choice og-choice--green is-active"><strong>✓ ${e(tk.odd)}</strong><small>(1, 3, 5)</small></div>
          <div class="og-choice og-choice--muted"><strong>${e(tk.even)}</strong><small>(0, 2, 4)</small></div>
        </div>
      </div>`,
  };

  /* ---------- cards ---------- */
  function renderCards() {
    grid.innerHTML = data.cards
      .filter((card) => card.enabled !== false && TICKETS[card.type])
      .map((card) => {
        const tx = text(card);
        const tk = tx.ticket || {};
        return `
        <article class="og-card">
          <span class="og-num">${e(card.num)}</span>
          <h3 class="og-title">${e(tx.title)}</h3>
          <div class="og-ticket" aria-hidden="true">
            <div class="og-ticket-head">${e(tk.label)}</div>
            ${TICKETS[card.type](card.ticket || {}, tk)}
          </div>
          <p class="og-desc">${e(tx.desc)}</p>
          <button type="button" class="og-link" data-og-card="${e(card.id)}" aria-haspopup="dialog">
            ${e(ui().viewExample)} <i aria-hidden="true">→</i>
          </button>
        </article>`;
      })
      .join("");
  }

  /* ---------- example sheet ---------- */
  function renderExample() {
    const card = data.cards.find((c) => c.id === currentCard);
    if (!card || card.enabled === false) {
      sheet.close();
      return;
    }
    const tx = text(card);
    const ex = tx.example || { rows: [] };
    const u = ui();
    const stake = Number(currency().stake) || 0;

    numEl.textContent = card.num;
    titleGold.textContent = tx.title || "";
    titleRest.textContent = u.exampleSuffix || "";
    footerEl.textContent = u.footer || "";
    closeBtn.setAttribute("aria-label", u.close || "Close");

    const active = currency().code;
    const chips = data.currencies
      .map(
        (c) =>
          `<button type="button" class="og-cur${c.code === active ? " is-active" : ""}" data-og-cur="${e(c.code)}" aria-pressed="${c.code === active}">${e(c.label)}</button>`
      )
      .join("");

    const rows = (ex.rows || [])
      .map((r) => {
        const amt = stake * (Number(r.factor) || 0);
        const cls = amt > 0 ? "win" : amt < 0 ? "lose" : "push";
        return `
          <div class="og-ex-row">
            <span>${e(r.when)}</span>
            <strong class="og-amt og-amt--${cls}">${e(money(amt, true))}</strong>
          </div>`;
      })
      .join("");

    bodyEl.innerHTML = `
      <div class="og-ex-top">
        <span class="og-ex-label">${e(u.currency)}</span>
        <div class="og-cur-group" role="group" aria-label="${e(u.currency)}">${chips}</div>
      </div>
      <p class="og-ex-setup">${safeHTML(ex.setup || "").replace("{stake}", e(money(stake, false)))}</p>
      <div class="og-ex-table">
        <div class="og-ex-row og-ex-row--head"><span>${e(u.resultHead)}</span><span>${e(u.amountHead)}</span></div>
        ${rows}
      </div>
      <p class="og-ex-note">${safeHTML(ex.note || "")}</p>`;
  }

  function openExample(id, trigger) {
    if (!data.cards.some((card) => card.id === id && card.enabled !== false)) return;
    currentCard = id;
    renderExample();
    sheet.open(trigger);
  }

  /* ---------- events ---------- */
  grid.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-og-card]");
    if (btn) openExample(btn.dataset.ogCard, btn);
  });

  bodyEl.addEventListener("click", (ev) => {
    const chip = ev.target.closest("[data-og-cur]");
    if (!chip) return;
    currencyCode = chip.dataset.ogCur;
    localStorage.setItem("mm-og-cur", currencyCode);
    renderExample();
    bodyEl.querySelector(`[data-og-cur="${CSS.escape(currencyCode)}"]`)?.focus();
  });

  return {
    render(og) {
      data = og || data;
      renderCards();
      if (sheet.isOpen()) renderExample();
    },
    setLang() {
      renderCards();
      if (sheet.isOpen()) renderExample();
    },
    open: openExample,
    close: sheet.close,
  };
})();

function setOddsGuideLang(lang) {
  S.lang = lang;
  OddsGuide.setLang();
}
window.setOddsGuideLang = setOddsGuideLang;

/* =========================================================
   ACCORDION (vanilla port of shadcn / React Aria Accordion)
   Markup: .acc > .acc-item[data-acc-id] > .acc-trigger + .acc-panel
     data-default-expanded="id1,id2" → open on load (defaultExpandedKeys)
     data-allow-multiple             → several items open at once
                                       (allowsMultipleExpanded)
   Keyboard: Enter/Space toggle · ↑ ↓ move · Home / End jump
   ========================================================= */
function initAccordion(root) {
  const items = [...root.querySelectorAll(".acc-item")];
  const triggers = items.map((it) => it.querySelector(".acc-trigger"));
  const allowMultiple = root.hasAttribute("data-allow-multiple");
  const defaults = (root.dataset.defaultExpanded || "").split(",").map((s) => s.trim()).filter(Boolean);
  const uid = root.id || "acc";

  function setOpen(item, open) {
    const trigger = item.querySelector(".acc-trigger");
    const panel = item.querySelector(".acc-panel");
    item.classList.toggle("is-open", open);
    trigger.setAttribute("aria-expanded", String(open));
    panel.inert = !open; // closed content is skipped by Tab and screen readers
  }

  items.forEach((item, i) => {
    const key = item.dataset.accId || String(i);
    const trigger = triggers[i];
    const panel = item.querySelector(".acc-panel");
    trigger.id = `${uid}-${key}-trigger`;
    panel.id = `${uid}-${key}-panel`;
    trigger.setAttribute("aria-controls", panel.id);
    panel.setAttribute("aria-labelledby", trigger.id);
    setOpen(item, defaults.includes(key));

    trigger.addEventListener("click", () => {
      const willOpen = !item.classList.contains("is-open");
      if (willOpen && !allowMultiple) items.forEach((other) => other !== item && setOpen(other, false));
      setOpen(item, willOpen);
    });

    trigger.addEventListener("keydown", (e) => {
      const map = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: triggers.length - 1 };
      if (!(e.key in map)) return;
      e.preventDefault();
      triggers[(map[e.key] + triggers.length) % triggers.length].focus();
    });
  });
}

/* FAQ is built from content.faq; texts are registered as i18n keys
   ("faq.item.<id>.q / .a") so the EN/MY toggle updates them in place. */
function renderFAQ(faq, dicts) {
  const root = document.getElementById("faqAccordion");
  if (!root || !faq) return;
  const chevron = '<svg class="acc-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>';
  const items = (faq.items || []).filter((it) => it.enabled !== false && it.id);

  items.forEach((it) => {
    for (const l of Object.keys(dicts)) {
      dicts[l][`faq.item.${it.id}.q`] = escapeHTML((it.q && (it.q[l] || it.q.en)) || "");
      const locale = it.a?.[l] ? l : "en";
      const answer = it.a?.[locale] || "";
      dicts[l][`faq.item.${it.id}.a`] = it.plainAnswers?.[locale]
        ? escapeHTML(answer).replace(/\r?\n/g, "<br />") : safeHTML(answer);
    }
  });

  root.dataset.defaultExpanded = faq.defaultExpanded || "";
  root.toggleAttribute("data-allow-multiple", !!faq.allowMultiple);
  root.innerHTML = items
    .map((it) => {
      const id = escapeHTML(it.id);
      return `
      <div class="acc-item" data-acc-id="${id}">
        <h3 class="acc-heading">
          <button type="button" class="acc-trigger">
            <span data-i18n="faq.item.${id}.q"></span>${chevron}
          </button>
        </h3>
        <div class="acc-panel" role="region">
          <div class="acc-panel-inner"><p data-i18n="faq.item.${id}.a"></p></div>
        </div>
      </div>`;
    })
    .join("");
  initAccordion(root);
}

/* =========================================================
   INFINITE LOGO TICKER (draggable)
   • Configurable auto-scroll direction, hover pause and wrapping.
   • Users can drag (mouse / touch) or swipe sideways on a
     trackpad; the logos follow, then glide back to auto speed.
   Driven by requestAnimationFrame instead of CSS keyframes.
   ========================================================= */
const Ticker = (() => {
  const ticker = document.querySelector(".ticker");
  if (!ticker) return { setup() {}, render() {} };
  const band = ticker.closest(".league-band");
  const track = ticker.querySelector(".ticker__track");
  const original = track.querySelector(".ticker__group");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let settings = { speedPxPerSec: 60, direction: "left", pauseOnHover: true, infiniteLoop: true };
  let logosKey = "";
  let hovered = false;
  let groupW = 0;     // width of one logo group (loop length)
  let offset = 0;     // current translateX (always within -groupW..0)
  let velocity = 0;   // current speed in px/s (negative = moving left)
  let dragging = false;
  let lastX = 0, lastT = 0, dragV = 0;
  let prevFrame = 0;

  const autoSpeed = () => (settings.direction === "right" ? 1 : -1) * settings.speedPxPerSec;
  const paused = () => reduceMotion.matches || (settings.pauseOnHover && hovered);
  const finiteDistance = () => Math.max(0, groupW - ticker.clientWidth);

  /* clone the group until the track overflows the visible area */
  function setup(reset = false) {
    track.querySelectorAll(".ticker__group[aria-hidden]").forEach((g) => g.remove());
    groupW = original.getBoundingClientRect().width;
    if (reset) offset = settings.direction === "right" && !settings.infiniteLoop ? -finiteDistance() : 0;
    const copies = settings.infiniteLoop && groupW ? Math.ceil(ticker.clientWidth / groupW) + 1 : 0;
    for (let i = 0; i < copies; i++) {
      const clone = original.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      clone.querySelectorAll("img").forEach((img) => (img.alt = ""));
      track.appendChild(clone);
    }
    wrap();
    paint();
  }

  function render(content) {
    const next = window.LeagueTickerSettings.read(content);
    const layoutChanged = settings.direction !== next.direction || settings.infiniteLoop !== next.infiniteLoop;
    const speedChanged = settings.speedPxPerSec !== next.speedPxPerSec;
    settings = next;
    if (!dragging && (layoutChanged || speedChanged)) velocity = paused() ? 0 : autoSpeed();
    ticker.dataset.loop = String(next.infiniteLoop);
    const logos = next.logos.filter((item) => item.visible && safeSrc(item.imageUrl));
    const key = JSON.stringify(logos.map((item) => [item.imageUrl, item.name]));
    if (key === logosKey) {
      if (layoutChanged) setup(true);
      return;
    }

    logosKey = key;
    band.hidden = !logos.length;
    const images = logos.map((item) => {
      const img = document.createElement("img");
      img.className = "league";
      img.alt = item.name;
      img.draggable = false;
      img.src = safeSrc(item.imageUrl);
      return img;
    });
    original.replaceChildren(...images);
    setup(layoutChanged);
    Promise.all(images.map((img) => img.decode().catch(() => {}))).then(() => {
      if (logosKey !== key || images.some((img) => !original.contains(img))) return;
      // The rightward one-pass animation starts at the end once image widths are known.
      setup(!settings.infiniteLoop && settings.direction === "right");
    });
  }

  function wrap() {
    if (!groupW) { offset = 0; return; }
    if (!settings.infiniteLoop) {
      offset = Math.max(-finiteDistance(), Math.min(0, offset));
      return;
    }
    offset = offset % groupW;
    if (offset > 0) offset -= groupW;
  }
  const paint = () => (track.style.transform = `translate3d(${offset}px,0,0)`);

  /* animation loop */
  function frame(now) {
    const dt = Math.min(0.05, (now - (prevFrame || now)) / 1000); // cap after tab switch
    prevFrame = now;
    if (!dragging && groupW) {
      // ease current velocity back to the auto speed (momentum after a drag)
      if (paused()) velocity = 0;
      else velocity += (autoSpeed() - velocity) * (1 - Math.exp(-dt * 2.5));
      offset += velocity * dt;
      wrap();
      paint();
    }
    requestAnimationFrame(frame);
  }

  ticker.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") hovered = true; });
  ticker.addEventListener("pointerleave", () => { hovered = false; });

  /* drag with mouse / pen / touch */
  ticker.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragging = true;
    lastX = e.clientX;
    lastT = performance.now();
    dragV = 0;
    ticker.classList.add("is-dragging");
    ticker.setPointerCapture(e.pointerId);
  });

  ticker.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const now = performance.now();
    const dx = e.clientX - lastX;
    const dt = Math.max(1, now - lastT) / 1000;
    dragV = dragV * 0.6 + (dx / dt) * 0.4; // smoothed drag speed for momentum
    lastX = e.clientX;
    lastT = now;
    offset += dx;
    wrap();
    paint();
  });

  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    ticker.classList.remove("is-dragging");
    if (ticker.hasPointerCapture?.(e.pointerId)) ticker.releasePointerCapture(e.pointerId);
    // fling: carry the release speed, then ease back to auto
    const idle = performance.now() - lastT > 80;
    velocity = idle ? 0 : Math.max(-2500, Math.min(2500, dragV));
  }
  ticker.addEventListener("pointerup", endDrag);
  ticker.addEventListener("pointercancel", endDrag);

  /* horizontal trackpad swipe / shift + mouse wheel */
  ticker.addEventListener("wheel", (e) => {
    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!dx) return; // vertical wheel → let the page scroll normally
    e.preventDefault();
    offset -= dx;
    velocity = 0;
    wrap();
    paint();
  }, { passive: false });

  // stop the browser's native image-drag ghost
  ticker.addEventListener("dragstart", (e) => e.preventDefault());

  velocity = autoSpeed();
  requestAnimationFrame(frame);

  let resizeT;
  window.addEventListener("resize", () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(setup, 200);
  });
  window.addEventListener("load", () => setup());

  return { setup, render };
})();

/* =========================================================
   LANGUAGE
   ========================================================= */
function setLang(lang) {
  const dicts = (S.content && S.content.i18n) || {};
  if (!dicts[lang]) lang = "en";
  S.lang = lang;
  const dict = dicts[lang] || {};
  const fallback = dicts.en || {};
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    const v = dict[key] !== undefined && dict[key] !== "" ? dict[key] : fallback[key];
    if (key === "hero.title") {
      const english = el.querySelector(".hero__title-en");
      const myanmar = el.querySelector(".hero__title-my");
      if (english && myanmar) {
        english.innerHTML = 'Get in touch with <span class="hl">Mahar Maung</span>';
        myanmar.innerHTML = '<span class="hl">မဟာမောင်</span>နှင့် ဆက်သွယ်ပါ';
        return;
      }
    }
    // FAQ keys are pre-sanitised in renderFAQ; other texts allow a few tags
    if (v !== undefined) el.innerHTML = key.startsWith("faq.item.") ? v : safeHTML(v);
  });
  document.querySelectorAll("#langOptions [data-lang]").forEach((option) =>
    option.setAttribute("aria-checked", String(option.dataset.lang === lang))
  );
  ContactModal.setLang();
  OddsGuide.setLang();
  localStorage.setItem("mm-lang", lang);
}
const langToggle = document.getElementById("langToggle");
const langOptions = document.getElementById("langOptions");
langToggle.addEventListener("click", () => {
  const open = langToggle.getAttribute("aria-expanded") !== "true";
  langToggle.setAttribute("aria-expanded", String(open));
  langOptions.hidden = !open;
});
langOptions.addEventListener("click", (event) => {
  const option = event.target.closest("[data-lang]");
  if (!option) return;
  setLang(option.dataset.lang);
  langOptions.hidden = true;
  langToggle.setAttribute("aria-expanded", "false");
  langToggle.focus();
});
document.addEventListener("pointerdown", (event) => {
  if (!document.getElementById("langMenu").contains(event.target)) {
    langOptions.hidden = true;
    langToggle.setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !langOptions.hidden) {
    langOptions.hidden = true;
    langToggle.setAttribute("aria-expanded", "false");
    langToggle.focus();
  }
});

function scrollPreviewTo(element, { center = false } = {}) {
  if (!element) return;
  const rect = element.getBoundingClientRect();
  const viewportHeight = document.documentElement.clientHeight;
  const offset = center ? (viewportHeight - rect.height) / 2 : 0;
  // scrollIntoView can also scroll the dashboard that contains this iframe.
  window.scrollTo({
    top: window.scrollY + rect.top - offset,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}

/* =========================================================
   EDIT HIGHLIGHT (Admin preview only)
   Draws a dashed amber box + "✏️ Editing: …" tag around every
   element whose data-i18n starts with the given prefix.
   It is an overlay, so the page's own styles are untouched.
   ========================================================= */
const EditHighlight = (() => {
  let state = null; // { prefix, label }
  let box = null;
  let raf = 0;

  function targets() {
    if (!state || !state.prefix) return [];
    const selectors = { "contact-buttons": ".contact-buttons .cbtn", mascot: ".hero__visual .stage", "league-ticker": ".league-band", "odds-guide": "#oddsGrid", "faq-editor": "#faq > .container" };
    const selector = selectors[state.prefix] || `[data-i18n^="${CSS.escape(state.prefix)}."]`;
    return [...document.querySelectorAll(selector)].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }

  function draw() {
    raf = 0;
    const els = targets();
    if (!els.length) {
      if (box) box.hidden = true;
      return;
    }
    if (!box) {
      box = document.createElement("div");
      box.className = "mm-edit-box";
      box.innerHTML = '<span class="mm-edit-tag"></span>';
      document.body.appendChild(box);
    }
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    els.forEach((el) => {
      const x = el.getBoundingClientRect();
      l = Math.min(l, x.left); t = Math.min(t, x.top); r = Math.max(r, x.right); b = Math.max(b, x.bottom);
    });
    const pad = 8;
    if (state.prefix === "league-ticker") { l += pad * 2; r -= pad * 2; }
    // fixed positioning → follows sticky elements (nav) and scrolling
    Object.assign(box.style, { left: l - pad + "px", top: t - pad + "px", width: r - l + pad * 2 + "px", height: b - t + pad * 2 + "px" });
    box.classList.toggle("editing-highlight-contact", state.prefix === "contact-buttons");
    box.querySelector(".mm-edit-tag").textContent = "✏️ " + (state.label || "Editing");
    box.hidden = false;
  }
  const schedule = () => raf || (raf = requestAnimationFrame(draw));
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);

  return {
    set(next) {
      state = next && next.prefix ? next : null;
      if (!state) {
        if (box) box.hidden = true;
        return;
      }
      if (next.scroll) scrollPreviewTo(targets()[0], { center: true });
      schedule();
    },
    refresh: schedule, // after re-renders (texts may change size)
  };
})();

/* =========================================================
   SITE RENDER — applies one content object to the page
   ========================================================= */
const Site = {
  render(content) {
    if (!content) return;
    const json = JSON.stringify(content);
    if (json === S.json) return; // nothing changed
    S.json = json;
    // work on a copy so FAQ keys added to i18n never leak back into the source
    const c = JSON.parse(json);
    S.content = c;

    /* theme colours → CSS variables */
    const theme = c.theme || {};
    for (const k of ["bg", "brown", "copper", "gold", "cream"]) {
      if (/^#[0-9a-f]{3,8}$/i.test(theme[k] || "")) document.documentElement.style.setProperty(`--${k}`, theme[k]);
    }

    /* brand: logo (size / shape / alignment / title / alt), tab title, favicon */
    const brand = c.brand || {};
    const logoLink = document.querySelector(".logo");
    const logo = document.querySelector(".logo__img");
    const logoTitle = document.querySelector(".logo__title");
    const siteName = brandName(brand);
    if (logo) {
      const src = safeSrc(brand.logo);
      if (src) logo.src = src;
      logo.hidden = brand.logo === ""; // removed in the Admin → text-only brand
      logo.alt = brand.logoAlt || siteName || "Logo";
    }
    if (logoLink) {
      const size = Math.min(160, Math.max(16, Number(brand.logoSize) || 72));
      const shape = ["round", "square", "original"].includes(brand.logoShape) ? brand.logoShape : "round";
      logoLink.style.setProperty("--logo-size", size + "px");
      logoLink.style.setProperty("--logo-radius", shape === "round" ? "50%" : shape === "square" ? "4px" : "0");
      logoLink.classList.toggle("logo--original", shape === "original");
      if (siteName) logoLink.setAttribute("aria-label", `${siteName} home`);
    }
    if (logoTitle) {
      logoTitle.textContent = siteName;
      logoTitle.hidden = !(brand.showTitle || brand.logo === "") || !siteName;
    }
    document.querySelector(".nav")?.classList.toggle("nav--logo-center", brand.logoAlign === "center");
    if (brand.siteTitle) document.title = brand.siteTitle;
    {
      let link = document.querySelector('link[rel="icon"]');
      if (safeSrc(brand.favicon)) {
        if (!link) {
          link = document.createElement("link");
          link.rel = "icon";
          document.head.appendChild(link);
        }
        link.href = safeSrc(brand.favicon);
      } else if (link) {
        link.remove(); // favicon removed in the Admin
      }
    }

    /* mascot */
    const m = c.mascot || {};
    const visual = document.querySelector(".hero__visual");
    if (visual) {
      const image = visual.querySelector(".mascot");
      const source = visual.querySelector("picture source");
      const primary = safeSrc(m.imageUrl ?? m.png);
      const webp = safeSrc(m.webp);
      visual.hidden = m.visible === false || (!primary && !webp);
      image.alt = m.altText ?? m.alt ?? "";
      // Apply the source first so the browser can prefer WebP.
      if (webp) source.srcset = webp;
      else source.removeAttribute("srcset");
      if (primary) image.src = primary;
      else image.removeAttribute("src");
      const scale = Math.min(120, Math.max(80, Number(m.scale) || 100));
      visual.style.setProperty("--mascot-scale", scale / 100);
      visual.dataset.frame = m.frame === "none" ? "none" : "gold";
      const legacyMotion = m.animate === false ? "none" : "sway";
      visual.dataset.motion = ["sway", "bob", "none"].includes(m.animation) ? m.animation : legacyMotion;
      visual.dataset.speed = ["slow", "fast"].includes(m.speed) ? m.speed : "normal";
      visual.querySelectorAll("[data-mascot-card]").forEach((card) => {
        card.hidden = m.floatingCards?.[card.dataset.mascotCard]?.visible === false;
      });
    }

    /* sections */
    ContactModal.render(c.contact);
    Ticker.render(c);
    OddsGuide.render(window.OddsGuideSettings.forSite(c));
    renderFAQ(c.faq, c.i18n || {});
    setLang(S.lang);
    EditHighlight.refresh();
  },
};
window.Site = Site;

/* =========================================================
   NAV, YEAR
   ========================================================= */
/* mobile menu */
const navLinks = document.getElementById("navLinks");
document.getElementById("burger").addEventListener("click", () => navLinks.classList.toggle("open"));
navLinks.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => {
  navLinks.classList.remove("open");
  navLinks.querySelectorAll("a").forEach((link) => link.classList.toggle("active", link === a));
}));

/* active nav link on scroll */
const sections = ["home", "contact", "odds-guide", "faq"].map((id) => document.getElementById(id));
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      navLinks.querySelectorAll("a").forEach((a) =>
        a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id)
      );
    });
  },
  { rootMargin: "-45% 0px -50% 0px" }
);
sections.forEach((s) => s && observer.observe(s));

document.getElementById("year").textContent = new Date().getFullYear();

/* =========================================================
   BOOT
   1. render cached / default content immediately (no flash)
   2. fetch the latest published content and re-render if newer
   3. in Admin preview (?preview=1) render drafts sent by the dashboard
   ========================================================= */
(function boot() {
  const SC = window.SiteContent;
  Site.render((SC && SC.initial) || window.DEFAULT_CONTENT);

  if (SC && SC.isPreview) {
    window.addEventListener("message", (e) => {
      if (e.source !== window.parent || e.origin !== location.origin) return;
      if (e.data && e.data.type === "mm-preview" && e.data.content) Site.render(SC.withDefaults(e.data.content));
      if (e.data && e.data.type === "mm-preview-lang") setLang(e.data.lang);
      if (e.data && e.data.type === "mm-preview-highlight") EditHighlight.set(e.data);
      if (e.data && e.data.type === "mm-preview-scroll" && /^#[\w-]+$/.test(e.data.target || "")) {
        scrollPreviewTo(document.querySelector(e.data.target));
      }
    });
    window.parent.postMessage({ type: "mm-preview-ready" }, location.origin);
    return;
  }

  if (SC) SC.fetchLatest().then((latest) => latest && Site.render(latest));
})();
