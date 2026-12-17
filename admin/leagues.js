import { h, card, segmented, toggle } from "./ui.js";
import { icon } from "./icons.js";

const { read, speed, minSpeed, maxSpeed } = window.LeagueTickerSettings;
const editors = new WeakMap();
const formats = new Map([["image/png", "png"], ["image/webp", "webp"], ["image/svg+xml", "svg"]]);
const accept = [...formats.keys()].join(",");
let lastUploadTime = 0;

function inspectImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      image.naturalHeight ? resolve(image.naturalHeight) : reject(new Error("Image has no measurable height."));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This file is not a readable image."));
    };
    image.src = url;
  });
}

async function uploadLogo(file, upload) {
  const ext = formats.get(file.type);
  if (!ext) throw new Error("Choose a PNG, WebP or SVG image.");
  const heightPx = await inspectImage(file);
  const siteId = (window.SITE_ID || "site").replace(/[^a-zA-Z0-9_-]/g, "-");
  const base = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 100) || "league";
  lastUploadTime = Math.max(Date.now(), lastUploadTime + 1);
  const fileName = lastUploadTime + "_" + base + "." + ext;
  const imageUrl = await upload(file, { folder: "league_logos/" + siteId, fileName });
  return { fileName: file.name, heightPx, imageUrl };
}

function speedControls(ticker, change) {
  const slider = h("input", { type: "range", class: "idn-range", id: "ticker-speed-slider", min: minSpeed, max: maxSpeed, step: 5 });
  const readout = h("output", { id: "speed-val", for: slider.id, class: "league-speed-readout" });
  const step = (amount, symbol, label) => h("button", {
    type: "button", class: "idn-btn league-speed-step", "aria-label": label,
    onclick: () => setSpeed(Math.round(ticker.speedPxPerSec / 5) * 5 + amount),
  }, icon(symbol));
  const minus = step(-5, "minus", "Decrease speed");
  const plus = step(5, "plus", "Increase speed");
  const presets = [["Slow", 30], ["Normal", 60], ["Fast", 90]].map(([label, val]) => [
    val, h("button", { type: "button", class: "idn-btn league-speed-preset", onclick: () => setSpeed(val) }, label + " (" + val + " px/s)")
  ]);

  function setSpeed(value, save = true) {
    const val = speed(value);
    const label = val + " px/s";
    slider.value = val;
    slider.setAttribute("aria-valuetext", label);
    slider.style.setProperty("--fill", ((val - minSpeed) / (maxSpeed - minSpeed)) * 100 + "%");
    readout.textContent = label;
    minus.disabled = val <= minSpeed;
    plus.disabled = val >= maxSpeed;
    presets.forEach(([preset, button]) => button.setAttribute("aria-pressed", String(preset === val)));
    if (save) { ticker.speedPxPerSec = val; change(); }
  }
  slider.addEventListener("input", () => setSpeed(Number(slider.value)));
  setSpeed(ticker.speedPxPerSec, false);

  return h("div", { class: "ad-field" },
    h("label", { class: "idn-label", for: slider.id }, "Auto-Scroll Speed"),
    readout, h("div", { class: "league-speed-slider" }, minus, slider, plus),
    h("div", { class: "idn-range-ends", "aria-hidden": "true" }, h("span", {}, "20 px/s"), h("span", {}, "150 px/s")),
    h("div", { class: "league-speed-presets" }, presets.map(([, button]) => button))
  );
}

function logosEditor(state, upload, change) {
  const { ticker, replacing } = state;
  const items = ticker.logos;
  const count = h("span", { id: "logo-count" });
  const countSuffix = h("span");
  const rows = h("div", { class: "league-logos-list", id: "league-logos-list" });
  const status = h("p", { class: "league-upload-status", role: "status" });
  const reorderStatus = h("span", { class: "contact-sr-only", role: "status" });
  let dragged = null;

  const input = h("input", { type: "file", id: "new-logo-input", accept, multiple: true, hidden: true });
  const drop = h("button", {
    type: "button", id: "logo-dropzone", class: "league-dropzone",
    onclick: () => { if (!state.adding) input.click(); },
    ondragover: (event) => {
      if (!Array.from(event.dataTransfer.types).includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = state.adding ? "none" : "copy";
      drop.classList.toggle("is-over", !state.adding);
    },
    ondragleave: (event) => { if (!drop.contains(event.relatedTarget)) drop.classList.remove("is-over"); },
    ondrop: (event) => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      drop.classList.remove("is-over");
      addFiles([...event.dataTransfer.files]);
    },
  }, h("strong", {}, icon("plus"), "Add New Logo"),
    h("span", {}, "Drag and drop transparent PNG or WebP here, or ", h("u", {}, "browse files")));

  input.addEventListener("change", () => {
    const files = [...input.files];
    input.value = "";
    addFiles(files);
  });

  function setStatus() {
    drop.setAttribute("aria-disabled", String(state.adding));
    status.textContent = state.adding ? "Uploading league logos…" : state.message;
    status.hidden = !status.textContent;
  }

  async function addFiles(files) {
    if (state.adding || !files.length) return;
    state.adding = true;
    state.message = "";
    state.setStatus();
    let added = 0;
    const errors = [];
    try {
      for (const file of files) {
        try {
          const logo = await uploadLogo(file, upload);
          const id = "league-" + [...crypto.getRandomValues(new Uint32Array(2))].map(n => n.toString(16).padStart(8, "0")).join("");
          items.push({ id, name: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "), ...logo, visible: true, order: items.length });
          added++;
        } catch (error) {
          errors.push(file.name + ": " + (error.message || "Upload failed."));
        }
      }
      if (added) change();
      state.message = (added ? "Added " + added + (added === 1 ? " logo. " : " logos. ") : "") + errors.join(" ");
    } finally {
      state.adding = false;
      state.refresh();
    }
  }

  function move(item, target, focus = false) {
    const from = items.indexOf(item);
    if (from < 0 || target < 0 || target >= items.length || from === target) return;
    items.splice(from, 1);
    items.splice(target, 0, item);
    change();
    refresh();
    if (focus) rows.children[target].querySelector(".contact-grip").focus();
    reorderStatus.textContent = (item.name || "Logo") + " moved to position " + (target + 1);
  }

  function rowFor(item, index) {
    const label = () => item.name || "League logo " + (index + 1);
    const file = h("input", { type: "file", accept, hidden: true });
    const thumb = h("img", { alt: "", draggable: "false" });
    const fallback = h("span", {}, icon("image"));
    const thumbnail = h("button", { type: "button", class: "league-thumbnail", onclick: () => file.click() }, thumb, fallback);
    const name = h("input", {
      type: "text", class: "ad-input", placeholder: "League name (alt text)", value: item.name,
      "aria-label": "League name " + (index + 1),
      oninput: (event) => { item.name = event.target.value; controls(); change(); },
    });
    const meta = h("small", { class: "idn-help" });
    const visibility = h("button", {
      type: "button", class: "idn-btn league-visibility",
      onclick: () => { item.visible = !item.visible; controls(); change(); },
    });
    const remove = h("button", {
      type: "button", class: "ad-icon-btn ad-icon-btn--danger league-remove", title: "Remove logo",
      onclick: () => {
        items.splice(items.indexOf(item), 1);
        change();
        refresh();
        (rows.children[Math.min(index, items.length - 1)]?.querySelector(".contact-grip") || drop).focus();
      },
    }, icon("trash"));
    const grip = h("button", {
      type: "button", class: "contact-grip", draggable: true, title: "Drag or use the Up and Down arrow keys",
      ondragstart: (event) => {
        dragged = item;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", item.id);
      },
      ondragend: () => {
        dragged = null;
        rows.querySelector(".is-drop-target")?.classList.remove("is-drop-target");
      },
      onkeydown: (event) => {
        if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        move(item, index + (event.key === "ArrowUp" ? -1 : 1), true);
      },
    }, icon("grip"));
    const row = h("div", {
      class: "league-logo-row",
      ondragover: (event) => {
        if (!dragged || dragged === item) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        row.classList.add("is-drop-target");
      },
      ondragleave: (event) => { if (!row.contains(event.relatedTarget)) row.classList.remove("is-drop-target"); },
      ondrop: (event) => {
        if (!dragged) return;
        event.preventDefault();
        const source = dragged;
        dragged = null;
        row.classList.remove("is-drop-target");
        move(source, items.indexOf(item));
      },
    }, grip, thumbnail, h("div", { class: "league-logo-info" }, name, meta),
      h("div", { class: "league-logo-actions" }, visibility, remove), file);

    function controls() {
      row.classList.toggle("is-hidden", !item.visible);
      visibility.setAttribute("aria-pressed", String(item.visible));
      visibility.setAttribute("aria-label", "Visibility of " + label());
      visibility.replaceChildren(icon("eye"), item.visible ? "Visible" : "Hidden");
      grip.setAttribute("aria-label", "Reorder " + label());
      thumbnail.setAttribute("aria-label", "Replace image for " + label());
      thumbnail.title = "Replace image for " + label();
      remove.setAttribute("aria-label", "Remove " + label());
      thumbnail.disabled = remove.disabled = replacing.has(item);
    }

    function fileDetails() {
      const height = item.heightPx || thumb.naturalHeight;
      meta.textContent = replacing.has(item) ? "Replacing image…" :
        (item.fileName || "No image") + (height ? " (" + height + " px)" : "");
    }

    function renderImage() {
      thumb.hidden = !item.imageUrl;
      fallback.hidden = !!item.imageUrl;
      if (item.imageUrl) {
        thumb.src = /^(https?:|data:|blob:)/i.test(item.imageUrl) ? item.imageUrl : "../" + item.imageUrl;
      }
      fileDetails();
    }

    thumb.addEventListener("load", fileDetails);
    thumb.addEventListener("error", () => { thumb.hidden = true; fallback.hidden = false; });
    file.addEventListener("change", async () => {
      const replacement = file.files[0];
      file.value = "";
      if (!replacement || replacing.has(item)) return;
      replacing.add(item);
      controls();
      fileDetails();
      try {
        Object.assign(item, await uploadLogo(replacement, upload));
        state.message = "Replaced image for " + label() + ".";
        change();
      } catch (error) {
        state.message = error.message || "Image replacement failed.";
      } finally {
        replacing.delete(item);
        state.refresh();
      }
    });
    controls();
    renderImage();
    return row;
  }

  function refresh() {
    rows.replaceChildren(...items.map(rowFor));
    count.textContent = items.length;
    countSuffix.textContent = items.length === 1 ? " logo)" : " logos)";
    setStatus();
  }

  state.setStatus = setStatus;
  state.refresh = refresh;
  refresh();

  return card(null, null,
    h("div", { class: "ad-card-head" },
      h("h3", { class: "ad-card-title" }, "League Logos List (", count, countSuffix),
      h("span", { class: "idn-help" }, "Transparent PNG/WebP · Target height 104 px")),
    rows, drop, input, status, reorderStatus
  );
}

export const leagues = {
  id: "leagues",
  icon: "trophy",
  group: "content",
  title: "League Logos",
  hideDesc: true,
  badge: (content) => read(content).logos.filter((item) => item.visible && item.imageUrl).length,
  render({ content, change, upload, preview }) {
    const state = editors.get(content) || { ticker: read(content), replacing: new Set(), adding: false, message: "" };
    editors.set(content, state);
    const { ticker } = state;
    const save = () => {
      ticker.logos.forEach((item, order) => { item.order = order; });
      content.leagueTicker = ticker;
      change();
    };
    preview({ type: "mm-preview-highlight", prefix: "league-ticker", label: "Editing: League Logos Ticker", scroll: true });
    return h("div", { class: "idn league-editor" },
      h("header", { class: "idn-head" }, h("div", { class: "league-title" },
        h("h2", {}, "League Logos"), h("span", { id: "leagueStatus" })),
        h("p", {}, "Manage the scrolling logo band below the hero. Customize scrolling, upload and reorder league logos.")),
      card("Ticker Scroll Settings", "Configure how the logo band scrolls.",
        h("div", { class: "league-settings-grid" },
          speedControls(ticker, save),
          h("div", { class: "ad-field" },
            h("span", { class: "idn-label" }, "Scroll Direction"),
            segmented({ name: "ticker-direction", label: "Scroll Direction", value: ticker.direction,
              options: [["left", "◀ Left"], ["right", "▶ Right"]],
              onChange: (value) => { ticker.direction = value; save(); } })),
          h("div", { class: "ad-field league-interactions" }, h("span", { class: "idn-label" }, "Interactions"),
            toggle({ label: "Pause scrolling on mouse hover", checked: ticker.pauseOnHover,
              onChange: (value) => { ticker.pauseOnHover = value; save(); } }),
            toggle({ label: "Infinite looping animation", checked: ticker.infiniteLoop,
              onChange: (value) => { ticker.infiniteLoop = value; save(); } }))
        )),
      logosEditor(state, upload, save)
    );
  },
};
