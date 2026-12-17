import { h, card, segmented, text, toggle } from "./ui.js";
import { icon } from "./icons.js";

const uploadStates = new WeakMap();
const scaleBounds = [80, 120];
const resolveSrc = (src) => /^(https?:|data:|blob:)/i.test(src) ? src : "../" + src;

function encode(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.type === type) resolve(blob);
      else reject(new Error("This browser could not create the " + type.split("/")[1].toUpperCase() + " image."));
    }, type, quality);
  });
}

async function optimize(file, demo) {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    let scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    let png;
    for (;;) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      png = await encode(canvas, "image/png");
      if (!demo || png.size <= 400 * 1024) break;
      scale *= 0.8;
    }
    const webp = await encode(canvas, "image/webp", 0.9);
    return { png, webp, width: canvas.width, height: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function actionButton(label, symbol, onclick, variant = "") {
  return h("button", { type: "button", class: "idn-btn " + variant, onclick }, icon(symbol), label);
}

function imageEditor(m, change, upload, demo) {
  const defaults = window.DEFAULT_CONTENT.mascot;
  const state = uploadStates.get(m) || { busy: false, error: "" };
  uploadStates.set(m, state);

  const input = h("input", { type: "file", accept: "image/*", id: "mascot-file-input", hidden: true });
  const preview = h("img", { alt: "" });
  const empty = h("span", {}, "No mascot image");
  const fileName = h("strong");
  const dimensions = h("span", { class: "idn-help" });
  const formatLabel = h("span");
  const optimized = h("span", { class: "mascot-optimized" }, icon("check"), formatLabel);
  const status = h("p", { class: "mascot-upload-status", role: "status" });
  const show = h("input", { type: "checkbox", class: "idn-switch-input", id: "show-mascot-toggle" });
  const showControl = h("label", { class: "mascot-show", for: show.id }, "Show Mascot", show,
    h("span", { class: "idn-switch", "aria-hidden": "true" }));
  const altId = "mascot-alt";
  const alt = h("input", {
    type: "text", class: "idn-input", id: altId, placeholder: "Brief description of the mascot",
    "aria-describedby": "mascot-alt-help",
    oninput: () => { m.altText = alt.value; change(); },
  });

  const uploadButton = actionButton("Change Mascot", "upload", () => input.click(), "idn-btn--primary");
  const reset = actionButton("Reset Default", "rotateCcw", () => {
    m.imageUrl = defaults.png;
    m.webp = defaults.webp;
    m.altText = defaults.alt;
    m.imageMeta = null;
    m.visible = true;
    state.error = "";
    repaint();
    change();
  });
  const remove = actionButton("Remove", "trash", () => {
    m.imageUrl = "";
    m.webp = "";
    m.imageMeta = null;
    m.visible = false;
    state.error = "";
    repaint();
    change();
  }, "idn-btn--danger");

  let displayedSrc = "";
  function showDimensions() {
    const width = preview.naturalWidth;
    dimensions.textContent = width ? width + " × " + preview.naturalHeight + " px" : "";
  }
  preview.addEventListener("load", showDimensions);

  function repaint() {
    const png = m.imageUrl ?? m.png;
    const src = m.webp || png || "";
    if (src !== displayedSrc) {
      displayedSrc = src;
      dimensions.textContent = "";
      if (src) preview.src = resolveSrc(src);
      else preview.removeAttribute("src");
    }
    if (src && preview.complete) showDimensions();
    if (src && m.imageMeta?.width && m.imageMeta?.height) {
      dimensions.textContent = m.imageMeta.width + " × " + m.imageMeta.height + " px";
    }
    preview.hidden = !src;
    empty.hidden = !!src;
    const filePath = String(png || src);
    const name = filePath.startsWith("data:") ? "Uploaded mascot" : filePath.split("?")[0].split("/").pop();
    fileName.textContent = src ? m.imageMeta?.name || name : "No mascot uploaded";
    optimized.hidden = !(m.webp && png);
    formatLabel.textContent = m.imageMeta || (png === defaults.png && m.webp === defaults.webp)
      ? "Auto-optimized (PNG + WebP)" : "PNG + WebP available";
    status.hidden = !state.busy && !state.error;
    status.textContent = state.busy ? "Optimizing and uploading…" : state.error;
    show.checked = !!src && m.visible !== false;
    show.disabled = !src;
    alt.value = m.altText ?? m.alt ?? "";
    uploadButton.disabled = reset.disabled = state.busy;
    remove.disabled = state.busy || !src;
  }
  state.repaint = repaint;

  show.addEventListener("change", () => { m.visible = show.checked; change(); });
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.value = "";
    if (!file || state.busy) return;
    state.busy = true;
    state.error = "";
    state.repaint();
    try {
      const images = await optimize(file, demo);
      const name = (window.SITE_ID || "site") + "_mascot";
      const results = await Promise.allSettled(["png", "webp"].map((ext) =>
        upload(new File([images[ext]], name + "." + ext, { type: images[ext].type }), { folder: "mascots", name })
      ));
      const failure = results.find((result) => result.status === "rejected");
      if (failure) throw failure.reason;
      m.imageUrl = results[0].value;
      m.webp = results[1].value;
      m.imageMeta = { name: file.name, width: images.width, height: images.height };
      m.visible = true;
      change();
    } catch (error) {
      state.error = error.message || "Mascot upload failed.";
    } finally {
      state.busy = false;
      state.repaint();
    }
  });

  const scale = h("input", { type: "range", class: "idn-range", id: "mascot-scale", min: 80, max: 120, step: 1 });
  const scaleValue = h("output", { for: scale.id });
  const minus = actionButton("", "minus", () => setScale(Number(scale.value) - 5));
  const plus = actionButton("", "plus", () => setScale(Number(scale.value) + 5));
  minus.setAttribute("aria-label", "Decrease mascot scale");
  plus.setAttribute("aria-label", "Increase mascot scale");
  function setScale(value, save = true) {
    const [low, high] = scaleBounds;
    const next = Math.min(high, Math.max(low, value));
    scale.value = next;
    scaleValue.textContent = next + "%";
    scale.style.setProperty("--fill", ((next - low) / (high - low)) * 100 + "%");
    minus.disabled = next === low;
    plus.disabled = next === high;
    if (save) { m.scale = next; change(); }
  }
  scale.addEventListener("input", () => setScale(Number(scale.value)));
  setScale(Number(m.scale) || 100, false);
  repaint();

  return card(null, null,
    h("div", { class: "ad-card-head" }, h("h3", { class: "ad-card-title" }, "Mascot Character Image"), showControl),
    h("div", { class: "mascot-upload-grid" },
      h("div", { class: "mascot-checkerboard" }, preview, empty),
      h("div", { class: "mascot-upload-info" }, fileName, dimensions, optimized,
        h("div", { class: "idn-btn-group" }, uploadButton, reset, remove, input), status)
    ),
    h("div", { class: "mascot-controls" },
      h("div", { class: "ad-field" },
        h("label", { for: scale.id, class: "idn-label" }, "Mascot Scale: ", scaleValue),
        h("div", { class: "mascot-slider" }, minus, scale, plus),
        h("div", { class: "idn-range-ends", "aria-hidden": "true" }, h("span", {}, "80%"), h("span", {}, "100%"), h("span", {}, "120%"))
      ),
      h("div", { class: "ad-field" },
        h("span", { class: "idn-label" }, "Background Frame"),
        segmented({ name: "mascot-frame", label: "Background Frame", value: m.frame === "none" ? "none" : "gold",
          options: [["gold", "Gold Circle Glow"], ["none", "No Frame"]],
          onChange: (value) => { m.frame = value; change(); } })
      ),
      h("div", { class: "ad-field" },
        h("label", { for: altId, class: "idn-label" }, "Alt Text (SEO)"), alt,
        h("small", { id: "mascot-alt-help", class: "idn-help" }, "Brief description for screen readers and search engines")
      )
    )
  );
}

const asPlainText = (value) => new DOMParser().parseFromString(String(value ?? "").replace(/<br\s*\/?>/gi, " "), "text/html").body.textContent;
const storeText = (value) => value.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

function floatingEditor(content, change) {
  const m = content.mascot;
  const list = h("div", { class: "mascot-floating-list" });
  const inputs = { en: [], my: [] };
  let lang = "en";
  const editorField = (key, label) => ["en", "my"].map((locale) => {
    const dict = (content.i18n[locale] ||= {});
    const field = text({ label, value: asPlainText(dict[key]), onChange: (value) => { dict[key] = storeText(value); change(); } });
    field.hidden = locale !== lang;
    inputs[locale].push(field);
    return field;
  });
  [
    ["greeting", "Greeting Bubble", [["card.msg1", "Greeting text"]]],
    ["replyTime", "Reply Time Card", [["card.online", "Status badge"], ["card.reply", "Reply time"]]],
    ["community", "Community Badge", [["card.members", "Community text"]]],
  ].forEach(([key, label, fields]) => {
    list.append(h("div", { class: "mascot-floating-row" },
      toggle({ label, checked: m.floatingCards?.[key]?.visible !== false, onChange: (value) => {
        const cards = (m.floatingCards ||= {});
        (cards[key] ||= {}).visible = value;
        change();
      } }),
      h("div", { class: "mascot-floating-fields" }, fields.flatMap(([textKey, name]) => editorField(textKey, name)))
    ));
  });

  return card(null, null,
    h("div", { class: "ad-card-head" },
      h("h3", { class: "ad-card-title" }, "Floating Cards Around Mascot"),
      h("span", { class: "contact-action-badge" }, icon("link"), "Synced with Text Editor")),
    h("p", { class: "ad-card-desc" }, "Show or hide each card and edit its text."),
    segmented({ name: "mascot-card-lang", label: "Floating card text language", value: lang,
      options: [["en", "English"], ["my", "Myanmar"]], onChange: (value) => {
        lang = value;
        Object.entries(inputs).forEach(([locale, fields]) => fields.forEach((field) => { field.hidden = locale !== lang; }));
      } }),
    list
  );
}

export const mascot = {
  id: "mascot",
  icon: "smile",
  group: "content",
  title: "Mascot",
  hideDesc: true,
  render({ content, change, upload, preview, backend }) {
    const m = content.mascot;
    const motion = segmented({ name: "mascot-motion", label: "Motion Style", value: m.animation ?? (m.animate === false ? "none" : "sway"),
      options: [["sway", "Gentle Breathing / Sway"], ["bob", "Floating Bob"], ["none", "Static / Off"]],
      onChange: (value) => { m.animation = value; change(); } });
    const speed = segmented({ name: "mascot-speed", label: "Motion Speed", value: m.speed || "normal",
      options: [["slow", "Slow"], ["normal", "Normal"], ["fast", "Fast"]],
      onChange: (value) => { m.speed = value; change(); } });

    preview({ type: "mm-preview-highlight", prefix: "mascot", label: "Editing: Hero Mascot", scroll: true });
    return h("div", { class: "idn mascot-editor" },
      h("header", { class: "idn-head" }, h("h2", {}, "Hero Mascot & Floating Badges"),
        h("p", {}, "Customize the hero image, framing, idle motion and floating cards. Uploaded images are automatically converted to PNG and WebP.")),
      imageEditor(m, change, upload, backend.demo),
      card("Animation & Motion", null, h("div", { class: "mascot-motion-grid" },
        h("div", { class: "ad-field" }, h("span", { class: "idn-label" }, "Motion Style"), motion),
        h("div", { class: "ad-field" }, h("span", { class: "idn-label" }, "Motion Speed"), speed))),
      floatingEditor(content, change)
    );
  },
};
