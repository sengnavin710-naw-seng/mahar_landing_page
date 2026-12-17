import { h, text, select, toggle, bilingualFn, toast } from "./ui.js";
import { icon } from "./icons.js";

const { platforms, channelUrl, platformAction } = window.ContactSettings;

function contactField(label, control, hint) {
  return h("label", { class: "ad-field" },
    h("span", { class: "ad-label" }, label), control,
    hint && h("small", { class: "ad-hint" }, hint)
  );
}

function platformCard(key, meta, channels, change, upload) {
  const defaults = platforms[key];
  const source = () => {
    const src = meta.icon || defaults.icon;
    return /^(https?:|data:image\/|blob:)/i.test(src) ? src : "../" + src;
  };
  const headerIcon = h("img", { class: "contact-platform-icon", src: source(), alt: "" });
  const iconPreview = h("img", { class: "contact-icon-preview", src: source(), alt: "" });
  const badge = h("span", { class: "contact-action-badge", "aria-live": "polite" });
  const actionHint = h("small", { class: "ad-hint contact-action-hint", id: "contact-hint-" + key });
  const modeInputs = new Map();

  function update() {
    const { available, mode, visible } = platformAction(meta, channels, key);
    const count = available.length;
    const countLabel = count + (count === 1 ? " Channel" : " Channels");
    badge.replaceChildren(
      icon(mode === "picker" ? "list" : "zap"),
      meta.enabled === false ? "Disabled" : !visible ? "Hidden · No enabled links" :
        mode === "picker" ? countLabel + " · Opens Picker Menu" : "Direct Link · " + countLabel
    );
    badge.classList.toggle("is-muted", !visible);
    modeInputs.forEach((input, value) => { input.checked = value === mode; });
    actionHint.textContent = mode === "picker"
      ? "Users choose from the enabled channels."
      : count > 1 ? "Direct Link opens the first enabled channel. Reorder channels to change it."
        : "Opens the enabled channel directly.";
    actionHint.classList.toggle("is-warning", mode === "direct" && count > 1);
  }

  function changed() {
    update();
    change();
  }

  const fileInput = h("input", { type: "file", accept: "image/*", hidden: true });
  const uploadStatus = h("small", { class: "ad-hint", role: "status", hidden: true });
  const changeIcon = h("button", { type: "button", class: "ad-btn ad-btn--sm", onclick: () => fileInput.click() },
    icon("upload"), "Change Icon");
  const resetIcon = h("button", {
    type: "button", class: "contact-reset", onclick: () => {
      meta.icon = defaults.icon;
      uploadStatus.hidden = true;
      refreshIcon();
      changed();
    },
  }, "Reset");

  function refreshIcon() {
    headerIcon.src = iconPreview.src = source();
    resetIcon.disabled = !meta.icon || meta.icon === defaults.icon;
  }
  refreshIcon();

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file || changeIcon.disabled) return;
    changeIcon.disabled = resetIcon.disabled = true;
    uploadStatus.textContent = "Uploading icon…";
    uploadStatus.hidden = false;
    try {
      meta.icon = await upload(file, { folder: "icons", name: "contact_" + key });
      uploadStatus.textContent = "Icon uploaded";
      changed();
    } catch (error) {
      uploadStatus.textContent = error.message || "Icon upload failed";
    } finally {
      changeIcon.disabled = false;
      refreshIcon();
    }
  });

  const modes = h("div", { class: "contact-modes", role: "radiogroup", "aria-label": "Click Action", "aria-describedby": actionHint.id });
  [
    ["direct", "zap", "Direct Link", "(1 link)"],
    ["picker", "list", "Multiple Channels", "(Opens menu)"],
  ].forEach(([value, symbol, label, hint]) => {
    const input = h("input", { class: "idn-seg-input", type: "radio", name: "contact-mode-" + key, value });
    input.addEventListener("change", () => {
      if (!input.checked) return;
      meta.clickAction = value;
      changed();
    });
    modeInputs.set(value, input);
    modes.append(h("label", { class: "contact-mode" }, input,
      h("span", { class: "contact-mode-label" }, icon(symbol), h("span", {}, label, h("small", {}, hint)))));
  });

  const rows = h("div", { class: "contact-channel-list" });
  const reorderStatus = h("span", { class: "contact-sr-only", role: "status" });
  let dragged = null;

  function move(channel, to, focus = false) {
    const from = channels.indexOf(channel);
    if (from < 0 || to < 0 || to >= channels.length || from === to) return;
    const [item] = channels.splice(from, 1);
    channels.splice(to, 0, item);
    drawRows();
    if (focus) rows.children[to].querySelector(".contact-grip").focus();
    reorderStatus.textContent = (item.title_en || "Channel") + " moved to position " + (to + 1);
    changed();
  }

  function drawRows() {
    rows.replaceChildren();
    channels.forEach((channel, index) => {
      const fieldName = defaults.name + " channel " + (index + 1);
      const grip = h("button", {
        type: "button", class: "contact-grip", draggable: true,
        "aria-label": "Reorder " + fieldName, title: "Drag or use the Up and Down arrow keys",
        ondragstart: (event) => {
          dragged = channel;
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", key);
        },
        ondragend: () => {
          dragged = null;
          rows.querySelector(".is-drop-target")?.classList.remove("is-drop-target");
        },
        onkeydown: (event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          move(channel, index + (event.key === "ArrowUp" ? -1 : 1), true);
        },
      }, icon("grip"));

      const name = h("input", {
        class: "ad-input", type: "text", placeholder: "Channel Name", "aria-label": fieldName + " name",
        value: channel.title_en || "", oninput: (event) => { channel.title_en = event.target.value; changed(); },
      });

      const link = h("input", {
        class: "ad-input", type: "text", placeholder: "Link / Username", "aria-label": fieldName + " link",
        value: channel.url || "", autocapitalize: "off", spellcheck: "false",
      });
      const linkError = h("small", { id: "contact-link-error-" + key + "-" + index, class: "contact-link-error", hidden: true },
        "Enter a valid link or @username.");
      link.setAttribute("aria-describedby", linkError.id);
      const checkLink = () => {
        const invalid = !!link.value.trim() && !channelUrl(link.value, key);
        linkError.hidden = !invalid;
        link.setAttribute("aria-invalid", String(invalid));
      };
      link.addEventListener("input", () => {
        channel.url = link.value;
        checkLink();
        changed();
      });
      checkLink();

      const enabled = h("input", { type: "checkbox", class: "idn-switch-input", "aria-label": "Enable " + fieldName });
      enabled.checked = channel.enabled === true;
      enabled.addEventListener("change", () => {
        channel.enabled = enabled.checked;
        changed();
      });

      const row = h("div", {
        class: "contact-channel-row",
        ondragover: (event) => {
          if (!dragged || dragged === channel) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          row.classList.add("is-drop-target");
        },
        ondragleave: (event) => {
          if (!row.contains(event.relatedTarget)) row.classList.remove("is-drop-target");
        },
        ondrop: (event) => {
          if (!dragged) return;
          event.preventDefault();
          const item = dragged;
          dragged = null;
          row.classList.remove("is-drop-target");
          move(item, index);
        },
      },
        grip,
        name,
        h("div", { class: "contact-channel-link" }, link, linkError),
        h("label", { class: "contact-channel-switch" }, enabled, h("span", { class: "idn-switch", "aria-hidden": "true" })),
        h("button", {
          type: "button", class: "ad-icon-btn ad-icon-btn--danger", "aria-label": "Delete " + fieldName,
          onclick: () => {
            channels.splice(index, 1);
            drawRows();
            (rows.children[Math.min(index, channels.length - 1)]?.querySelector(".contact-grip") || add).focus();
            changed();
          },
        }, icon("trash")),
        h("details", { class: "contact-channel-details" },
          h("summary", {}, "Translation and status"),
          h("div", { class: "ad-grid-2" },
            text({ label: "Name (MY)", value: channel.title_my, onChange: (value) => { channel.title_my = value; change(); } }),
            select({ label: "Status", value: channel.status, options: ["Active", "Online"], onChange: (value) => { channel.status = value; change(); } })
          )
        )
      );
      rows.append(row);
    });
  }

  const add = h("button", {
    type: "button", class: "ad-btn ad-btn--sm contact-add", onclick: () => {
      channels.push({ title_en: "", title_my: "", url: "", enabled: true, status: "Active" });
      drawRows();
      rows.lastElementChild.querySelector("input").focus();
      changed();
    },
  }, icon("plus"), "Add New Channel");

  drawRows();
  update();

  return h("section", { class: "ad-card platform-card" },
    h("header", { class: "contact-card-header" },
      headerIcon,
      h("div", { class: "contact-platform-name" },
        h("h3", { class: "ad-card-title" }, defaults.name),
        toggle({ label: "Enabled", checked: meta.enabled !== false, onChange: (value) => { meta.enabled = value; changed(); } })
      ),
      badge
    ),
    h("div", { class: "contact-customization-row" },
      contactField("Button Text", h("input", {
        type: "text", class: "ad-input", value: meta.name ?? defaults.name, oninput: (event) => { meta.name = event.target.value; changed(); },
      }), "Text shown on button"),
      h("div", { class: "ad-field" },
        h("span", { class: "ad-label" }, "Button Icon"),
        h("div", { class: "contact-icon-controls" }, iconPreview, h("div", {}, changeIcon, resetIcon)),
        fileInput, uploadStatus
      ),
      h("div", { class: "ad-field" }, h("span", { class: "ad-label" }, "Click Action"), modes, actionHint)
    ),
    h("div", { class: "contact-channels" },
      h("h4", {}, "Channels (reorder & edit links)"), rows, add, reorderStatus
    )
  );
}

export const contact = {
  id: "contact",
  icon: "message",
  group: "content",
  badge: ({ contact: { platforms: configured, channels } }) => Object.keys(platforms).reduce((count, key) => {
    const action = platformAction(configured[key], channels[key], key);
    return count + (action.visible ? action.available.length : 0);
  }, 0),
  title: "Contact Buttons",
  hideDesc: true,
  render({ content: { contact: data }, change, upload, preview }) {
    const highlight = (scroll) => preview({
      type: "mm-preview-highlight", prefix: "contact-buttons", label: "Editing: Contact Buttons", scroll,
    });
    const modalField = (label, property, status = false) => {
      const fields = (lang) => {
        const modal = (data.modal[lang] ||= {});
        return status ? (modal.status ||= {}) : modal;
      };
      return bilingualFn({
        label, get: (lang) => fields(lang)[property],
        set: (lang, value) => { fields(lang)[property] = value; change(); },
      });
    };
    const cards = Object.keys(platforms).map((key) => platformCard(
      key, (data.platforms[key] ||= {}), (data.channels[key] ||= []), change, upload
    ));
    const pickerFields = h("div", { class: "contact-picker-fields" },
      modalField("Badge on button", "badge"), modalField("Title (gold part)", "titleGold"),
      modalField("Title (white part)", "titleRest"), modalField("Footer caption", "footer"),
      modalField("Close button label", "close"), modalField("Status: Active", "Active", true),
      modalField("Status: Online", "Online", true)
    );
    const pickerPanel = h("div", { class: "ad-accordion-panel", id: "contact-picker-panel", inert: true, "aria-hidden": "true" },
      h("div", { class: "ad-accordion-inner" }, pickerFields)
    );
    const pickerHeader = h("button", {
      type: "button", class: "txe-acc-head",
      "aria-controls": pickerPanel.id, "aria-expanded": "false",
      onclick: () => {
        const open = settings.classList.toggle("is-open");
        pickerHeader.setAttribute("aria-expanded", String(open));
        pickerPanel.setAttribute("aria-hidden", String(!open));
        pickerPanel.inert = !open;
      },
    }, h("span", { class: "txe-acc-text" }, "Picker texts"), icon("chevronRight", "txe-acc-chev"));
    const settings = h("section", { class: "ad-card contact-picker-settings" }, pickerHeader, pickerPanel);
    highlight(true);
    return h("div", { class: "contact-editor", onfocusin: () => highlight(false) },
      h("header", { class: "contact-editor-header" },
        h("div", { id: "contactHeading" }, h("h2", {}, "Contact Buttons")),
        h("p", {}, "Manage your contact buttons (Telegram, Facebook, LINE). Customize button labels, icons, click behavior, and direct chat links.")
      ),
      cards, settings
    );
  },
};
