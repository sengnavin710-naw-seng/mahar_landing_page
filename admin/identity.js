/* =========================================================
   SITE LOGO & IDENTITY — admin section
   ---------------------------------------------------------
   Card 1 · Logo & Brand Mark : upload (Firebase Storage logos/),
           crop / rotate, remove, size, crop shape, alignment,
           "show site title", alt text
   Card 2 · Browser Tab & Favicon : site title + favicon
           (Firebase Storage favicons/) with a tab mock-up
   All values live in content.brand and flow through the normal
   Save draft / Publish pipeline (Firestore site/draft → published):
     brand = { logo, logoMeta, logoSize, logoShape, logoAlign,
               showTitle, logoAlt, siteTitle, favicon, faviconMeta }
   Every change() pushes the draft to the live preview iframe.
   ========================================================= */
import { h, toast } from "./ui.js";
import { icon } from "./icons.js";

const SITE_ID = window.SITE_ID || "site";
const SIZE_MIN = 24;
const SIZE_MAX = 120;
const resolveSrc = (src) => (/^(https?:|data:|blob:)/.test(src || "") ? src : src ? "../" + src : "");
const brandName = (b) => String(b.name || (b.siteTitle || "").split(/\s+[–—-]\s+/)[0] || "").trim();
const fileNameOf = (url) => {
  if (!url) return "";
  if (url.startsWith("data:")) return "uploaded image";
  try {
    const p = decodeURIComponent(new URL(url, location.href).pathname);
    return p.split("/").pop().replace(/-\d{10,}(\.\w+)$/, "$1"); // strip our timestamp suffix
  } catch {
    return url.split("/").pop();
  }
};
const fmtBytes = (n) => (n > 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

/* read width/height of a File or URL */
function imageSize(src) {
  const isFile = src instanceof Blob;
  const url = isFile ? URL.createObjectURL(src) : src;
  return new Promise((resolve) => {
    const img = new Image();
    const done = (v) => {
      if (isFile) URL.revokeObjectURL(url);
      resolve(v);
    };
    img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => done(null);
    img.src = url;
  });
}

/* ---------------------------------------------------------
   small building blocks
   --------------------------------------------------------- */
/* pill segmented control (radio group). activeSuffix → e.g. "Left (Active)" */
function segmented({ name, value, options, onChange, activeSuffix = "" }) {
  const root = h("div", { class: "idn-seg", role: "radiogroup" });
  const labels = [];
  const paint = (current) => labels.forEach(([val, txt, el]) => (el.textContent = txt + (val === current ? activeSuffix : "")));
  options.forEach(([val, label, ico]) => {
    const id = `${name}-${val}`;
    const input = h("input", { type: "radio", name, id, value: val, class: "idn-seg-input" });
    input.checked = val === value;
    const txt = h("span", {}, label);
    labels.push([val, label, txt]);
    input.addEventListener("change", () => {
      if (!input.checked) return;
      paint(val);
      onChange(val);
    });
    root.append(input, h("label", { for: id, class: "idn-seg-btn" }, ico && icon(ico), txt));
  });
  paint(value);
  return root;
}

function actionBtn(label, ico, onclick, cls = "") {
  return h("button", { type: "button", class: `idn-btn ${cls}`, onclick }, icon(ico), h("span", {}, label));
}

/* upload progress + status line */
function statusLine() {
  const el = h("div", { class: "idn-status", role: "status", "aria-live": "polite" });
  const bar = h("div", { class: "idn-progress", hidden: true }, h("i"));
  const set = (state, text) => {
    el.className = `idn-status is-${state}`;
    el.innerHTML = "";
    if (state === "ok") el.append(icon("checkCircle"), h("span", {}, text));
    else if (state === "error") el.append(icon("alertCircle"), h("span", {}, text));
    else el.append(h("span", {}, text));
  };
  const progress = (p) => {
    bar.hidden = p == null;
    if (p != null) bar.firstChild.style.width = Math.round(p * 100) + "%";
  };
  return { el, bar, set, progress };
}

/* ---------------------------------------------------------
   Crop / Rotate dialog → resolves a square PNG Blob (or null)
   --------------------------------------------------------- */
function cropDialog(src, shape) {
  return new Promise((resolve) => {
    const VIEW = 320, OUT = 512;
    const st = { rot: 0, zoom: 1, x: 0, y: 0 };
    const img = new Image();
    img.crossOrigin = "anonymous";

    const canvas = h("canvas", { width: VIEW, height: VIEW, class: "idn-crop-canvas" });
    const ctx = canvas.getContext("2d");
    const zoom = h("input", { type: "range", min: "1", max: "4", step: "0.01", value: "1", class: "idn-range", "aria-label": "Zoom" });

    function draw(c, size) {
      const k = size / VIEW;
      const rotated = st.rot % 180 !== 0;
      const w = rotated ? img.naturalHeight : img.naturalWidth;
      const hgt = rotated ? img.naturalWidth : img.naturalHeight;
      const base = size / Math.min(w, hgt); // "cover" the square
      c.clearRect(0, 0, size, size);
      c.save();
      c.translate(size / 2 + st.x * k, size / 2 + st.y * k);
      c.rotate((st.rot * Math.PI) / 180);
      c.scale(base * st.zoom, base * st.zoom);
      c.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      c.restore();
    }
    const redraw = () => draw(ctx, VIEW);

    /* drag to reposition */
    let drag = null;
    canvas.addEventListener("pointerdown", (e) => {
      drag = { x: e.clientX - st.x, y: e.clientY - st.y };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag) return;
      st.x = e.clientX - drag.x;
      st.y = e.clientY - drag.y;
      redraw();
    });
    canvas.addEventListener("pointerup", () => (drag = null));
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      st.zoom = Math.min(4, Math.max(1, st.zoom - e.deltaY * 0.002));
      zoom.value = st.zoom;
      redraw();
    }, { passive: false });
    zoom.addEventListener("input", () => {
      st.zoom = Number(zoom.value);
      redraw();
    });

    const close = (result) => {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
      resolve(result);
    };
    const onKey = (e) => e.key === "Escape" && close(null);
    document.addEventListener("keydown", onKey);

    const apply = () => {
      const out = document.createElement("canvas");
      out.width = out.height = OUT;
      draw(out.getContext("2d"), OUT);
      try {
        out.toBlob((blob) => close(blob), "image/png");
      } catch {
        toast("This image can't be edited here (blocked by the image host). Upload the file again instead.", "error");
        close(null);
      }
    };

    const overlay = h(
      "div",
      { class: "idn-crop", role: "dialog", "aria-modal": "true", "aria-label": "Crop and rotate logo" },
      h(
        "div",
        { class: "idn-crop-panel" },
        h("div", { class: "idn-crop-head" }, h("h3", {}, "Crop / Rotate"), h("button", { type: "button", class: "idn-icon-btn", "aria-label": "Close", onclick: () => close(null) }, icon("x"))),
        h("div", { class: `idn-crop-stage is-${shape}` }, canvas, h("div", { class: "idn-crop-mask", "aria-hidden": "true" })),
        h("p", { class: "idn-help" }, "Drag to reposition · scroll or use the slider to zoom"),
        h(
          "div",
          { class: "idn-crop-tools" },
          h("button", { type: "button", class: "idn-icon-btn", title: "Rotate left", onclick: () => ((st.rot = (st.rot + 270) % 360), redraw()) }, icon("rotateCcw")),
          zoom,
          h("button", { type: "button", class: "idn-icon-btn", title: "Rotate right", onclick: () => ((st.rot = (st.rot + 90) % 360), redraw()) }, icon("rotateCw"))
        ),
        h(
          "div",
          { class: "idn-crop-foot" },
          h("button", { type: "button", class: "idn-btn", onclick: () => close(null) }, "Cancel"),
          h("button", { type: "button", class: "idn-btn idn-btn--primary", onclick: apply }, icon("check"), h("span", {}, "Apply & upload"))
        )
      )
    );
    overlay.addEventListener("pointerdown", (e) => e.target === overlay && close(null));
    document.body.append(overlay);

    img.onload = redraw;
    img.onerror = () => {
      toast("Could not load the image for editing.", "error");
      close(null);
    };
    img.src = src;
  });
}

/* ---------------------------------------------------------
   SECTION
   --------------------------------------------------------- */
export const identity = {
  id: "logo",
  short: "Logo",
  icon: "image",
  group: "content",
  title: "Logo", // top bar; the big heading is rendered inside the panel
  hideDesc: true,
  preview: "#home",

  render({ content: c, change, upload }) {
    const b = c.brand;
    if (b.logoSize == null) b.logoSize = 72;
    if (!b.logoShape) b.logoShape = "round";
    if (!b.logoAlign) b.logoAlign = "left";

    /* ===================== CARD 1 · LOGO & BRAND MARK ===================== */
    const logoInput = h("input", { type: "file", id: "logo-input", accept: "image/*", hidden: true });
    const preview = h("div", { class: "idn-logo-preview" });
    const roundBadge = h("span", { class: "badge-round" });
    const fileName = h("div", { class: "idn-file" });
    const fileDims = h("div", { class: "idn-dims" });
    const logoStatus = statusLine();
    const cropBtn = actionBtn("Crop / Rotate", "crop", () => editLogo());
    const removeBtn = actionBtn("Remove", "trash", () => removeLogo(), "idn-btn--danger");

    function paintLogo() {
      preview.innerHTML = "";
      preview.dataset.shape = b.logoShape;
      roundBadge.textContent = { round: "Round crop active", square: "Square crop active", original: "Original shape" }[b.logoShape];
      roundBadge.hidden = !b.logo;
      cropBtn.disabled = removeBtn.disabled = !b.logo;
      if (b.logo) preview.append(h("img", { src: resolveSrc(b.logo), alt: b.logoAlt || "Logo preview" }));
      else preview.append(h("span", { class: "idn-logo-empty" }, icon("image"), "No logo"));

      const m = b.logoMeta;
      if (!b.logo) {
        fileName.textContent = "No logo uploaded";
        fileDims.textContent = "The site shows the title text instead";
      } else if (m) {
        fileName.textContent = m.name || fileNameOf(b.logo);
        fileDims.textContent = `${m.width} × ${m.height} px${m.size ? " · " + fmtBytes(m.size) : ""}`;
      } else {
        fileName.textContent = fileNameOf(b.logo);
        fileDims.textContent = "";
        imageSize(resolveSrc(b.logo)).then((s) => s && b.logo && !b.logoMeta && (fileDims.textContent = `${s.width} × ${s.height} px`));
      }
    }

    async function uploadLogo(file, name) {
      const size = await imageSize(file);
      if (size && (size.width < 128 || size.height < 128)) toast(`Small image (${size.width}×${size.height}). 256×256 px or larger looks sharper.`, "info");
      logoStatus.set("busy", "Uploading…");
      logoStatus.progress(0);
      try {
        const url = await upload(file, { folder: "logos", name: `${SITE_ID}_logo`, onProgress: logoStatus.progress });
        b.logo = url;
        b.logoMeta = { name: name || file.name, width: size ? size.width : 0, height: size ? size.height : 0, size: file.size };
        logoStatus.set("ok", "Uploaded successfully");
        paintLogo();
        change();
      } catch (err) {
        logoStatus.set("error", "Upload failed: " + (err.message || err));
      } finally {
        logoStatus.progress(null);
      }
    }

    logoInput.addEventListener("change", () => {
      const f = logoInput.files[0];
      logoInput.value = "";
      if (f) uploadLogo(f);
    });

    async function editLogo() {
      if (!b.logo) return;
      const blob = await cropDialog(resolveSrc(b.logo), b.logoShape);
      if (!blob) return;
      const base = (b.logoMeta && b.logoMeta.name ? b.logoMeta.name : "logo").replace(/\.\w+$/, "");
      uploadLogo(new File([blob], `${base}.png`, { type: "image/png" }), `${base}.png`);
    }

    function removeLogo() {
      if (!b.logo || !confirm("Remove the logo? The site will show the title text instead.")) return;
      b.logo = "";
      b.logoMeta = null;
      logoStatus.set("idle", "Logo removed — remember to Save / Publish");
      paintLogo();
      change();
    }

    /* --- Logo Size --- */
    const sizeVal = h("span", { id: "size-val" }, `${b.logoSize} px`);
    const sizeBig = h("span", { class: "idn-size-big" }, `${b.logoSize} px`);
    const slider = h("input", { type: "range", id: "logo-size-slider", class: "idn-range", min: SIZE_MIN, max: SIZE_MAX, step: 1, "aria-label": "Logo size in pixels" });
    slider.value = b.logoSize;
    const fill = (v) => slider.style.setProperty("--fill", ((v - SIZE_MIN) / (SIZE_MAX - SIZE_MIN)) * 100 + "%");
    const setSize = (v) => {
      v = Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(Number(v) || 0)));
      b.logoSize = v;
      slider.value = v;
      sizeVal.textContent = sizeBig.textContent = `${v} px`;
      fill(v);
      change();
    };
    fill(b.logoSize);
    slider.addEventListener("input", () => setSize(slider.value));

    /* --- Show title / Alt --- */
    const titleSub = h("small", {}, `Display “${brandName(b) || "site title"}” text beside logo`);
    const showTitle = h("input", { type: "checkbox", id: "show-title-toggle", class: "idn-switch-input" });
    showTitle.checked = !!b.showTitle;
    showTitle.addEventListener("change", () => {
      b.showTitle = showTitle.checked;
      change();
    });

    const alt = h("input", { type: "text", id: "logo-alt-input", class: "idn-input", placeholder: "e.g. Mahar Maung logo" });
    alt.value = b.logoAlt || "";
    alt.addEventListener("input", () => {
      b.logoAlt = alt.value;
      change();
    });

    const card1 = h(
      "section",
      { class: "ad-card card-container idn-card" },
      h("div", { class: "idn-card-head" }, h("h3", { class: "ad-card-title" }, "Logo & Brand Mark"), h("p", {}, "Shown in top navigation. Recommended square image, 256×256 px or larger (PNG, JPG, SVG).")),

      /* upload box: tile + file info + actions */
      h(
        "div",
        { class: "logo-upload-box" },
        preview,
        h(
          "div",
          { class: "idn-logo-info" },
          roundBadge,
          h("div", {}, fileName, fileDims),
          logoStatus.el,
          logoStatus.bar,
          h(
            "div",
            { class: "idn-btn-group" },
            actionBtn("Change image", "upload", () => logoInput.click(), "idn-btn--primary"),
            cropBtn,
            removeBtn
          ),
          logoInput
        )
      ),

      /* Logo Adjustments: [size | shape | alignment] + [toggle | alt text] */
      h("h4", { class: "idn-sub" }, "Logo Adjustments"),
      h(
        "div",
        { class: "adjustments-grid" },
        h(
          "div",
          { class: "idn-control" },
          h(
            "div",
            { class: "idn-size-head" },
            h("div", {}, h("label", { class: "idn-label", for: "logo-size-slider" }, "Logo Size"), h("small", { class: "idn-help" }, "Size (Width): ", sizeVal)),
            h(
              "div",
              { class: "idn-size-ctrl" },
              sizeBig,
              h("button", { type: "button", id: "btn-dec", class: "idn-step", "aria-label": "Smaller", onclick: () => setSize(b.logoSize - 4) }, icon("minus")),
              h("button", { type: "button", id: "btn-inc", class: "idn-step", "aria-label": "Larger", onclick: () => setSize(b.logoSize + 4) }, icon("plus"))
            )
          ),
          slider,
          h("div", { class: "idn-range-ends" }, h("span", {}, `${SIZE_MIN}px`), h("span", {}, `${SIZE_MAX}px`))
        ),
        h(
          "div",
          { class: "idn-control" },
          h("span", { class: "idn-label" }, "Crop Shape"),
          segmented({
            name: "crop-shape",
            value: b.logoShape,
            options: [["round", "Round", "dot"], ["square", "Square", "squareDot"], ["original", "Original", "rectangle"]],
            onChange: (v) => {
              b.logoShape = v;
              paintLogo();
              change();
            },
          })
        ),
        h(
          "div",
          { class: "idn-control" },
          h("span", { class: "idn-label" }, "Position & Alignment"),
          segmented({
            name: "logo-align",
            value: b.logoAlign,
            options: [["left", "Left", "alignLeft"], ["center", "Center", "alignCenter"]],
            activeSuffix: " (Active)",
            onChange: (v) => {
              b.logoAlign = v;
              change();
            },
          })
        ),
        h(
          "label",
          { class: "toggle-control", for: "show-title-toggle" },
          h("span", { class: "idn-toggle-text" }, h("strong", {}, "Show site title next to logo"), titleSub),
          showTitle,
          h("span", { class: "idn-switch", "aria-hidden": "true" })
        ),
        h(
          "div",
          { class: "input-group idn-span-2" },
          h("label", { class: "idn-label", for: "logo-alt-input" }, "Alt Text (for SEO)"),
          alt,
          h("small", { class: "idn-help" }, "Brief description of the logo for accessibility and search engines")
        )
      )
    );

    /* ===================== CARD 2 · BROWSER TAB & FAVICON ===================== */
    const titleInput = h("input", { type: "text", id: "site-title-input", class: "idn-input" });
    titleInput.value = b.siteTitle || "";
    const tabIcon = h("span", { class: "idn-tab-icon" });
    const tabTitle = h("span", { class: "idn-tab-title" });
    const favInput = h("input", { type: "file", id: "favicon-input", accept: "image/png,image/x-icon,image/vnd.microsoft.icon,image/svg+xml,image/*", hidden: true });
    const favStatus = statusLine();
    const favRemove = actionBtn("Remove", "trash", () => removeFavicon(), "idn-btn--danger");

    function paintTab() {
      tabTitle.textContent = b.siteTitle || "Untitled";
      tabIcon.innerHTML = "";
      tabIcon.classList.toggle("is-empty", !b.favicon);
      if (b.favicon) tabIcon.append(h("img", { src: resolveSrc(b.favicon), alt: "" }));
      favRemove.disabled = !b.favicon;
      titleSub.textContent = `Display “${brandName(b) || "site title"}” text beside logo`;
    }

    titleInput.addEventListener("input", () => {
      b.siteTitle = titleInput.value;
      paintTab();
      change();
    });

    favInput.addEventListener("change", async () => {
      const f = favInput.files[0];
      favInput.value = "";
      if (!f) return;
      const size = await imageSize(f);
      favStatus.set("busy", "Uploading…");
      favStatus.progress(0);
      try {
        b.favicon = await upload(f, { folder: "favicons", name: `${SITE_ID}_favicon`, onProgress: favStatus.progress });
        b.faviconMeta = { name: f.name, width: size ? size.width : 0, height: size ? size.height : 0, size: f.size };
        favStatus.set("ok", `Uploaded successfully${size ? ` · ${size.width} × ${size.height} px` : ""}`);
        paintTab();
        change();
      } catch (err) {
        favStatus.set("error", "Upload failed: " + (err.message || err));
      } finally {
        favStatus.progress(null);
      }
    });

    function removeFavicon() {
      if (!b.favicon) return;
      b.favicon = "";
      b.faviconMeta = null;
      favStatus.set("idle", "Favicon removed — browsers will show their default icon");
      paintTab();
      change();
    }

    const card2 = h(
      "section",
      { class: "ad-card card-container idn-card" },
      h("div", { class: "idn-card-head" }, h("h3", { class: "ad-card-title" }, "Browser Tab & Favicon")),
      h(
        "div",
        { class: "idn-tab-grid" },
        h(
          "div",
          { class: "input-group" },
          h("label", { class: "idn-label", for: "site-title-input" }, "Site Title"),
          titleInput,
          h("small", { class: "idn-help" }, "Displayed in browser tabs, bookmarks, and search engine results.")
        ),
        h(
          "div",
          { class: "favicon-section" },
          h("span", { class: "idn-label" }, "Favicon (Optional)"),
          h("small", { class: "idn-help" }, "Icon displayed in browser tab (recommended 32×32 px, PNG/ICO)."),
          h(
            "div",
            { class: "idn-fav-row" },
            h("div", { class: "tab-mockup", "aria-label": "Browser tab preview" }, tabIcon, tabTitle, h("span", { class: "idn-tab-x", "aria-hidden": "true" }, "✕")),
            actionBtn("Upload Favicon", "upload", () => favInput.click()),
            favRemove,
            favInput
          ),
          favStatus.el,
          favStatus.bar
        )
      )
    );

    paintLogo();
    paintTab();
    if (b.logo) logoStatus.set("ok", b.logoMeta ? "Uploaded successfully" : "Logo is set");

    return h(
      "div",
      { class: "idn" },
      h("header", { class: "idn-head" }, h("h2", {}, "Site Logo & Identity"), h("p", {}, "Configure your website's logo, appearance on the navigation bar, and browser tab.")),
      card1,
      card2
    );
  },
};
