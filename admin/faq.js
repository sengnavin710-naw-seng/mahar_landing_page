import { h, text, segmented, sortable } from "./ui.js";
import { icon } from "./icons.js";

function answerText(item, lang) {
  const value = item.a?.[lang] || "";
  if (item.plainAnswers?.[lang]) return value;
  const template = document.createElement("template");
  template.innerHTML = value.replace(/<br\s*\/?>/gi, "\n");
  return template.content.textContent;
}

export const faq = {
  id: "faq",
  icon: "help",
  group: "content",
  title: "FAQ",
  hideDesc: true,
  badge: ({ faq }) => faq.items.filter((item) => item.enabled !== false).length,
  render({ content: { faq }, change, preview }) {
    let lang = "en";
    const items = faq.items;
    const rows = h("div", { class: "faq-admin-list", id: "faq-list" });
    const sort = sortable(items, rows, (item) => item.q?.[lang] || item.q?.en || "question", () => {
      draw();
      change();
    });
    const multiple = h("input", { type: "checkbox", id: "allow-multiple-toggle", class: "idn-switch-input" });
    multiple.checked = faq.allowMultiple === true;
    multiple.addEventListener("change", () => { faq.allowMultiple = multiple.checked; change(); });

    const add = h("button", {
      type: "button", class: "idn-btn idn-btn--primary faq-admin-add", onclick: () => {
        let next = items.length + 1;
        while (items.some((item) => item.id === "q" + next)) next++;
        items.push({ id: "q" + next, enabled: true, q: {}, a: {} });
        draw();
        change();
        rows.lastElementChild.querySelector("input").focus();
      },
    }, icon("plus"), "Add New Question");

    function draw() {
      rows.replaceChildren(...items.map((item, index) => h("article", { class: "faq-card", ...sort.rowEvents(item) },
        h("header", { class: "faq-card-header" }, sort.handle(item), h("strong", {}, String(index + 1).padStart(2, "0")),
          h("button", {
            type: "button", class: "ad-icon-btn ad-icon-btn--danger", "aria-label": "Delete question " + (index + 1),
            onclick: () => {
              if (faq.defaultExpanded === item.id) faq.defaultExpanded = "";
              sort.remove(item, add);
            },
          }, icon("trash"))),
        text({ label: "Question", value: item.q?.[lang], onChange: (value) => {
          (item.q ||= {})[lang] = value;
          change();
        } }),
        text({ label: "Answer", rows: 2, multiline: true, value: answerText(item, lang), onChange: (value) => {
          (item.a ||= {})[lang] = value;
          (item.plainAnswers ||= {})[lang] = true;
          change();
        } })
      )));
    }

    draw();
    preview({ type: "mm-preview-highlight", prefix: "faq-editor", label: "Editing: FAQ", scroll: true });
    return h("div", { class: "idn faq-admin" },
      h("header", { class: "idn-head" }, h("div", { class: "league-title" },
        h("h2", {}, "FAQ"), h("span", { id: "faqStatus" })),
        h("p", {}, "Add and edit frequently asked questions on your website.")),
      h("section", { class: "ad-card faq-admin-setting" },
        h("h3", { class: "ad-card-title contact-sr-only" }, "Behaviour"),
        h("label", { for: multiple.id }, "Allow multiple questions open at once", multiple,
          h("span", { class: "idn-switch", "aria-hidden": "true" }))),
      h("section", { class: "ad-card faq-admin-questions" },
        h("h3", { class: "ad-card-title contact-sr-only" }, "Questions"),
        segmented({ name: "faq-editor-language", label: "FAQ language", value: lang, options: [["en", "EN"], ["my", "MY"]],
          onChange: (value) => { lang = value; draw(); } }),
        rows, add, sort.announcements)
    );
  },
};
