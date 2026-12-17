/* =========================================================
   ADMIN UI HELPERS — tiny DOM builders for the editor forms
   Every field calls onChange(value) on input; sections mutate
   the content object and then call ctx.change().
   ========================================================= */

import { icon } from "./icons.js";

/* h("div", { class: "x", onclick: fn }, child, "text", [children]) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

let uid = 0;
const nextId = () => `f${++uid}`;

/* card block with title + optional description */
export function card(title, desc, ...children) {
  return h(
    "section",
    { class: "ad-card" },
    title && h("h3", { class: "ad-card-title" }, title),
    desc && h("p", { class: "ad-card-desc" }, desc),
    ...children
  );
}

/* label + control wrapper */
function wrap(label, control, hint, id) {
  return h(
    "div",
    { class: "ad-field" },
    label && h("label", { class: "ad-label", for: id }, label),
    control,
    hint && h("small", { class: "ad-hint" }, hint)
  );
}

/* text / url / textarea */
export function text({ label, value, onChange, multiline, placeholder, hint, type = "text", rows = 2, validate }) {
  const id = nextId();
  const input = multiline
    ? h("textarea", { id, class: "ad-input", rows, placeholder })
    : h("input", { id, class: "ad-input", type, placeholder });
  input.value = value ?? "";
  const check = () => {
    const msg = validate ? validate(input.value) : "";
    input.classList.toggle("is-invalid", !!msg);
    input.title = msg || "";
  };
  input.addEventListener("input", () => {
    check();
    onChange(input.value);
  });
  check();
  return wrap(label, input, hint, id);
}

export function number({ label, value, onChange, step = "any", min, max, hint }) {
  const id = nextId();
  const input = h("input", { id, class: "ad-input", type: "number", step, min, max });
  input.value = value ?? "";
  input.addEventListener("input", () => onChange(input.value === "" ? 0 : Number(input.value)));
  return wrap(label, input, hint, id);
}

export function select({ label, value, options, onChange, hint }) {
  const id = nextId();
  const el = h(
    "select",
    { id, class: "ad-input" },
    options.map((o) => {
      const [val, txt] = Array.isArray(o) ? o : [o, o];
      return h("option", { value: val }, txt);
    })
  );
  el.value = value ?? "";
  el.addEventListener("change", () => onChange(el.value));
  return wrap(label, el, hint, id);
}

export function toggle({ label, checked, onChange, hint }) {
  const id = nextId();
  const input = h("input", { id, type: "checkbox", class: "ad-switch-input" });
  input.checked = !!checked;
  input.addEventListener("change", () => onChange(input.checked));
  return h(
    "div",
    { class: "ad-field ad-field--inline" },
    h("label", { class: "ad-switch", for: id }, input, h("span", { class: "ad-switch-track" }), h("span", {}, label)),
    hint && h("small", { class: "ad-hint" }, hint)
  );
}

export function segmented({ name, label, value, options, onChange }) {
  const root = h("div", { class: "idn-seg", role: "radiogroup", "aria-label": label });
  options.forEach(([val, text, ico]) => {
    const id = `${name}-${val}`;
    const input = h("input", { type: "radio", name, id, value: val, class: "idn-seg-input" });
    input.checked = val === value;
    input.addEventListener("change", () => {
      if (input.checked) onChange(val);
    });
    root.append(input, h("label", { for: id, class: "idn-seg-btn" }, ico && icon(ico), h("span", {}, text)));
  });
  return root;
}

export function previewHighlightToggle({ label, checked, onChange }) {
  const id = nextId();
  const input = h("input", { type: "checkbox", id, class: "idn-switch-input" });
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  return h("label", { class: "ad-preview-hl-toggle", for: id },
    icon("zap"), h("span", {}, label), input,
    h("span", { class: "idn-switch", "aria-hidden": "true" })
  );
}

export function color({ label, value, onChange }) {
  const id = nextId();
  const picker = h("input", { id, type: "color", class: "ad-color" });
  const hex = h("input", { class: "ad-input ad-input--mono", maxlength: 7 });
  picker.value = hex.value = value || "#000000";
  picker.addEventListener("input", () => {
    hex.value = picker.value;
    onChange(picker.value);
  });
  hex.addEventListener("input", () => {
    if (/^#[0-9a-f]{6}$/i.test(hex.value)) {
      picker.value = hex.value;
      onChange(hex.value);
    }
  });
  return wrap(label, h("div", { class: "ad-color-row" }, picker, hex), null, id);
}

/* EN / MY side by side.  obj = { en, my }  (or any object with lang keys) */
export function bilingual({ label, obj, multiline, hint, rows, placeholder, onChange }) {
  return h(
    "div",
    { class: "ad-bi" },
    label && h("div", { class: "ad-bi-label" }, label),
    h(
      "div",
      { class: "ad-bi-grid" },
      ["en", "my"].map((lang) =>
        text({
          label: lang.toUpperCase(),
          value: obj[lang],
          multiline,
          rows,
          placeholder,
          onChange: (v) => {
            obj[lang] = v;
            onChange && onChange();
          },
        })
      )
    ),
    hint && h("small", { class: "ad-hint" }, hint)
  );
}

/* Bilingual field backed by two different objects: getter/setter per language */
export function bilingualFn({ label, get, set, multiline, hint, rows }) {
  return h(
    "div",
    { class: "ad-bi" },
    label && h("div", { class: "ad-bi-label" }, label),
    h(
      "div",
      { class: "ad-bi-grid" },
      ["en", "my"].map((lang) =>
        text({ label: lang.toUpperCase(), value: get(lang), multiline, rows, onChange: (v) => set(lang, v) })
      )
    ),
    hint && h("small", { class: "ad-hint" }, hint)
  );
}

/* image: thumbnail + URL + upload button (+ optional clear) */
export function image({ label, value, onChange, upload, hint, allowClear, dark = true }) {
  const id = nextId();
  const thumb = h("div", { class: "ad-thumb" + (dark ? " ad-thumb--dark" : "") });
  const url = h("input", { id, class: "ad-input", placeholder: "https://… or assets/…" });
  const file = h("input", { type: "file", accept: "image/*", hidden: true });
  const status = h("small", { class: "ad-hint" }, hint || "");
  const setThumb = (src) => {
    thumb.innerHTML = "";
    if (src) thumb.append(h("img", { src: /^(https?:|data:|blob:)/.test(src) ? src : "../" + src, alt: "" }));
    else thumb.append(h("span", {}, "—"));
  };
  url.value = value || "";
  setThumb(value);
  url.addEventListener("input", () => {
    setThumb(url.value);
    onChange(url.value);
  });
  const btn = h("button", { type: "button", class: "ad-btn ad-btn--ghost ad-btn--sm", onclick: () => file.click() }, "⬆ Upload");
  file.addEventListener("change", async () => {
    const f = file.files[0];
    if (!f) return;
    btn.disabled = true;
    status.textContent = "Uploading…";
    status.classList.remove("is-error");
    try {
      const src = await upload(f);
      url.value = src;
      setThumb(src);
      onChange(src);
      status.textContent = "Uploaded ✓";
    } catch (err) {
      status.textContent = "Upload failed: " + (err.message || err);
      status.classList.add("is-error");
    } finally {
      btn.disabled = false;
      file.value = "";
    }
  });
  const clear =
    allowClear &&
    h("button", {
      type: "button",
      class: "ad-btn ad-btn--ghost ad-btn--sm",
      onclick: () => {
        url.value = "";
        setThumb("");
        onChange("");
      },
    }, "✕ Clear");
  return h(
    "div",
    { class: "ad-field" },
    label && h("label", { class: "ad-label", for: id }, label),
    h("div", { class: "ad-image" }, thumb, h("div", { class: "ad-image-side" }, url, h("div", { class: "ad-row" }, btn, clear), status)),
    file
  );
}

/* list editor: collapsible items with move up/down, delete, add
   opts: items (array, mutated), render(item, i) → Node, title(item, i),
         create() → new item | null (no add button), onChange(), min */
export function list({ items, render, title, create, onChange, addLabel = "+ Add item", min = 0, openFirst = false }) {
  const root = h("div", { class: "ad-list" });
  const openSet = new Set(openFirst && items.length ? [items[0]] : []);

  function draw() {
    root.innerHTML = "";
    items.forEach((item, i) => {
      const body = h("div", { class: "ad-list-body" }, render(item, i));
      const isOpen = openSet.has(item);
      const head = h(
        "div",
        { class: "ad-list-head" },
        h(
          "button",
          {
            type: "button",
            class: "ad-list-toggle",
            "aria-expanded": String(isOpen),
            onclick: () => {
              openSet.has(item) ? openSet.delete(item) : openSet.add(item);
              draw();
            },
          },
          h("span", { class: "ad-list-chevron" }, "▸"),
          h("span", { class: "ad-list-title" }, title(item, i) || `Item ${i + 1}`)
        ),
        h(
          "div",
          { class: "ad-list-actions" },
          h("button", { type: "button", class: "ad-icon-btn", title: "Move up", disabled: i === 0, onclick: () => move(i, -1) }, "↑"),
          h("button", { type: "button", class: "ad-icon-btn", title: "Move down", disabled: i === items.length - 1, onclick: () => move(i, 1) }, "↓"),
          h(
            "button",
            {
              type: "button",
              class: "ad-icon-btn ad-icon-btn--danger",
              title: "Delete",
              disabled: items.length <= min,
              onclick: () => {
                if (!confirm("Delete this item?")) return;
                items.splice(i, 1);
                onChange();
                draw();
              },
            },
            "✕"
          )
        )
      );
      root.append(h("div", { class: "ad-list-item" + (isOpen ? " is-open" : "") }, head, isOpen && body));
    });
    if (create) {
      root.append(
        h("button", {
          type: "button",
          class: "ad-btn ad-btn--ghost ad-list-add",
          onclick: () => {
            const it = create();
            if (!it) return;
            items.push(it);
            openSet.add(it);
            onChange();
            draw();
          },
        }, addLabel)
      );
    }
  }
  function move(i, d) {
    const j = i + d;
    [items[i], items[j]] = [items[j], items[i]];
    onChange();
    draw();
  }
  draw();
  root.refresh = draw;
  return root;
}

/* small toast */
export function toast(msg, type = "info") {
  const box = document.getElementById("adToast");
  const t = h("div", { class: `ad-toast ad-toast--${type}` }, msg);
  box.append(t);
  requestAnimationFrame(() => t.classList.add("is-in"));
  setTimeout(() => {
    t.classList.remove("is-in");
    setTimeout(() => t.remove(), 300);
  }, type === "error" ? 6000 : 3000);
}

export const isSafeUrl = (u) => !u || /^(https?:|tg:|line:|mailto:|tel:|fb-messenger:|viber:|whatsapp:)/i.test(u.trim());
export const slug = (s) => String(s || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function sortable(items, listEl, describe, changed) {
  let dragged = null;
  const announcements = h("span", { class: "contact-sr-only", role: "status" });

  function move(item, end, focus = false) {
    const start = items.indexOf(item);
    if (start < 0 || end < 0 || end >= items.length || start === end) return;
    items.splice(start, 1);
    items.splice(end, 0, item);
    changed(true);
    if (focus) listEl.children[end]?.querySelector(".contact-grip")?.focus();
    announcements.textContent = describe(item) + " moved to position " + (end + 1);
  }

  function handle(item) {
    const button = h("button", {
      type: "button", class: "contact-grip", draggable: true,
      title: "Drag or use Up and Down arrow keys",
      "aria-label": "Reorder " + describe(item),
      ondragstart: (event) => {
        dragged = item;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", describe(item));
      },
      ondragend: () => {
        dragged = null;
        listEl.querySelector(".is-drop-target")?.classList.remove("is-drop-target");
      },
      onkeydown: (event) => {
        if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        move(item, items.indexOf(item) + (event.key === "ArrowUp" ? -1 : 1), true);
      },
    }, icon("grip"));
    return button;
  }

  function rowEvents(item) {
    return {
      ondragover: (event) => {
        if (!dragged || dragged === item) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        event.currentTarget.classList.add("is-drop-target");
      },
      ondragleave: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.classList.remove("is-drop-target");
      },
      ondrop: (event) => {
        if (!dragged) return;
        event.preventDefault();
        const source = dragged;
        dragged = null;
        event.currentTarget.classList.remove("is-drop-target");
        move(source, items.indexOf(item));
      },
    };
  }

  function remove(item, fallback) {
    const index = items.indexOf(item);
    items.splice(index, 1);
    changed(true);
    (listEl.children[Math.min(index, items.length - 1)]?.querySelector(".contact-grip") || fallback).focus();
  }
  return { handle, rowEvents, announcements, remove };
}
