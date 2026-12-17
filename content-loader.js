/* =========================================================
   CONTENT LOADER (public site)
   ---------------------------------------------------------
   • initial       → cached published content (localStorage) or
                     DEFAULT_CONTENT, so the page renders instantly
   • fetchLatest() → reads Firestore doc  site/published  via the
                     REST API (no Firebase SDK needed on the public
                     site), caches it, resolves null if unchanged
   • ?preview=1    → Admin Dashboard preview; content arrives via
                     postMessage instead (see script.js boot)
   The doc stores the whole content as a JSON string field "json".
   ========================================================= */
(function () {
  const CACHE_KEY = "mm-content-cache-v1";
  const cfg = window.FIREBASE_CONFIG || {};
  const isPreview = new URLSearchParams(location.search).has("preview");

  /* deep-merge content over defaults so new fields always exist
     (objects merge, arrays/primitives from content win) */
  function merge(base, over) {
    if (Array.isArray(over)) return over;
    if (over && typeof over === "object" && base && typeof base === "object" && !Array.isArray(base)) {
      const out = { ...base };
      for (const k of Object.keys(over)) out[k] = merge(base[k], over[k]);
      return out;
    }
    return over === undefined ? base : over;
  }
  const withDefaults = (c) => merge(window.DEFAULT_CONTENT || {}, c || {});

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? { raw, content: withDefaults(JSON.parse(raw)) } : null;
    } catch {
      return null;
    }
  }
  const cached = isPreview ? null : readCache();

  async function fetchLatest() {
    if (!cfg.projectId) return null; // Firebase not configured yet → defaults only
    const emu = window.FIREBASE_EMULATORS; // local testing (see firebase-config.js)
    const base = emu ? `http://${emu.host}:${emu.firestore}` : "https://firestore.googleapis.com";
    const url =
      `${base}/v1/projects/${encodeURIComponent(cfg.projectId)}` +
      `/databases/(default)/documents/site/published` +
      (cfg.apiKey && !emu ? `?key=${encodeURIComponent(cfg.apiKey)}` : "");
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
      clearTimeout(timer);
      if (!res.ok) return null; // 404 = nothing published yet
      const doc = await res.json();
      const raw = doc && doc.fields && doc.fields.json && doc.fields.json.stringValue;
      if (!raw) return null;
      if (cached && cached.raw === raw) return null; // already showing this version
      const content = withDefaults(JSON.parse(raw));
      try {
        localStorage.setItem(CACHE_KEY, raw);
      } catch {}
      return content;
    } catch (err) {
      console.warn("[content] using cached/default content:", err.message || err);
      return null;
    }
  }

  window.SiteContent = {
    isPreview,
    initial: cached ? cached.content : withDefaults({}),
    fetchLatest,
    withDefaults,
  };
})();
