/* =========================================================
   WEBSITE TEXT EDITOR — admin "Text" section
   ---------------------------------------------------------
   Visual editor for content.i18n.{en,my}.
     • output is normalised to a tiny safe subset before saving:
         <b> <i> <br /> <span class="hl"> <a href="https://…">
       (the public site renders exactly this subset — see safeHTML)
     • groups by key prefix (nav / hero / btn / card / …) as
       accordions; the active group is outlined on the live preview
   Data flows through the normal Save draft / Publish pipeline.
   ========================================================= */
import { h, previewHighlightToggle } from "./ui.js";
import { icon } from "./icons.js";

/* ---------- groups & friendly labels ---------- */
const GROUPS = [
  { prefix: "nav", title: "Navigation Menu" },
  { prefix: "hero", title: "Hero (headline & description)" },
  { prefix: "btn", title: "Contact Button Labels" },
  { prefix: "card", title: "Floating Cards around the Mascot" },
  { prefix: "guide", title: "Myanmar Odds Guide Header" },
  { prefix: "faq", title: "FAQ Section" },
  { prefix: "footer", title: "Footer" },
  { prefix: "strip", title: "Strip Labels", note: "Not currently shown on the site." },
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

/* ---------- editor state kept across re-renders ---------- */
const UI = {
  active: "hero",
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
    if (rest.length) groups.push({ prefix: "__other", title: "Other Texts", keys: rest });
    if (!groups.some((g) => g.prefix === UI.active)) UI.active = null;

    let highlight = localStorage.getItem("mm-txe-hl") !== "0";

    /* ---------- preview highlight ---------- */
    const sendHighlight = () => {
      const g = groups.find((x) => x.prefix === UI.active);
      preview({
        type: "mm-preview-highlight",
        prefix: highlight && g && g.prefix !== "__other" ? g.prefix : null,
        label: g ? `Editing: ${g.title}` : "",
        scroll: true,
      });
    };

    const root = h("div", { class: "txe" });
    const list = h("div", { class: "txe-list" });

    function activate(prefix) {
      UI.active = prefix;
      cards.forEach((card) => card.sync());
      sendHighlight();
    }

    /* ---------- one accordion card per group ---------- */
    const cards = groups.map((g) => buildCard(g));

    function buildCard(g) {
      const el = h("section", { class: "ad-card txe-card", "data-prefix": g.prefix });
      const summary = h("span", { class: "txe-acc-sub" });
      const head = h(
        "button",
        { type: "button", class: "txe-acc-head", "aria-expanded": "false", "aria-controls": `txe-panel-${g.prefix}` },
        h("span", { class: "txe-acc-text" }, h("h3", { class: "ad-card-title" }, g.title), summary),
        icon("chevronRight", "txe-acc-chev")
      );
      const body = h("div", { class: "txe-acc-body" });
      const panel = h("div", { class: "ad-accordion-panel", id: `txe-panel-${g.prefix}` },
        h("div", { class: "ad-accordion-inner" }, body)
      );
      el.append(head, panel);

      const updateSummary = () => {
        const vals = g.keys.map((k) => plain(dict("en")[k])).filter(Boolean);
        summary.textContent = `${g.keys.length} item${g.keys.length > 1 ? "s" : ""} · ${vals.join(", ")}`;
      };
      updateSummary();

      let built = false;
      function buildBody() {
        built = true;
        if (g.note) body.append(h("p", { class: "txe-note" }, g.note));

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
            ed.addEventListener("input", () => {
              dict(lang)[key] = normalize(ed);
              if (lang === "en") updateSummary();
              change();
            });
            ed.addEventListener("keydown", (e) => {
              if ((e.ctrlKey || e.metaKey) && ["b", "i"].includes(e.key.toLowerCase())) {
                e.preventDefault();
              }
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
            cols.append(
              h(
                "div",
                { class: `txe-col txe-col--${lang}` },
                h("label", { class: "txe-lang", for: ed.id }, h("img", { class: "txe-flag", src: `../assets/flag-${lang}.png`, alt: "", width: 22, height: 22 }), lang === "en" ? "English" : "Myanmar"),
                ed
              )
            );
          });
          field.append(cols);
          body.append(field);
        });
      }

      head.addEventListener("click", () => activate(UI.active === g.prefix ? null : g.prefix));
      // sidebar sub-menu → activate this group
      el.addEventListener("sb-activate", () => activate(g.prefix));

      function sync() {
        const open = UI.active === g.prefix;
        if (open && !built) buildBody();
        el.classList.toggle("is-open", open);
        el.classList.toggle("card-active", open);
        head.setAttribute("aria-expanded", String(open));
        panel.inert = !open;
        panel.setAttribute("aria-hidden", String(!open));
      }
      return { el, sync };
    }

    cards.forEach((cd) => {
      cd.sync();
      list.append(cd.el);
    });

    root.append(
      h(
        "header",
        { class: "txe-head" },
        h("h2", {}, "Website Text Editor", h("span", { class: "badge-mode" }, "Text Editing Mode")),
        h("p", { class: "subtitle" }, "Edit the English and Myanmar text shown on your site.")
      ),
      previewHighlightToggle({
        label: "Highlight active section on live preview",
        checked: highlight,
        onChange: (checked) => {
          highlight = checked;
          localStorage.setItem("mm-txe-hl", checked ? "1" : "0");
          sendHighlight();
        },
      }),
      list
    );

    sendHighlight();
    return root;
  },
};
