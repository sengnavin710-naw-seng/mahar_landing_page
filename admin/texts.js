/* =========================================================
   WEBSITE TEXT EDITOR — admin "Text" section
   ---------------------------------------------------------
   Visual (WYSIWYG) editor for content.i18n.{en,my}. No raw HTML:
     • contenteditable fields + toolbar (Bold, Italic, ✨ Gold Text,
       New Line, Link, Emoji, Undo, Redo)
     • output is normalised to a tiny safe subset before saving:
         <b> <i> <br /> <span class="hl"> <a href="https://…">
       (the public site renders exactly this subset — see safeHTML)
     • groups by key prefix (nav / hero / btn / card / …) as
       accordions; the active group is outlined on the live preview
   Data flows through the normal Save draft / Publish pipeline.
   ========================================================= */
import { h, toast } from "./ui.js";
import { icon } from "./icons.js";

/* ---------- groups & friendly labels ---------- */
const GROUPS = [
  { prefix: "nav", title: "Navigation Menu", pill: "Navigation Menu" },
  { prefix: "hero", title: "Hero (headline & description)", pill: "Hero" },
  { prefix: "btn", title: "Contact Button Labels", pill: "Contact Buttons" },
  { prefix: "card", title: "Floating Cards around the Mascot", pill: "Floating Cards" },
  { prefix: "guide", title: "Myanmar Odds Guide Header", pill: "Odds Guide" },
  { prefix: "faq", title: "FAQ Section", pill: "FAQ" },
  { prefix: "footer", title: "Footer", pill: "Footer" },
  { prefix: "strip", title: "Strip Labels", pill: "Strip", note: "Not currently shown on the site." },
];
const LABELS = {
  "nav.home": "Home link",
  "nav.contact": "Contact link",
  "nav.guide": "Odds Guide link",
  "nav.faq": "FAQ link",
  "hero.title": "Hero Headline / Title",
  "hero.desc": "Hero Description",
  "hero.note": "Note under the buttons",
  "btn.chatOn": "“Chat on” label (Telegram / Facebook)",
  "btn.addOn": "“Add us on” label (LINE)",
  "card.msg1": "Speech bubble message",
  "card.justNow": "Speech bubble time",
  "card.status": "Status card label",
  "card.online": "Online badge",
  "card.reply": "Reply time (big text)",
  "card.members": "Members badge",
  "guide.title": "Section title",
  "guide.sub": "Section subtitle",
  "faq.title": "Section title",
  "footer.rights": "Copyright text",
  "strip.247": "24/7 label",
  "strip.guide": "Guide label",
};
const MULTILINE = new Set(["hero.desc", "guide.sub"]);
const EMOJIS = ["😊", "👍", "🔥", "⚽", "🏆", "💰", "🎉", "✅", "⭐", "💬", "📞", "⏰", "🚀", "💎", "🙏", "❤️", "👉", "📣", "🆕", "🎯", "🇲🇲", "🇹🇭", "🇲🇾", "✨"];

/* ---------- editor state kept across re-renders ---------- */
const UI = {
  active: "hero",
  open: new Set(["hero"]),
  view: localStorage.getItem("mm-txe-view") || "both",
  highlight: localStorage.getItem("mm-txe-hl") !== "0",
};

/* =========================================================
   SANITISE / NORMALISE
   DOM (or HTML string) → clean string with only the allowed tags
   ========================================================= */
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const SAFE_URL = /^(https?:|tg:|line:|mailto:|tel:)/i;

function serialize(node) {
  let out = "";
  node.childNodes.forEach((n) => {
    if (n.nodeType === 3) {
      out += esc(n.nodeValue.replace(/\u00a0/g, " "));
      return;
    }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    const inner = () => serialize(n);
    if (tag === "BR") out += "<br />";
    else if (tag === "B" || tag === "STRONG") out += wrap("<b>", inner(), "</b>");
    else if (tag === "I" || tag === "EM") out += wrap("<i>", inner(), "</i>");
    else if (tag === "SPAN" && n.classList.contains("hl")) out += wrap('<span class="hl">', inner(), "</span>");
    else if (tag === "A" && SAFE_URL.test(n.getAttribute("href") || "")) out += wrap(`<a href="${esc(n.getAttribute("href"))}">`, inner(), "</a>");
    else if (tag === "DIV" || tag === "P") {
      // browsers wrap new lines in <div>/<p> → turn into <br />
      const s = inner();
      out += (out && !out.endsWith("<br />") ? "<br />" : "") + s;
    } else out += inner(); // drop any other tag, keep its text
  });
  return out;
}
const wrap = (open, s, close) => (s.replace(/<br \/>/g, "").trim() === "" && !s.includes("<br />") ? s : open + s + close);

/* final clean string: no trailing breaks, no empty formatting tags */
function normalize(el) {
  return serialize(el)
    .replace(/(<br \/>\s*)+$/, "")
    .replace(/<(b|i)><\/\1>/g, "")
    .replace(/<span class="hl"><\/span>/g, "")
    .trim();
}

/* stored string → safe editor HTML */
function toEditorHTML(str) {
  const doc = new DOMParser().parseFromString(`<body>${str || ""}</body>`, "text/html");
  return serialize(doc.body);
}
const plain = (str) => new DOMParser().parseFromString(`<body>${(str || "").replace(/<br\s*\/?>/gi, " ")}</body>`, "text/html").body.textContent.trim();

/* =========================================================
   RICH COMMANDS
   ========================================================= */
function selectionIn(el) {
  const sel = getSelection();
  return sel.rangeCount && el.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel : null;
}

/* ✨ Gold Text: wrap selection in <span class="hl">, or unwrap if already gold */
function toggleGold(el) {
  const sel = selectionIn(el);
  if (!sel) return false;
  const range = sel.getRangeAt(0);
  const startNode = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
  const existing = startNode.closest && startNode.closest("span.hl");
  if (existing && el.contains(existing)) {
    // unwrap the whole highlight the caret / selection sits in
    const parent = existing.parentNode;
    while (existing.firstChild) parent.insertBefore(existing.firstChild, existing);
    existing.remove();
    parent.normalize();
    return true;
  }
  if (range.collapsed) {
    toast("Select some text first, then click ✨ Gold Text", "info");
    return false;
  }
  const frag = range.extractContents();
  frag.querySelectorAll && frag.querySelectorAll("span.hl").forEach((s) => s.replaceWith(...s.childNodes));
  const span = document.createElement("span");
  span.className = "hl";
  span.append(frag);
  range.insertNode(span);
  sel.removeAllRanges();
  const r = document.createRange();
  r.selectNodeContents(span);
  sel.addRange(r);
  return true;
}

function insertLink(el) {
  const sel = selectionIn(el);
  if (!sel || sel.getRangeAt(0).collapsed) return toast("Select the text to turn into a link", "info"), false;
  const range = sel.getRangeAt(0).cloneRange();
  const url = prompt("Link address (https://, tg://, line://):", "https://");
  if (!url) return false;
  if (!SAFE_URL.test(url.trim())) return toast("Links must start with https://, tg://, line://, mailto: or tel:", "error"), false;
  sel.removeAllRanges();
  sel.addRange(range);
  document.execCommand("createLink", false, url.trim());
  return true;
}

/* small emoji popover */
let emojiPop = null;
function openEmoji(anchor, onPick) {
  closeEmoji();
  emojiPop = h(
    "div",
    { class: "txe-emoji", role: "menu" },
    EMOJIS.map((e) =>
      h("button", {
        type: "button",
        class: "txe-emoji-btn",
        onmousedown: (ev) => ev.preventDefault(),
        onclick: () => {
          onPick(e);
          closeEmoji();
        },
      }, e)
    )
  );
  document.body.append(emojiPop);
  const r = anchor.getBoundingClientRect();
  emojiPop.style.left = Math.min(r.left, innerWidth - emojiPop.offsetWidth - 8) + "px";
  emojiPop.style.top = r.bottom + 6 + "px";
  setTimeout(() => document.addEventListener("pointerdown", outside), 0);
}
function outside(e) {
  if (emojiPop && !emojiPop.contains(e.target)) closeEmoji();
}
function closeEmoji() {
  if (emojiPop) emojiPop.remove();
  emojiPop = null;
  document.removeEventListener("pointerdown", outside);
}

/* =========================================================
   SECTION
   ========================================================= */
export const texts = {
  id: "text",
  short: "Text",
  icon: "type",
  group: "content",
  title: "Text",
  hideDesc: true,
  preview: null, // the editor drives the preview itself (scroll + highlight)

  render({ content: c, change, preview }) {
    const dict = (l) => (c.i18n[l] ||= {});
    const allKeys = [...new Set([...Object.keys(dict("en")), ...Object.keys(dict("my"))])].filter((k) => !k.startsWith("faq.item."));
    const groups = GROUPS.map((g) => ({ ...g, keys: allKeys.filter((k) => k.split(".")[0] === g.prefix) })).filter((g) => g.keys.length);
    const known = new Set(groups.flatMap((g) => g.keys));
    const rest = allKeys.filter((k) => !known.has(k));
    if (rest.length) groups.push({ prefix: "__other", title: "Other Texts", pill: "Other", keys: rest });
    if (!groups.some((g) => g.prefix === UI.active)) UI.active = groups[0].prefix;

    document.execCommand("styleWithCSS", false, false); // <b>/<i> instead of inline styles

    /* ---------- preview highlight ---------- */
    const sendHighlight = () => {
      const g = groups.find((x) => x.prefix === UI.active);
      preview({
        type: "mm-preview-highlight",
        prefix: UI.highlight && g && g.prefix !== "__other" ? g.prefix : null,
        label: g ? `Editing: ${g.title}` : "",
        scroll: true,
      });
    };

    const root = h("div", { class: `txe view-${UI.view}` });
    const pillsBox = h("div", { class: "txe-pills" });
    const list = h("div", { class: "txe-list" });

    function activate(prefix, { scroll = true } = {}) {
      UI.active = prefix;
      UI.open.add(prefix);
      drawPills();
      cards.forEach((cd) => cd.sync());
      sendHighlight();
      if (scroll) cards.find((cd) => cd.prefix === prefix)?.el.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    /* ---------- top: pills + view + highlight toggle ---------- */
    function drawPills() {
      pillsBox.innerHTML = "";
      const allOpen = groups.every((g) => UI.open.has(g.prefix));
      pillsBox.append(
        h("button", {
          type: "button",
          class: "txe-pill" + (allOpen ? " is-on" : ""),
          onclick: () => {
            if (allOpen) UI.open = new Set([UI.active]);
            else groups.forEach((g) => UI.open.add(g.prefix));
            drawPills();
            cards.forEach((cd) => cd.sync());
          },
        }, "All Sections"),
        ...groups.map((g) =>
          h(
            "button",
            { type: "button", class: "txe-pill" + (g.prefix === UI.active ? " is-active" : ""), onclick: () => activate(g.prefix) },
            g.prefix === UI.active && icon("star"),
            g.pill + (g.prefix === UI.active ? " (Active)" : "")
          )
        )
      );
    }

    const viewSeg = h("div", { class: "idn-seg txe-view", role: "radiogroup", "aria-label": "Languages" });
    [["both", "EN + MY"], ["en", "Only EN"], ["my", "Only MY"]].forEach(([val, label]) => {
      const id = `txe-view-${val}`;
      const input = h("input", { type: "radio", name: "txe-view", id, class: "idn-seg-input" });
      input.checked = UI.view === val;
      input.addEventListener("change", () => {
        UI.view = val;
        localStorage.setItem("mm-txe-view", val);
        root.className = `txe view-${val}`;
      });
      viewSeg.append(input, h("label", { for: id, class: "idn-seg-btn" }, label));
    });

    const hlToggle = h("input", { type: "checkbox", id: "txe-hl", class: "idn-switch-input" });
    hlToggle.checked = UI.highlight;
    hlToggle.addEventListener("change", () => {
      UI.highlight = hlToggle.checked;
      localStorage.setItem("mm-txe-hl", UI.highlight ? "1" : "0");
      sendHighlight();
    });

    /* ---------- one accordion card per group ---------- */
    const cards = groups.map((g) => buildCard(g));

    function buildCard(g) {
      const el = h("section", { class: "ad-card txe-card", "data-prefix": g.prefix });
      const summary = h("span", { class: "txe-acc-sub" });
      const badge = h("span", { class: "txe-badge-active" }, h("i"), "Active Section");
      const head = h(
        "button",
        { type: "button", class: "txe-acc-head", "aria-expanded": "false" },
        icon("chevronRight", "txe-acc-chev"),
        h("span", { class: "txe-acc-text" }, h("h3", { class: "ad-card-title" }, g.title), summary),
        badge
      );
      const body = h("div", { class: "txe-acc-body" });
      el.append(head, body);

      const updateSummary = () => {
        const vals = g.keys.map((k) => plain(dict("en")[k])).filter(Boolean);
        summary.textContent = `${g.keys.length} item${g.keys.length > 1 ? "s" : ""} · ${vals.join(", ")}`;
      };
      updateSummary();

      let built = false;
      let lastFocus = null;

      function buildBody() {
        built = true;
        const fields = [];
        /* which field does a toolbar click act on? 1) the one holding the
           text selection, 2) the focused one, 3) the last focused, 4) first */
        const currentField = () => {
          const sel = getSelection();
          const node = sel.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null;
          return (
            fields.find((f) => node && f.contains(node)) ||
            fields.find((f) => f === document.activeElement) ||
            (lastFocus && document.contains(lastFocus) ? lastFocus : fields[0])
          );
        };
        const run = (cmd) => {
          const target = currentField();
          if (!target) return;
          if (document.activeElement !== target) target.focus();
          let ok = true;
          if (cmd === "gold") ok = toggleGold(target);
          else if (cmd === "link") ok = insertLink(target);
          else if (cmd === "newline") document.execCommand("insertLineBreak");
          else document.execCommand(cmd);
          if (ok) target.dispatchEvent(new Event("input"));
        };
        const tb = (cmd, ico, label, cls = "") =>
          h(
            "button",
            {
              type: "button",
              class: `txe-tool ${cls}`,
              title: label,
              onmousedown: (e) => e.preventDefault(), // keep the text selection
              onclick: (e) => (cmd === "emoji" ? openEmoji(e.currentTarget, (em) => insertEmoji(em)) : run(cmd)),
            },
            ico && icon(ico),
            h("span", {}, label)
          );
        const insertEmoji = (em) => {
          const target = currentField();
          if (!target) return;
          target.focus();
          document.execCommand("insertText", false, em);
          target.dispatchEvent(new Event("input"));
        };

        body.append(
          h(
            "div",
            { class: "rich-toolbar", role: "toolbar", "aria-label": "Formatting" },
            tb("bold", "bold", "Bold"),
            tb("italic", "italic", "Italic"),
            tb("gold", "sparkles", "Gold Text", "btn-gold"),
            tb("newline", "cornerDownLeft", "New Line"),
            tb("link", "link", "Link"),
            tb("emoji", "smile", "Emoji"),
            h("span", { class: "txe-divider", "aria-hidden": "true" }),
            tb("undo", "undo", "Undo", "txe-tool--icon"),
            tb("redo", "redo", "Redo", "txe-tool--icon")
          ),
          h("p", { class: "txe-tip" }, "Tip: Highlight text and click “✨ Gold Text” to color words gold · Ctrl+B bold · Ctrl+I italic"),
          ...(g.note ? [h("p", { class: "txe-note" }, g.note)] : [])
        );

        g.keys.forEach((key) => {
          const multi = MULTILINE.has(key) || plain(dict("en")[key]).length > 70;
          const field = h("div", { class: "txe-field" }, h("div", { class: "txe-field-label" }, LABELS[key] || key, h("code", {}, key)));
          const cols = h("div", { class: "txe-cols" });
          ["en", "my"].forEach((lang) => {
            const ed = h("div", {
              class: "rich-input" + (multi ? " multi-line" : ""),
              contenteditable: "true",
              role: "textbox",
              "aria-multiline": "true",
              "aria-label": `${LABELS[key] || key} (${lang.toUpperCase()})`,
              id: `${key.replace(/\./g, "-")}-${lang}`,
              spellcheck: lang === "en" ? "true" : "false",
              lang: lang === "my" ? "my" : "en",
            });
            ed.innerHTML = toEditorHTML(dict(lang)[key]);
            ed.addEventListener("focus", () => {
              lastFocus = ed;
              if (UI.active !== g.prefix) activate(g.prefix, { scroll: false });
            });
            ed.addEventListener("input", () => {
              dict(lang)[key] = normalize(ed);
              if (lang === "en") updateSummary();
              change();
            });
            ed.addEventListener("keydown", (e) => {
              if (e.key === "Enter") {
                e.preventDefault(); // avoid <div> soup: a plain line break
                document.execCommand("insertLineBreak");
              }
            });
            ed.addEventListener("paste", (e) => {
              e.preventDefault(); // paste as plain text (no foreign styles)
              const t = (e.clipboardData || window.clipboardData).getData("text/plain");
              document.execCommand("insertText", false, t);
            });
            fields.push(ed);
            cols.append(
              h(
                "div",
                { class: `txe-col txe-col--${lang}` },
                h("label", { class: "txe-lang", for: ed.id }, h("span", { class: `txe-flag txe-flag--${lang}` }, lang.toUpperCase()), lang === "en" ? "English" : "Myanmar"),
                ed
              )
            );
          });
          field.append(cols);
          body.append(field);
        });
      }

      head.addEventListener("click", () => {
        if (UI.open.has(g.prefix) && UI.active === g.prefix) {
          UI.open.delete(g.prefix);
          sync();
          drawPills();
        } else activate(g.prefix, { scroll: false });
      });
      // sidebar sub-menu → activate this group
      el.addEventListener("sb-activate", () => activate(g.prefix));

      function sync() {
        const open = UI.open.has(g.prefix);
        const active = UI.active === g.prefix;
        if (open && !built) buildBody();
        el.classList.toggle("is-open", open);
        el.classList.toggle("card-active", active);
        head.setAttribute("aria-expanded", String(open));
        badge.hidden = !active;
      }
      return { prefix: g.prefix, el, sync };
    }

    drawPills();
    cards.forEach((cd) => {
      cd.sync();
      list.append(cd.el);
    });

    root.append(
      h(
        "header",
        { class: "txe-head" },
        h("h2", {}, "Website Text Editor", h("span", { class: "badge-mode" }, "Text Editing Mode")),
        h("p", { class: "subtitle" }, "Edit site text without code. Use the formatting toolbar or select text to add gold highlights.")
      ),
      h(
        "div",
        { class: "txe-utility" },
        pillsBox,
        h(
          "div",
          { class: "txe-utility-row" },
          viewSeg,
          h(
            "label",
            { class: "txe-hl-toggle", for: "txe-hl" },
            icon("zap"),
            h("span", {}, "Highlight active section on live preview"),
            hlToggle,
            h("span", { class: "idn-switch", "aria-hidden": "true" })
          )
        )
      ),
      list
    );

    setTimeout(sendHighlight, 0);
    return root;
  },
};
