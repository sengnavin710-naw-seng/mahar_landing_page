(function () {
  const textKeys = {
    viewExample: "viewExample", titleSuffix: "exampleSuffix", close: "close",
    currency: "currency", resultHeader: "resultHead", amountHeader: "amountHead", disclaimer: "footer",
  };
  const languages = ["en", "my"];
  const ordered = (items) => items.filter(Boolean).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const amountValue = (input) => {
    const raw = String(input ?? "").trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw)) return null;
    const n = Number(raw.replaceAll(",", ""));
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  };
  const amountText = (amount) => amountValue(amount)?.toLocaleString("en-US") || "";
  function formatFor(currency) {
    const name = String(currency || "").trim();
    if (!name) return "{n}";
    if (name === "Ks") return "{n} Ks";
    if (name.startsWith("฿")) return "฿{n}";
    return name + " {n}";
  }
  const chipText = (chip) => {
    const amount = amountText(chip.amount);
    return amount ? (chip.format || formatFor(chip.currency)).replace("{n}", amount) : "";
  };

  function read(content) {
    const legacy = content.oddsGuide || {};
    const guideCards = ordered(content.guideCards || legacy.cards || []).map((card, order) => {
      const { num, enabled, ...fields } = card;
      return {
        ...fields, order,
        number: card.number ?? num ?? String(order + 1).padStart(2, "0"),
        title: card.title ?? card.en?.title ?? "",
        description: card.description ?? card.en?.desc ?? "",
        visible: (card.visible ?? enabled) !== false,
      };
    });
    const currencyChips = ordered(content.currencyChips || legacy.currencies || []).map((chip, order) => ({
      code: chip.code || "currency-" + order,
      currency: chip.currency ?? chip.label ?? "",
      amount: chip.amount ?? amountText(chip.stake),
      format: chip.format,
      order,
    }));
    const popupTexts = Object.fromEntries(Object.entries(textKeys).map(([key, legacyKey]) => [
      key, Object.fromEntries(languages.map((lang) => [lang,
        content.popupTexts?.[key]?.[lang] ?? legacy.ui?.[lang]?.[legacyKey] ?? ""
      ])),
    ]));
    return { guideCards, currencyChips, popupTexts };
  }

  function forSite(content) {
    const { guideCards, currencyChips, popupTexts } = read(content);
    return {
      cards: guideCards.map((card) => ({
        ...card, enabled: card.visible, num: card.number,
        en: { ...card.en, title: card.title, desc: card.description },
      })),
      currencies: currencyChips.filter((chip) => amountValue(chip.amount) !== null).map((chip) => ({
        code: chip.code,
        label: chipText(chip),
        stake: amountValue(chip.amount),
        format: chip.format || formatFor(chip.currency),
      })),
      ui: Object.fromEntries(languages.map((lang) => [
        lang, Object.fromEntries(Object.entries(textKeys).map(([key, legacyKey]) => [legacyKey, popupTexts[key][lang]])),
      ])),
    };
  }
  window.OddsGuideSettings = { read, forSite, amountValue, amountText, chipText };
})();
