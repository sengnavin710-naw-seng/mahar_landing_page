import { h, card, text, number, select, list, bilingualFn, sortable } from "./ui.js";
import { icon } from "./icons.js";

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

function cardEditor(cd, change, paint) {
  cd.en ||= {}; cd.my ||= {};
  for (const l of ["en", "my"]) {
    cd[l].ticket ||= {};
    cd[l].example ||= { setup: "", rows: [], note: "" };
    cd[l].example.rows ||= [];
  }
  cd.ticket ||= {};
  const T = (l) => cd[l];
  const template = window.DEFAULT_CONTENT.oddsGuide.cards.find((item) => item.type === cd.type);
  const set = (locale, key, value) => {
    if (locale === "en") cd[key === "title" ? "title" : "description"] = value;
    else T(locale)[key] = value;
    paint();
    change();
  };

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

  const labelKeys = [...new Set([...Object.keys(template?.en.ticket || {}), ...Object.keys(cd.en.ticket), ...Object.keys(cd.my.ticket)])];

  return h(
    "div",
    {},
    text({ label: "Number", value: cd.number, onChange: (value) => { cd.number = value; paint(); change(); } }),
    bilingualFn({ label: "Title", get: (l) => l === "en" ? cd.title : T(l).title, set: (l, value) => set(l, "title", value) }),
    bilingualFn({ label: "Description", multiline: true, get: (l) => l === "en" ? cd.description : T(l).desc, set: (l, value) => set(l, "desc", value) }),

    h("details", { class: "odds-editor-section" }, h("summary", {}, "Mini ticket"),
    h(
      "div",
      { class: "ad-grid-2" },
      (TICKET_FIELDS[cd.type] || []).map(([k, label]) => text({ label, value: cd.ticket[k], onChange: (v) => ((cd.ticket[k] = v), change()) }))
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
    )),

    h("details", { class: "odds-editor-section" }, h("summary", {}, "View Example popup"),
    bilingualFn({
      label: "Setup sentence",
      multiline: true,
      hint: "{stake} = the stake in the selected currency. <b>…</b> = gold text.",
      get: (l) => T(l).example.setup,
      set: (l, v) => ((T(l).example.setup = v), change()),
    }),
    rowsBox,
    bilingualFn({ label: "Note", multiline: true, get: (l) => T(l).example.note, set: (l, v) => ((T(l).example.note = v), change()) }))
  );
}

const { read, amountValue, amountText, chipText } = window.OddsGuideSettings;
const types = {
  handicap: ["Handicap", "users"],
  overunder: ["Over / Under", "chevronsUpDown"],
  maung: ["Mix Parlay", "list"],
  parity: ["Even / Odd", "circle"],
};
const editStates = new WeakMap();
const id = (prefix) => prefix + "-" + [...crypto.getRandomValues(new Uint32Array(2))]
  .map((part) => part.toString(16).padStart(8, "0")).join("");
const serial = (index) => String(index + 1).padStart(2, "0");

function removeButton(label, onclick) {
  return h("button", { type: "button", class: "ad-icon-btn ad-icon-btn--danger odds-admin-delete", "aria-label": label, title: label, onclick }, icon("trash"));
}

function addButton(label, onclick) {
  return h("button", { type: "button", class: "idn-btn idn-btn--primary odds-admin-add", onclick }, icon("plus"), label);
}

function guideCardsEditor(cards, change, openEditor) {
  const title = h("h3", { class: "ad-card-title" });
  const rows = h("div", { class: "odds-admin-rows", id: "odds-cards-list" });
  const describe = (item) => item.title || "Guide card";
  const sort = sortable(cards, rows, describe, (renumber) => {
    if (renumber) cards.forEach((item, index) => { item.number = serial(index); });
    change();
    refresh();
  });

  const add = addButton("Add New Guide Card", () => {
    const template = structuredClone(window.DEFAULT_CONTENT.oddsGuide.cards[0]);
    const item = {
      id: id("card"), number: serial(cards.length), title: "New guide card", description: "",
      type: template.type, visible: true, ticket: template.ticket, en: template.en, my: template.my,
    };
    cards.push(item);
    change();
    refresh();
    rows.lastElementChild?.querySelector(".odds-admin-edit")?.click();
  });

  function refresh() {
    title.textContent = "Odds Guide Cards (" + cards.length + (cards.length === 1 ? " Card)" : " Cards)");
    rows.replaceChildren(...cards.map(renderRow));
  }

  function renderRow(item) {
    const grip = sort.handle(item);
    const numberBadge = h("span", { class: "odds-admin-number" });
    const iconBox = h("span", { class: "odds-admin-type-icon", "aria-hidden": "true" });
    const typeBadge = h("span", { class: "odds-admin-type" });
    const description = h("p", { class: "odds-admin-description" });
    const titleInput = h("input", {
      class: "ad-input odds-admin-title-input", type: "text", "aria-label": "Guide card title (EN)",
      placeholder: "Card title", value: item.title,
      oninput: (event) => {
        item.title = event.target.value;
        paint();
        change();
      },
    });
    const edit = h("button", {
      type: "button", class: "idn-btn odds-admin-edit",
      onclick: () => openEditor(item, drawEditor(), edit),
    }, icon("pencil"), "Edit Card");
    const visibility = h("button", {
      type: "button", class: "idn-btn odds-admin-visibility",
      onclick: () => { item.visible = !item.visible; paint(); change(); },
    });
    const remove = removeButton("Remove " + describe(item), () => {
      sort.remove(item, add);
    });
    const row = h("div", { class: "odds-admin-card-row", ...sort.rowEvents(item) },
      grip, numberBadge, iconBox,
      h("div", { class: "odds-admin-card-content" },
        h("div", { class: "odds-admin-card-heading" }, titleInput, typeBadge),
        description, h("div", { class: "odds-admin-actions" }, edit, visibility, remove))
    );

    function paint() {
      const [label, symbol] = types[item.type] || types.handicap;
      numberBadge.textContent = item.number;
      typeBadge.textContent = label;
      iconBox.replaceChildren(icon(symbol));
      description.textContent = item.description || item.my?.desc || "";
      row.classList.toggle("is-hidden", !item.visible);
      grip.setAttribute("aria-label", "Reorder " + describe(item));
      remove.setAttribute("aria-label", "Remove " + describe(item));
      visibility.setAttribute("aria-label", "Visibility of " + describe(item));
      visibility.setAttribute("aria-pressed", String(item.visible));
      visibility.replaceChildren(icon("eye"), item.visible ? "Visible" : "Hidden");
    }

    function drawEditor() {
      const details = cardEditor(item, change, () => {
        titleInput.value = item.title;
        paint();
      });
      const editor = h("div", { class: "odds-admin-card-editor" }, select({
        label: "Card type", value: item.type,
        options: Object.entries(types).map(([value, [label]]) => [value, label]),
        onChange: (value) => {
          const template = structuredClone(window.DEFAULT_CONTENT.oddsGuide.cards.find((entry) => entry.type === value));
          item.type = value;
          item.ticket = { ...template.ticket, ...item.ticket };
          for (const lang of ["en", "my"]) item[lang].ticket = { ...template[lang].ticket, ...item[lang].ticket };
          paint();
          change();
          const next = drawEditor();
          editor.replaceWith(next);
          next.querySelector("select").focus();
        },
      }), details);
      return editor;
    }
    paint();
    return row;
  }

  refresh();
  return card(null, null,
    title, h("p", { class: "ad-card-desc" }, "Reorder and configure the educational cards shown under the hero."),
    rows, add, sort.announcements
  );
}

function currencyEditor(chips, change) {
  const rows = h("div", { class: "odds-admin-rows", id: "currency-chips-list" });
  const describe = (chip) => chip.currency || "Currency chip";
  const sort = sortable(chips, rows, describe, () => { change(); refresh(); });
  const add = addButton("Add Currency Chip", () => {
    chips.push({ code: id("currency"), currency: "", amount: "100", order: chips.length });
    change();
    refresh();
    rows.lastElementChild?.querySelector("input")?.focus();
  });

  function refresh() {
    rows.replaceChildren(...chips.map((chip, index) => {
      const pill = h("span", { class: "odds-chip-preview" });
      const remove = removeButton("Remove " + describe(chip), () => sort.remove(chip, add));
      const currency = h("input", { class: "ad-input", type: "text", value: chip.currency, placeholder: "Ks, ฿ Baht, RM",
        "aria-label": "Currency " + (index + 1),
        oninput: (event) => { chip.currency = event.target.value; delete chip.format; paint(); change(); } });
      const amount = h("input", { class: "ad-input", type: "text", inputmode: "numeric", value: chip.amount,
        "aria-label": "Stake amount " + (index + 1),
        oninput: (event) => { chip.amount = event.target.value; paint(); change(); },
        onblur: () => {
          if (amountValue(chip.amount) === null) return;
          amount.value = chip.amount = amountText(chip.amount);
          change();
        },
      });
      function paint() {
        pill.textContent = chipText(chip) || "—";
        amount.setAttribute("aria-invalid", String(amountValue(chip.amount) === null));
        amount.title = amountValue(chip.amount) === null ? "Enter a positive whole amount, such as 10,000." : "";
        remove.setAttribute("aria-label", "Remove " + describe(chip));
      }
      paint();
      return h("div", { class: "odds-chip-row", ...sort.rowEvents(chip) }, sort.handle(chip), currency, amount, pill, remove);
    }));
  }

  refresh();
  return card("Popup Currency Chips", "Selectable stake chips shown in the example payout popups.",
    h("div", { class: "odds-chip-labels", "aria-hidden": "true" }, h("span"), h("span", {}, "Currency"), h("span", {}, "Stake Amount")),
    rows, add, sort.announcements
  );
}

function translationsEditor(translations, change) {
  const field = (label, key, multiline = false) => bilingualFn({
    label, multiline, get: (lang) => translations[key][lang],
    set: (lang, value) => { translations[key][lang] = value; change(); },
  });
  return card("Popup Translation Texts", "Configure the English and Myanmar labels in the View Example popups.",
    h("fieldset", { class: "odds-admin-translations" }, h("legend", {}, "General Labels"),
      field("View Example Link", "viewExample"), field("Title Suffix", "titleSuffix"), field("Close Button", "close")),
    h("fieldset", { class: "odds-admin-translations" }, h("legend", {}, "Table Headers & Currency"),
      field("Currency Label", "currency"), field("Table: Result Column", "resultHeader"), field("Table: Amount Column", "amountHeader")),
    h("fieldset", { class: "odds-admin-translations" }, h("legend", {}, "Footer"),
      field("Disclaimer Text", "disclaimer", true))
  );
}

export const odds = {
  id: "odds",
  icon: "ticket",
  group: "content",
  title: "Myanmar Odds Guide",
  hideDesc: true,
  badge: (content) => read(content).guideCards.filter((item) => item.visible).length,
  render({ content, change, preview }) {
    const state = editStates.get(content) || structuredClone(read(content));
    editStates.set(content, state);
    const save = () => {
      state.guideCards.forEach((item, order) => { item.order = order; });
      state.currencyChips.forEach((item, order) => { item.order = order; });
      Object.assign(content, state);
      change();
    };
    preview({ type: "mm-preview-highlight", prefix: "odds-guide", label: "Editing: Myanmar Odds Guide", scroll: true });
    const editor = h("section", { class: "ad-card odds-editor-screen", hidden: true });
    function openEditor(item, form, trigger) {
      const scroller = trigger.closest(".ad-body");
      const previousScroll = scroller?.scrollTop ?? 0;
      const back = h("button", { type: "button", class: "idn-btn", onclick: () => {
        editor.hidden = true;
        overview.hidden = false;
        editor.replaceChildren();
        if (scroller) scroller.scrollTop = previousScroll;
        trigger.focus({ preventScroll: true });
      } }, "← Back to guide cards");
      editor.replaceChildren(h("header", { class: "odds-editor-header" }, back,
        h("h3", { class: "ad-card-title", tabindex: "-1" }, "Edit " + (item.title || "guide card")),
        h("p", { class: "idn-help" }, "Changes appear in Live Preview. Use Save draft or Publish when finished.")), form);
      overview.hidden = true;
      editor.hidden = false;
      if (scroller) scroller.scrollTop = 0;
      editor.querySelector("h3").focus({ preventScroll: true });
    }
    const overview = h("div", { class: "odds-admin-grid" },
      guideCardsEditor(state.guideCards, save, openEditor),
      h("div", { class: "odds-admin-side" }, currencyEditor(state.currencyChips, save), translationsEditor(state.popupTexts, save)));
    return h("div", { class: "idn odds-admin" },
      h("header", { class: "idn-head" },
        h("div", { class: "league-title" }, h("h2", {}, "Myanmar Odds Guide"), h("span", { id: "oddsStatus" })),
        h("p", {}, "Manage the guide cards, popup currency chips and translations for your website.")),
      overview, editor
    );
  },
};
