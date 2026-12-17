/* =========================================================
   ADMIN SECTIONS — one editor per sidebar menu
   Each section: { id, icon, title, desc, preview (site anchor),
                   ownerOnly?, render(ctx) → Node }
   ctx = { content, change(), upload(file), role, isOwner,
           backend, rerender(), loadContent(obj) }
   ========================================================= */
import { h, card, text, select, image, list, toast } from "./ui.js";
import { identity } from "./identity.js";
import { texts } from "./texts.js";

import { contact } from "./contact.js";
import { mascot } from "./mascot.js";
import { leagues } from "./leagues.js";
import { odds } from "./odds.js";
import { faq } from "./faq.js";

/* LOGO & IDENTITY → see identity.js */

/* ---------------------------------------------------------
   TEXTS (i18n dictionaries)
   --------------------------------------------------------- */
/* → see texts.js (Website Text Editor) */

/* ---------------------------------------------------------
   THEME
   --------------------------------------------------------- */
const theme = {
  id: "theme",
  icon: "palette",
  group: "appearance",
  title: "Theme",
  desc: "Customize brand colors across your website or choose a preset palette.",
  preview: "#home",
  render({ content: c, change, rerender }) {
    const t = c.theme;
    const D = (window.DEFAULT_CONTENT && window.DEFAULT_CONTENT.theme) || {};
    const presets = [
      { id: "classic-dark", name: "Classic Dark", colors: { bg: "#210806", brown: "#3D1005", gold: "#FFCC00", copper: "#BC5515", cream: "#FFF1D6" }, dots: ["#210806", "#FFCC00", "#BC5515"] },
      { id: "deep-amber", name: "Deep Amber", colors: { bg: "#1C100B", brown: "#382014", gold: "#D9822B", copper: "#A94F20", cream: "#F6E6CF" }, dots: ["#1C100B", "#D9822B", "#F6E6CF"] },
      { id: "pure-midnight", name: "Pure Midnight", colors: { bg: "#090B12", brown: "#171A24", gold: "#F4C430", copper: "#4267B2", cream: "#F1F3F8" }, dots: ["#090B12", "#F4C430", "#F1F3F8"] },
      { id: "warm-copper", name: "Warm Copper", colors: { bg: "#1B0D09", brown: "#35170F", gold: "#E6A23C", copper: "#C45D35", cream: "#F7E5D8" }, dots: ["#C45D35", "#E6A23C", "#F7E5D8"] },
    ];
    const fields = [
      ["bg", "Background", "Page backdrop"],
      ["brown", "Cards & Panels", "Section cards & panels"],
      ["gold", "Primary Gold", "Buttons, headings & links"],
      ["copper", "Copper Accents", "Numbers, tags & highlights"],
      ["cream", "Text Cream", "Body text & readable content"],
    ];
    const validHex = (value) => /^#[0-9a-f]{6}$/i.test(value);
    const normalized = (value, fallback) => validHex(value || "") ? value : fallback;
    const samePreset = (preset) => fields.every(([key]) => normalized(t[key], D[key])?.toUpperCase() === preset.colors[key].toUpperCase());
    const values = fields.map(([key]) => normalized(t[key], D[key] || "#000000"));
    const presetButtons = presets.map((preset) => h("button", {
      type: "button",
      class: "theme-preset" + (samePreset(preset) ? " is-active" : ""),
      "aria-pressed": String(samePreset(preset)),
      onclick: () => {
        Object.assign(t, preset.colors);
        change();
        rerender();
      },
    },
    h("span", { class: "theme-preset-name" }, preset.name, samePreset(preset) && h("span", { class: "theme-preset-active" }, "Active")),
    h("span", { class: "theme-preset-dots", "aria-hidden": "true" }, preset.dots.map((dot) => h("i", { style: { backgroundColor: dot } })))));

    const colorFields = fields.map(([key, label, hint], index) => {
      const picker = h("input", { type: "color", class: "theme-color-picker", value: values[index], "aria-label": `${label} color picker` });
      const hex = h("input", { type: "text", class: "ad-input theme-hex", value: values[index], maxlength: "7", spellcheck: "false", "aria-label": `${label} hex color`, inputmode: "text" });
      const swatch = h("label", { class: "theme-swatch", title: `Choose ${label} color`, style: { backgroundColor: values[index] } }, picker);
      picker.addEventListener("input", () => {
        hex.value = picker.value.toUpperCase();
        swatch.style.backgroundColor = picker.value;
        t[key] = picker.value.toUpperCase();
        change();
      });
      hex.addEventListener("input", () => {
        const valid = validHex(hex.value);
        hex.classList.toggle("is-invalid", !valid);
        hex.setAttribute("aria-invalid", String(!valid));
        if (!valid) return;
        hex.value = hex.value.toUpperCase();
        picker.value = hex.value;
        swatch.style.backgroundColor = hex.value;
        t[key] = hex.value;
        change();
      });
      return h("div", { class: "theme-color-field" },
        h("span", { class: "theme-color-label" }, label),
        h("span", { class: "theme-color-control" }, swatch, hex),
        h("small", { class: "ad-hint" }, hint));
    });
    return h(
      "div", { class: "theme-editor" },
      card("Quick Presets", h("p", { class: "theme-card-sub" }, "Apply a curated color scheme with one click"),
        h("div", { class: "theme-presets" }, presetButtons)),
      card("Brand Colours", h("p", { class: "theme-card-sub" }, "Choose a color swatch or enter a hex code. Changes appear in the live preview."),
        h("div", { class: "theme-colors" }, colorFields)),
      h("button", {
          type: "button",
          class: "ad-btn theme-reset",
          onclick: () => {
            for (const [key] of fields) t[key] = D[key];
            change();
            rerender();
          },
        }, "↺  Reset to Default Colours")
    );
  },
};

/* ---------------------------------------------------------
   ADMINS (owner only)
   --------------------------------------------------------- */
const admins = {
  id: "admins",
  icon: "users",
  group: "manage",
  title: "Admins",
  desc: "Who can log in. Owner = full access & publish. Editor = edit + submit for review.",
  ownerOnly: true,
  render({ backend, user, rerender }) {
    const tableBox = h("div", { class: "ad-table-box" }, h("p", { class: "ad-muted" }, "Loading…"));
    const load = async () => {
      try {
        const rows = await backend.listAdmins();
        tableBox.innerHTML = "";
        tableBox.append(
          h(
            "table",
            { class: "ad-table" },
            h("thead", {}, h("tr", {}, h("th", {}, "Name / Email"), h("th", {}, "Role"), h("th", {}, ""))),
            h(
              "tbody",
              {},
              rows.map((a) => {
                const self = a.uid === user.uid;
                const roleSel = h("select", { class: "ad-input ad-input--sm", disabled: self }, ["owner", "editor"].map((r) => h("option", { value: r }, r)));
                roleSel.value = a.role;
                roleSel.addEventListener("change", async () => {
                  try {
                    await backend.setAdmin(a.uid, { ...a, role: roleSel.value });
                    toast("Role updated", "success");
                  } catch (e) {
                    toast(e.message, "error");
                  }
                });
                return h(
                  "tr",
                  {},
                  h("td", {}, h("strong", {}, a.name || "—"), h("br"), h("small", { class: "ad-muted" }, a.email || a.uid), self && h("span", { class: "ad-pill" }, "you")),
                  h("td", {}, roleSel),
                  h(
                    "td",
                    { class: "ad-td-actions" },
                    a.email &&
                      h("button", {
                        class: "ad-btn ad-btn--ghost ad-btn--sm",
                        onclick: async () => {
                          try {
                            await backend.resetPassword(a.email);
                            toast("Password reset email sent", "success");
                          } catch (e) {
                            toast(e.message, "error");
                          }
                        },
                      }, "Reset password"),
                    !self &&
                      h("button", {
                        class: "ad-btn ad-btn--danger ad-btn--sm",
                        onclick: async () => {
                          if (!confirm(`Remove access for ${a.email || a.uid}?`)) return;
                          try {
                            await backend.removeAdmin(a.uid);
                            toast("Access removed", "success");
                            load();
                          } catch (e) {
                            toast(e.message, "error");
                          }
                        },
                      }, "Remove")
                  )
                );
              })
            )
          )
        );
      } catch (e) {
        tableBox.innerHTML = "";
        tableBox.append(h("p", { class: "ad-error" }, e.message));
      }
    };
    load();

    const f = { name: "", email: "", password: "", role: "editor" };
    const form = h(
      "form",
      {
        class: "ad-form",
        onsubmit: async (e) => {
          e.preventDefault();
          if (f.password.length < 8) return toast("Password must be at least 8 characters", "error");
          const btn = form.querySelector("button[type=submit]");
          btn.disabled = true;
          try {
            await backend.createAdmin(f);
            toast(`Admin ${f.email} created`, "success");
            form.reset();
            load();
          } catch (err) {
            toast(err.message, "error");
          } finally {
            btn.disabled = false;
          }
        },
      },
      h(
        "div",
        { class: "ad-grid-2" },
        text({ label: "Name", value: "", onChange: (v) => (f.name = v) }),
        text({ label: "Email", type: "email", value: "", onChange: (v) => (f.email = v.trim()) }),
        text({ label: "Temporary password (min 8)", type: "password", value: "", onChange: (v) => (f.password = v) }),
        select({ label: "Role", value: "editor", options: [["editor", "Editor"], ["owner", "Owner"]], onChange: (v) => (f.role = v) })
      ),
      h("button", { type: "submit", class: "ad-btn ad-btn--gold" }, "+ Create admin")
    );

    return h("div", {}, card("Current admins", null, tableBox), card("Add admin", "Creates a login account. Share the email + temporary password; they can change it via “Reset password”.", form));
  },
};

/* ---------------------------------------------------------
   HISTORY & BACKUP
   --------------------------------------------------------- */
const history = {
  id: "history",
  icon: "history",
  group: "manage",
  title: "History",
  desc: "Published versions, rollback and JSON backup.",
  render({ backend, isOwner, loadContent, content }) {
    const box = h("div", {}, h("p", { class: "ad-muted" }, "Loading…"));
    (async () => {
      try {
        const rows = await backend.listHistory();
        box.innerHTML = "";
        if (!rows.length) return box.append(h("p", { class: "ad-muted" }, "Nothing published yet."));
        box.append(
          h(
            "table",
            { class: "ad-table" },
            h("thead", {}, h("tr", {}, h("th", {}, "Published"), h("th", {}, "By"), h("th", {}, ""))),
            h(
              "tbody",
              {},
              rows.map((r) =>
                h(
                  "tr",
                  {},
                  h("td", {}, r.date ? r.date.toLocaleString() : "—"),
                  h("td", {}, r.by || "—"),
                  h(
                    "td",
                    { class: "ad-td-actions" },
                    h("button", { class: "ad-btn ad-btn--ghost ad-btn--sm", onclick: () => download(r.json, r.date) }, "⬇ JSON"),
                    isOwner &&
                      h("button", {
                        class: "ad-btn ad-btn--ghost ad-btn--sm",
                        onclick: () => {
                          if (!confirm("Load this version into the editor? (Then Publish to make it live.)")) return;
                          loadContent(JSON.parse(r.json));
                          toast("Version loaded — review it, then Publish", "success");
                        },
                      }, "Restore")
                  )
                )
              )
            )
          )
        );
      } catch (e) {
        box.innerHTML = "";
        box.append(h("p", { class: "ad-error" }, e.message));
      }
    })();

    const download = (json, date) => {
      const a = h("a", {
        href: URL.createObjectURL(new Blob([json], { type: "application/json" })),
        download: `mahar-content-${(date || new Date()).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const fileIn = h("input", { type: "file", accept: "application/json", hidden: true });
    fileIn.addEventListener("change", async () => {
      try {
        const obj = JSON.parse(await fileIn.files[0].text());
        if (!obj || typeof obj !== "object" || !obj.i18n) throw new Error("Not a Mahar content file");
        loadContent(obj);
        toast("Backup imported into the editor", "success");
      } catch (e) {
        toast("Import failed: " + e.message, "error");
      }
      fileIn.value = "";
    });

    return h(
      "div",
      {},
      card("Published versions", "Every Publish is saved here (latest 30).", box),
      card(
        "Backup",
        "Download the current editor content, or import a backup file into the editor.",
        h(
          "div",
          { class: "ad-row" },
          h("button", { class: "ad-btn ad-btn--ghost", onclick: () => download(JSON.stringify(content, null, 2)) }, "⬇ Download current"),
          h("button", { class: "ad-btn ad-btn--ghost", onclick: () => fileIn.click() }, "⬆ Import JSON"),
          isOwner &&
            h("button", {
              class: "ad-btn ad-btn--danger",
              onclick: () => {
                if (!confirm("Replace the editor content with the built-in defaults?")) return;
                loadContent(JSON.parse(JSON.stringify(window.DEFAULT_CONTENT)));
                toast("Defaults loaded into the editor", "success");
              },
            }, "↺ Reset to defaults")
        ),
        fileIn
      )
    );
  },
};

export const SECTIONS = [identity, texts, contact, mascot, leagues, odds, faq, theme, admins, history];
