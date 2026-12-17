/* =========================================================
   ADMIN SECTIONS — one editor per sidebar menu
   Each section: { id, icon, title, desc, preview (site anchor),
                   ownerOnly?, render(ctx) → Node }
   ctx = { content, change(), upload(file), role, isOwner,
           backend, rerender(), loadContent(obj) }
   ========================================================= */
import { h, card, text, number, select, toggle, color, bilingual, bilingualFn, image, list, toast, isSafeUrl, slug } from "./ui.js";
import { identity } from "./identity.js";
import { texts } from "./texts.js";

const urlCheck = (v) => (isSafeUrl(v) ? "" : "Link must start with https://, tg://, line:// …");

/* LOGO & IDENTITY → see identity.js */

/* ---------------------------------------------------------
   TEXTS (i18n dictionaries)
   --------------------------------------------------------- */
/* → see texts.js (Website Text Editor) */

/* ---------------------------------------------------------
   CONTACT BUTTONS
   --------------------------------------------------------- */
const contact = {
  id: "contact",
  icon: "message",
  group: "content",
  badge: (c) => Object.values(c.contact.channels).flat().filter((x) => x && x.enabled && x.url).length,
  title: "Contact Buttons",
  desc: "Channels behind the Telegram / Facebook / LINE buttons. 2+ enabled channels → the button opens a picker; 1 → opens the link directly; 0 → button hidden.",
  preview: "#contact",
  render({ content: c, change, upload }) {
    const { platforms, channels, modal } = c.contact;
    const platformCards = Object.keys(platforms).map((key) => {
      const p = platforms[key];
      const arr = (channels[key] ||= []);
      const counter = h("span", { class: "ad-pill" });
      const updateCounter = () => {
        const n = arr.filter((x) => x.enabled && x.url).length;
        counter.textContent = n === 0 ? "hidden" : n === 1 ? "direct link" : `${n} channels → picker`;
      };
      updateCounter();
      const changed = () => {
        updateCounter();
        change();
      };
      return card(
        null,
        null,
        h("div", { class: "ad-card-head" }, h("h3", { class: "ad-card-title" }, p.name || key), counter),
        h(
          "div",
          { class: "ad-grid-2" },
          text({ label: "Button name", value: p.name, onChange: (v) => ((p.name = v), changed()) }),
          image({ label: "Icon", value: p.icon, upload, onChange: (v) => ((p.icon = v), changed()) })
        ),
        h("div", { class: "ad-sub" }, "Channels"),
        list({
          items: arr,
          onChange: changed,
          addLabel: "+ Add channel",
          title: (ch) => `${ch.enabled ? "🟢" : "⚪"} ${ch.title_en || "(untitled)"}`,
          create: () => ({ title_en: "New channel", title_my: "", url: "https://", status: "Active", enabled: true }),
          render: (ch) =>
            h(
              "div",
              {},
              h(
                "div",
                { class: "ad-grid-2" },
                text({ label: "Name (EN)", value: ch.title_en, onChange: (v) => ((ch.title_en = v), changed()) }),
                text({ label: "Name (MY)", value: ch.title_my, onChange: (v) => ((ch.title_my = v), changed()) })
              ),
              text({ label: "Link URL", type: "url", value: ch.url, validate: urlCheck, onChange: (v) => ((ch.url = v), changed()) }),
              h(
                "div",
                { class: "ad-grid-2" },
                select({ label: "Status badge", value: ch.status, options: ["Active", "Online"], onChange: (v) => ((ch.status = v), changed()) }),
                toggle({ label: "Enabled (visible on site)", checked: ch.enabled, onChange: (v) => ((ch.enabled = v), changed()) })
              )
            ),
        })
      );
    });

    const m = (l) => (modal[l] ||= { status: {} });
    const modalField = (label, key, hint) =>
      bilingualFn({ label, hint, get: (l) => m(l)[key], set: (l, v) => ((m(l)[key] = v), change()) });
    const statusField = (label, key) =>
      bilingualFn({
        label,
        get: (l) => (m(l).status ||= {})[key],
        set: (l, v) => (((m(l).status ||= {})[key] = v), change()),
      });

    return h(
      "div",
      {},
      platformCards,
      card(
        "Picker texts",
        "Texts inside the channel picker popup. {p} is replaced with the platform name.",
        modalField("Badge on button", "badge"),
        modalField("Title (gold part)", "titleGold", "e.g. Select {p}"),
        modalField("Title (white part)", "titleRest"),
        modalField("Footer caption", "footer"),
        modalField("Close button label", "close"),
        statusField("Status: Active", "Active"),
        statusField("Status: Online", "Online")
      )
    );
  },
};

/* ---------------------------------------------------------
   MASCOT
   --------------------------------------------------------- */
const mascot = {
  id: "mascot",
  icon: "smile",
  group: "content",
  title: "Mascot",
  desc: "Hero character image and idle animation. Speech bubble / status card texts are under Text → Floating cards.",
  preview: "#home",
  render({ content: c, change, upload }) {
    const m = c.mascot;
    return h(
      "div",
      {},
      card(
        "Image",
        "Transparent PNG, about 800×757 px (same ratio keeps the floating cards aligned).",
        image({ label: "Mascot PNG", value: m.png, upload, onChange: (v) => ((m.png = v), change()) }),
        image({
          label: "Mascot WebP (optional, faster)",
          value: m.webp,
          upload,
          allowClear: true,
          hint: "If you change the PNG, upload a matching WebP or clear this field — browsers prefer the WebP.",
          onChange: (v) => ((m.webp = v), change()),
        }),
        text({ label: "Alt text (accessibility)", value: m.alt, onChange: (v) => ((m.alt = v), change()) })
      ),
      card(
        "Animation",
        null,
        toggle({ label: "Gentle idle animation (breathing / sway)", checked: m.animate !== false, onChange: (v) => ((m.animate = v), change()) })
      )
    );
  },
};

/* ---------------------------------------------------------
   LEAGUE LOGOS
   --------------------------------------------------------- */
const leagues = {
  id: "leagues",
  icon: "trophy",
  group: "content",
  badge: (c) => c.leagues.items.filter((x) => x.enabled !== false).length,
  title: "League Logos",
  desc: "Infinite scrolling logo band under the hero.",
  preview: "#home",
  render({ content: c, change, upload }) {
    const L = c.leagues;
    return h(
      "div",
      {},
      card(
        "Ticker",
        null,
        number({ label: "Auto-scroll speed (px / second)", value: L.speed, min: 0, max: 400, step: 5, onChange: (v) => ((L.speed = v), change()) })
      ),
      card(
        "Logos",
        "Transparent PNG/WebP, about 104 px tall. Drag order with ↑ ↓.",
        list({
          items: L.items,
          onChange: change,
          addLabel: "+ Add logo",
          title: (it) => `${it.enabled === false ? "⚪" : "🟢"} ${it.alt || "(no name)"}`,
          create: () => ({ src: "", alt: "New league", enabled: true }),
          render: (it) =>
            h(
              "div",
              {},
              image({ label: "Logo", value: it.src, upload, onChange: (v) => ((it.src = v), change()) }),
              h(
                "div",
                { class: "ad-grid-2" },
                text({ label: "Name (alt text)", value: it.alt, onChange: (v) => ((it.alt = v), change()) }),
                toggle({ label: "Show", checked: it.enabled !== false, onChange: (v) => ((it.enabled = v), change()) })
              )
            ),
        })
      )
    );
  },
};

/* ---------------------------------------------------------
   MYANMAR ODDS GUIDE
   --------------------------------------------------------- */
const TICKET_FIELDS = {
  handicap: [["home", "Home team"], ["away", "Away team"], ["line", "Handicap pill (e.g. 1 – 50)"]],
  overunder: [["line", "Total line (e.g. 3)"], ["price", "Price (e.g. + 20)"]],
  maung: [["multi", "Multiplier (e.g. ×6.5)"]],
  parity: [],
};
const TICKET_LABELS = {
  label: "Ticket header", pillTag: "Pill tag", caption: "Caption", lineLabel: "Line label",
  over: "Over", overSub: "Over sub-text", under: "Under", underSub: "Under sub-text",
  multiplier: "Multiplier label", scoreLabel: "Score label", score: "Score text", odd: "Odd", even: "Even",
};

const odds = {
  id: "odds",
  icon: "ticket",
  group: "content",
  badge: (c) => c.oddsGuide.cards.filter((x) => x.enabled !== false).length,
  title: "Myanmar Odds Guide",
  desc: "The 4 ticket cards and their “View Example” payout popups.",
  preview: "#odds-guide",
  render({ content: c, change }) {
    const og = c.oddsGuide;
    const ui = (l) => (og.ui[l] ||= {});
    const uiField = (label, key) => bilingualFn({ label, get: (l) => ui(l)[key], set: (l, v) => ((ui(l)[key] = v), change()) });

    const cardEditor = (cd) => {
      cd.en ||= {}; cd.my ||= {};
      for (const l of ["en", "my"]) {
        cd[l].ticket ||= {};
        cd[l].example ||= { setup: "", rows: [], note: "" };
        cd[l].example.rows ||= [];
      }
      cd.ticket ||= {};
      const T = (l) => cd[l];

      /* example rows: EN & MY arrays edited together, factor shared */
      const rowsBox = h("div", {});
      const drawRows = () => {
        rowsBox.innerHTML = "";
        const en = cd.en.example.rows, my = cd.my.example.rows;
        const n = Math.max(en.length, my.length);
        for (let i = 0; i < n; i++) {
          en[i] ||= { when: "", factor: 0 };
          my[i] ||= { when: "", factor: en[i].factor };
          rowsBox.append(
            h(
              "div",
              { class: "ad-row-edit" },
              text({ label: "If result is… (EN)", value: en[i].when, onChange: (v) => ((en[i].when = v), change()) }),
              text({ label: "(MY)", value: my[i].when, onChange: (v) => ((my[i].when = v), change()) }),
              number({
                label: "× stake",
                value: en[i].factor,
                step: 0.05,
                hint: "+1 win all · −0.5 lose half",
                onChange: (v) => ((en[i].factor = v), (my[i].factor = v), change()),
              }),
              h("button", {
                type: "button",
                class: "ad-icon-btn ad-icon-btn--danger",
                title: "Remove row",
                onclick: () => {
                  en.splice(i, 1);
                  my.splice(i, 1);
                  change();
                  drawRows();
                },
              }, "✕")
            )
          );
        }
        rowsBox.append(
          h("button", {
            type: "button",
            class: "ad-btn ad-btn--ghost ad-btn--sm",
            onclick: () => {
              en.push({ when: "", factor: 1 });
              my.push({ when: "", factor: 1 });
              change();
              drawRows();
            },
          }, "+ Add result row")
        );
      };
      drawRows();

      const labelKeys = [...new Set([...Object.keys(cd.en.ticket), ...Object.keys(cd.my.ticket)])];

      return h(
        "div",
        {},
        h(
          "div",
          { class: "ad-grid-2" },
          text({ label: "Number", value: cd.num, onChange: (v) => ((cd.num = v), change()) }),
          toggle({ label: "Show card", checked: cd.enabled !== false, onChange: (v) => ((cd.enabled = v), change()) })
        ),
        bilingualFn({ label: "Title", get: (l) => T(l).title, set: (l, v) => ((T(l).title = v), change()) }),
        bilingualFn({ label: "Description", multiline: true, get: (l) => T(l).desc, set: (l, v) => ((T(l).desc = v), change()) }),

        h("div", { class: "ad-sub" }, "Mini ticket"),
        h(
          "div",
          { class: "ad-grid-2" },
          TICKET_FIELDS[cd.type].map(([k, label]) => text({ label, value: cd.ticket[k], onChange: (v) => ((cd.ticket[k] = v), change()) }))
        ),
        cd.type === "maung" &&
          list({
            items: (cd.ticket.picks ||= []),
            onChange: change,
            addLabel: "+ Add pick",
            title: (p) => `✓ ${p[0] || "(team)"}  ${p[1] || ""}`,
            create: () => ["Team", "+50"],
            render: (p) =>
              h(
                "div",
                { class: "ad-grid-2" },
                text({ label: "Team", value: p[0], onChange: (v) => ((p[0] = v), change()) }),
                text({ label: "Price", value: p[1], onChange: (v) => ((p[1] = v), change()) })
              ),
          }),
        labelKeys.map((k) =>
          bilingualFn({ label: TICKET_LABELS[k] || k, get: (l) => T(l).ticket[k], set: (l, v) => ((T(l).ticket[k] = v), change()) })
        ),

        h("div", { class: "ad-sub" }, "View Example popup"),
        bilingualFn({
          label: "Setup sentence",
          multiline: true,
          hint: "{stake} = the stake in the selected currency. <b>…</b> = gold text.",
          get: (l) => T(l).example.setup,
          set: (l, v) => ((T(l).example.setup = v), change()),
        }),
        rowsBox,
        bilingualFn({ label: "Note", multiline: true, get: (l) => T(l).example.note, set: (l, v) => ((T(l).example.note = v), change()) })
      );
    };

    return h(
      "div",
      {},
      card(
        "Cards",
        "Reorder with ↑ ↓. Each card keeps its ticket style (Handicap / Over-Under / Maung / Even-Odd).",
        list({
          items: og.cards,
          onChange: change,
          min: 1,
          title: (cd) => `${cd.enabled === false ? "⚪" : "🟢"} ${cd.num} · ${(cd.en && cd.en.title) || cd.id}  (${cd.type})`,
          render: cardEditor,
        })
      ),
      card(
        "Currencies",
        "Chips in the example popup. Format: {n} = amount, e.g. “{n} Ks”, “฿{n}”, “RM {n}”.",
        list({
          items: og.currencies,
          onChange: change,
          min: 1,
          addLabel: "+ Add currency",
          title: (cu) => `${cu.label} — stake ${Number(cu.stake).toLocaleString()}`,
          create: () => ({ code: "NEW", label: "New", stake: 100, format: "{n}" }),
          render: (cu) =>
            h(
              "div",
              { class: "ad-grid-2" },
              text({ label: "Code", value: cu.code, onChange: (v) => ((cu.code = v), change()) }),
              text({ label: "Chip label", value: cu.label, onChange: (v) => ((cu.label = v), change()) }),
              number({ label: "Example stake", value: cu.stake, onChange: (v) => ((cu.stake = v), change()) }),
              text({ label: "Format", value: cu.format, onChange: (v) => ((cu.format = v), change()) })
            ),
        })
      ),
      card(
        "Popup texts",
        null,
        uiField("“View Example” link", "viewExample"),
        uiField("Title suffix", "exampleSuffix"),
        uiField("Currency label", "currency"),
        uiField("Table head: result", "resultHead"),
        uiField("Table head: amount", "amountHead"),
        uiField("Footer disclaimer", "footer"),
        uiField("Close label", "close")
      )
    );
  },
};

/* ---------------------------------------------------------
   FAQ
   --------------------------------------------------------- */
const faq = {
  id: "faq",
  icon: "help",
  group: "content",
  badge: (c) => c.faq.items.filter((x) => x.enabled !== false).length,
  title: "FAQ",
  desc: "Questions & answers (accordion). Allowed formatting in answers: <br />, <b>.",
  preview: "#faq",
  render({ content: c, change, rerender }) {
    const F = c.faq;
    const defaultBox = h("div", {});
    const drawDefault = () => {
      defaultBox.innerHTML = "";
      defaultBox.append(
        select({
          label: "Open by default",
          value: F.defaultExpanded || "",
          options: [["", "— none —"], ...F.items.map((it) => [it.id, (it.q && it.q.en) || it.id])],
          onChange: (v) => ((F.defaultExpanded = v), change()),
        })
      );
    };
    drawDefault();
    const changed = () => {
      drawDefault();
      change();
    };
    return h(
      "div",
      {},
      card(
        "Behaviour",
        null,
        h(
          "div",
          { class: "ad-grid-2" },
          defaultBox,
          toggle({ label: "Allow several open at once", checked: F.allowMultiple, onChange: (v) => ((F.allowMultiple = v), change()) })
        )
      ),
      card(
        "Questions",
        null,
        list({
          items: F.items,
          onChange: changed,
          addLabel: "+ Add question",
          title: (it) => `${it.enabled === false ? "⚪" : "🟢"} ${(it.q && it.q.en) || "(new question)"}`,
          create: () => {
            const base = "q" + (F.items.length + 1);
            let id = base, n = 1;
            while (F.items.some((x) => x.id === id)) id = `${base}-${n++}`;
            return { id, enabled: true, q: { en: "", my: "" }, a: { en: "", my: "" } };
          },
          render: (it) =>
            h(
              "div",
              {},
              h(
                "div",
                { class: "ad-grid-2" },
                text({
                  label: "ID (letters, numbers, -)",
                  value: it.id,
                  validate: (v) => (/^[a-z0-9-]+$/.test(v) ? (F.items.filter((x) => x.id === v).length > 1 ? "ID already used" : "") : "Use a-z, 0-9 and -"),
                  onChange: (v) => {
                    const clean = slug(v);
                    if (F.defaultExpanded === it.id) F.defaultExpanded = clean;
                    it.id = clean;
                    changed();
                  },
                }),
                toggle({ label: "Show", checked: it.enabled !== false, onChange: (v) => ((it.enabled = v), changed()) })
              ),
              bilingual({ label: "Question", obj: (it.q ||= {}), onChange: changed }),
              bilingual({ label: "Answer", obj: (it.a ||= {}), multiline: true, rows: 3, onChange: change })
            ),
        })
      )
    );
  },
};

/* ---------------------------------------------------------
   THEME
   --------------------------------------------------------- */
const theme = {
  id: "theme",
  icon: "palette",
  group: "appearance",
  title: "Theme",
  desc: "Brand colours used across the site.",
  preview: "#home",
  render({ content: c, change, rerender }) {
    const t = c.theme;
    const D = (window.DEFAULT_CONTENT && window.DEFAULT_CONTENT.theme) || {};
    const fields = [
      ["bg", "Background"],
      ["brown", "Dark brown (cards, panels)"],
      ["copper", "Copper (accents, numbers)"],
      ["gold", "Primary gold (buttons, headings)"],
      ["cream", "Text cream"],
    ];
    return h(
      "div",
      {},
      card(
        "Colours",
        null,
        h("div", { class: "ad-grid-2" }, fields.map(([k, label]) => color({ label, value: t[k], onChange: (v) => ((t[k] = v), change()) }))),
        h("button", {
          type: "button",
          class: "ad-btn ad-btn--ghost ad-btn--sm",
          onclick: () => {
            Object.assign(t, D);
            change();
            rerender();
          },
        }, "↺ Reset to default colours")
      )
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
