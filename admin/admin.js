/* =========================================================
   MAHAR MAUNG — ADMIN DASHBOARD
   ---------------------------------------------------------
   Firestore layout
     site/published  { json, publishedAt, publishedBy }   ← public site reads this
     site/draft      { json, updatedAt, updatedBy, status: draft|pending|published }
     history/{id}    { json, publishedAt, publishedBy }
     admins/{uid}    { email, name, role: owner|editor }
   Storage: uploads/*  (or Cloudinary, see firebase-config.js)

   Demo mode (no Firebase config yet): everything is stored in
   this browser's localStorage so you can try the dashboard;
   "Publish" updates only this browser's copy of the site.
   ========================================================= */
import { h, toast } from "./ui.js";
import { SECTIONS } from "./sections.js";
import { createSidebar } from "./sidebar.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
const CFG = window.FIREBASE_CONFIG || {};
const UPLOAD = window.IMAGE_UPLOAD || { provider: "firebase", maxSizeMB: 5 };
const CACHE_KEY = "mm-content-cache-v1"; // same key as content-loader.js
const $ = (id) => document.getElementById(id);

/* ---------- content helpers ---------- */
const clone = (o) => JSON.parse(JSON.stringify(o));
function merge(base, over) {
  if (Array.isArray(over)) return over;
  if (over && typeof over === "object" && base && typeof base === "object" && !Array.isArray(base)) {
    const out = { ...base };
    for (const k of Object.keys(over)) out[k] = merge(base[k], over[k]);
    return out;
  }
  return over === undefined ? base : over;
}
const withDefaults = (c) => merge(clone(window.DEFAULT_CONTENT), c || {});
const sizeKB = (s) => Math.round(new Blob([s]).size / 1024);

/* =========================================================
   BACKENDS
   ========================================================= */
async function firebaseBackend() {
  const [{ initializeApp, deleteApp }, A, F, ST] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-auth.js`),
    import(`${SDK}/firebase-firestore.js`),
    UPLOAD.provider === "firebase" ? import(`${SDK}/firebase-storage.js`) : Promise.resolve(null),
  ]);
  const app = initializeApp(CFG);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  const storage = ST ? ST.getStorage(app) : null;
  const EMU = window.FIREBASE_EMULATORS; // local testing (see firebase-config.js)
  if (EMU) {
    A.connectAuthEmulator(auth, `http://${EMU.host}:${EMU.auth}`, { disableWarnings: true });
    F.connectFirestoreEmulator(db, EMU.host, EMU.firestore);
    if (storage) ST.connectStorageEmulator(storage, EMU.host, EMU.storage);
  }
  const d = (...p) => F.doc(db, ...p);
  const toDate = (ts) => (ts && ts.toDate ? ts.toDate() : null);

  return {
    demo: false,
    onAuth: (cb) => A.onAuthStateChanged(auth, cb),
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    signOut: () => A.signOut(auth),
    resetPassword: (email) => A.sendPasswordResetEmail(auth, email),

    async getRole(uid) {
      const s = await F.getDoc(d("admins", uid));
      return s.exists() ? s.data().role : null;
    },

    async load() {
      const [draft, pub] = await Promise.all([F.getDoc(d("site", "draft")), F.getDoc(d("site", "published"))]);
      const D = draft.exists() ? draft.data() : null;
      const P = pub.exists() ? pub.data() : null;
      return {
        draft: D && { json: D.json, date: toDate(D.updatedAt), by: D.updatedBy, status: D.status },
        published: P && { json: P.json, date: toDate(P.publishedAt), by: P.publishedBy },
      };
    },

    saveDraft: (json, by, status) =>
      F.setDoc(d("site", "draft"), { json, updatedAt: F.serverTimestamp(), updatedBy: by, status }),

    async publish(json, by) {
      const batch = F.writeBatch(db);
      batch.set(d("site", "published"), { json, publishedAt: F.serverTimestamp(), publishedBy: by });
      batch.set(F.doc(F.collection(db, "history")), { json, publishedAt: F.serverTimestamp(), publishedBy: by });
      batch.set(d("site", "draft"), { json, updatedAt: F.serverTimestamp(), updatedBy: by, status: "published" });
      await batch.commit();
      try {
        localStorage.setItem(CACHE_KEY, json); // this browser sees it immediately
      } catch {}
    },

    async listHistory() {
      const q = F.query(F.collection(db, "history"), F.orderBy("publishedAt", "desc"), F.limit(30));
      const snap = await F.getDocs(q);
      return snap.docs.map((x) => ({ id: x.id, json: x.data().json, date: toDate(x.data().publishedAt), by: x.data().publishedBy }));
    },

    async listAdmins() {
      const snap = await F.getDocs(F.collection(db, "admins"));
      return snap.docs.map((x) => ({ uid: x.id, ...x.data() }));
    },
    setAdmin: (uid, data) => F.setDoc(d("admins", uid), { email: data.email || "", name: data.name || "", role: data.role }),
    removeAdmin: (uid) => F.deleteDoc(d("admins", uid)),

    /* create a login for someone else without signing the owner out:
       use a temporary secondary Firebase app instance */
    async createAdmin({ email, password, name, role }) {
      const tmp = initializeApp(CFG, "create-" + Date.now());
      try {
        const tmpAuth = A.getAuth(tmp);
        if (EMU) A.connectAuthEmulator(tmpAuth, `http://${EMU.host}:${EMU.auth}`, { disableWarnings: true });
        const cred = await A.createUserWithEmailAndPassword(tmpAuth, email, password);
        await F.setDoc(d("admins", cred.user.uid), { email, name, role, createdAt: F.serverTimestamp() });
        await A.signOut(tmpAuth);
      } finally {
        await deleteApp(tmp);
      }
    },

    /* opts.folder: "uploads" | "logos" | "favicons"; opts.name: base file name
       opts.onProgress(0..1) for a progress bar */
    async upload(file, opts = {}) {
      if (UPLOAD.provider === "cloudinary") return cloudinaryUpload(file, opts);
      const ext = (file.name.match(/\.[a-z0-9]+$/i) || [""])[0].toLowerCase();
      const base = opts.name || file.name.toLowerCase().replace(/\.[a-z0-9]+$/i, "").replace(/[^a-z0-9]+/g, "-");
      // timestamp keeps every version unique, so browsers/CDN never show a stale cached logo
      const path = `${opts.folder || "uploads"}/${opts.fileName || `${base}-${Date.now()}${ext}`}`;
      const r = ST.ref(storage, path);
      const task = ST.uploadBytesResumable(r, file, { contentType: file.type, cacheControl: "public,max-age=31536000" });
      await new Promise((resolve, reject) =>
        task.on("state_changed", (s) => opts.onProgress && opts.onProgress(s.bytesTransferred / s.totalBytes), reject, resolve)
      );
      return ST.getDownloadURL(r);
    },
  };
}

async function cloudinaryUpload(file, opts = {}) {
  const { cloudName, uploadPreset } = UPLOAD.cloudinary || {};
  if (!cloudName || !uploadPreset) throw new Error("Cloudinary is not configured in firebase-config.js");
  const fd = new FormData();
  fd.append("file", file);
  fd.append("upload_preset", uploadPreset);
  fd.append("folder", `mahar-maung/${opts.folder || "uploads"}`);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, { method: "POST", body: fd });
  const data = await res.json();
  if (!res.ok) throw new Error((data.error && data.error.message) || "Upload failed");
  return data.secure_url;
}

/* local-only backend for trying the dashboard before Firebase is set up */
function demoBackend() {
  const K = { draft: "mm-demo-draft", history: "mm-demo-history" };
  const read = (k, d) => {
    try {
      return JSON.parse(localStorage.getItem(k)) ?? d;
    } catch {
      return d;
    }
  };
  const user = { uid: "demo", email: "demo@local" };
  return {
    demo: true,
    onAuth: (cb) => cb(sessionStorage.getItem("mm-demo-auth") ? user : null),
    signIn: async () => {
      sessionStorage.setItem("mm-demo-auth", "1");
      location.reload();
    },
    signOut: async () => {
      sessionStorage.removeItem("mm-demo-auth");
      location.reload();
    },
    resetPassword: async () => {
      throw new Error("Not available in demo mode");
    },
    getRole: async () => "owner",
    async load() {
      const dr = read(K.draft, null);
      const pubRaw = localStorage.getItem(CACHE_KEY);
      return {
        draft: dr && { ...dr, date: dr.date ? new Date(dr.date) : null },
        published: pubRaw && { json: pubRaw, date: null, by: "demo" },
      };
    },
    saveDraft: async (json, by, status) => localStorage.setItem(K.draft, JSON.stringify({ json, by, status, date: new Date() })),
    async publish(json, by) {
      localStorage.setItem(CACHE_KEY, json);
      const hist = read(K.history, []);
      hist.unshift({ json, by, date: new Date() });
      localStorage.setItem(K.history, JSON.stringify(hist.slice(0, 10)));
      localStorage.setItem(K.draft, JSON.stringify({ json, by, status: "published", date: new Date() }));
    },
    listHistory: async () => read(K.history, []).map((x) => ({ ...x, date: new Date(x.date) })),
    listAdmins: async () => [{ uid: "demo", email: "demo@local", name: "Demo owner", role: "owner" }],
    setAdmin: async () => {
      throw new Error("Not available in demo mode");
    },
    removeAdmin: async () => {
      throw new Error("Not available in demo mode");
    },
    createAdmin: async () => {
      throw new Error("Connect Firebase to manage admins");
    },
    /* demo: images become data URLs (keep them small) */
    upload: (file, opts = {}) =>
      new Promise((res, rej) => {
        opts.onProgress && opts.onProgress(1);
        if (file.size > 400 * 1024) return rej(new Error("Demo mode: max 400 KB per image (connect Firebase for real uploads)"));
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = () => rej(r.error);
        r.readAsDataURL(file);
      }),
  };
}

/* =========================================================
   APP
   ========================================================= */
const App = {
  backend: null,
  user: null,
  role: null,
  content: null,
  savedJSON: "", // last saved/published JSON (dirty check)
  section: "logo",
  meta: null,
  get isOwner() {
    return this.role === "owner";
  },
  get dirty() {
    return this.content && JSON.stringify(this.content) !== this.savedJSON;
  },
};

/* ---------- upload with validation ---------- */
async function upload(file, opts = {}) {
  if (!/^image\//.test(file.type)) throw new Error("Please choose an image file");
  const max = (UPLOAD.maxSizeMB || 5) * 1024 * 1024;
  if (file.size > max) throw new Error(`Image is larger than ${UPLOAD.maxSizeMB || 5} MB`);
  return App.backend.upload(file, opts);
}

/* ---------- preview iframe ---------- */
const Preview = {
  frame: null,
  ready: false,
  timer: null,
  lang: "en",
  init() {
    this.frame = $("adPreviewFrame");
    window.addEventListener("message", (e) => {
      if (e.origin !== location.origin || e.source !== this.frame.contentWindow) return;
      if (e.data && e.data.type === "mm-preview-ready") {
        this.ready = true;
        this.push(true);
        this.post({ type: "mm-preview-lang", lang: this.lang });
        const s = SECTIONS.find((x) => x.id === App.section);
        setTimeout(() => {
          this.scrollTo(s && s.preview);
          if (this.lastHighlight) this.post(this.lastHighlight);
        }, 300);
      }
    });
    this.frame.src = "../index.html?preview=1";
    $("adTabUrl").textContent = new URL("../", location.href).href.replace(/^https?:\/\//, "").replace(/\/$/, "");
    document.querySelectorAll("[data-device]").forEach((b) =>
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-device]").forEach((x) => x.classList.toggle("is-active", x === b));
        $("adPreviewStage").dataset.device = b.dataset.device;
        updateBrowserTab();
        this.fit();
      })
    );
    new ResizeObserver(() => this.fit()).observe($("adPreviewStage"));
    document.querySelectorAll("[data-plang]").forEach((b) =>
      b.addEventListener("click", () => {
        this.lang = b.dataset.plang;
        document.querySelectorAll("[data-plang]").forEach((x) => x.classList.toggle("is-active", x === b));
        this.post({ type: "mm-preview-lang", lang: this.lang });
      })
    );
  },
  /* desktop mode: render the site at 1280px and scale it to the pane width */
  fit() {
    const stage = $("adPreviewStage");
    const f = this.frame;
    if (stage.dataset.device === "desktop") {
      const scale = Math.min(1, stage.clientWidth / 1280);
      f.style.transform = `scale(${scale})`;
      f.style.height = `${100 / scale}%`; // fills the pane after scaling
    } else {
      f.style.transform = "";
      f.style.height = "";
    }
  },
  post(msg) {
    if (msg && msg.type === "mm-preview-highlight") this.lastHighlight = msg; // re-sent when the iframe (re)loads
    if (this.ready) this.frame.contentWindow.postMessage(msg, location.origin);
  },
  push(now) {
    clearTimeout(this.timer);
    const send = () => this.post({ type: "mm-preview", content: App.content });
    now ? send() : (this.timer = setTimeout(send, 120));
  },
  scrollTo(anchor) {
    if (anchor) this.post({ type: "mm-preview-scroll", target: anchor });
  },
};

/* ---------- status / buttons ---------- */
function updateStatus() {
  const s = $("adStatus");
  const m = App.meta || {};
  let txt, cls;
  if (App.dirty) [txt, cls] = ["Unsaved changes", "warn"];
  else if (m.status === "pending") [txt, cls] = ["Waiting for owner review", "info"];
  else if (m.status === "new") [txt, cls] = ["Not published yet — site uses built-in content", "info"];
  else if (m.status === "draft") [txt, cls] = ["Draft saved — not published", "info"];
  else if (App.section === "contact") [txt, cls] = [App.backend.demo ? "Published · Demo preview" : "Published · Live on site", "ok"];
  else [txt, cls] = ["Published — live site is up to date", "ok"];
  s.textContent = txt;
  s.className = `ad-status ad-status--${cls}`;
  document.querySelectorAll("#leagueStatus, #oddsStatus, #faqStatus").forEach((badge) => {
    badge.textContent = txt;
    badge.className = s.className;
  });
  $("adSave").disabled = !App.dirty;
  $("adSave").textContent = App.isOwner ? "Save draft" : "Submit for review";
  $("adPublish").hidden = !App.isOwner;
}

/* ---------- browser tab mock-up above the preview (favicon + title) ---------- */
function updateBrowserTab() {
  const b = (App.content && App.content.brand) || {};
  const icon = $("adTabIcon");
  const src = String(b.favicon || "").trim();
  icon.innerHTML = "";
  if (src) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = /^(https?:|data:|blob:)/.test(src) ? src : "../" + src;
    img.onerror = () => icon.classList.add("is-empty");
    icon.classList.remove("is-empty");
    icon.append(img);
  } else {
    icon.classList.add("is-empty"); // browser default (globe)
  }
  $("adTabTitle").textContent = b.siteTitle || "Untitled";
  $("adBrowser").title = b.siteTitle || "";
  $("adBrowser").classList.toggle("is-focus", App.section === "logo" || App.section === "theme");
  $("adBrowser").dataset.device = $("adPreviewStage").dataset.device;
}
function change() {
  updateStatus();
  Preview.push();
  updateBrowserTab();
  refreshNav();
}

/* ---------- sidebar (shadcn-style, see sidebar.js) & section rendering ---------- */
const GROUPS = [
  ["content", "Content"],
  ["appearance", "Appearance"],
  ["manage", "Management"],
];
let Sidebar = null;
let subCards = []; // cards of the active section (sidebar sub-menu targets)

function goTo(id) {
  App.section = id;
  history.replaceState(null, "", "#" + id);
  renderSection();
  renderNav();
}

function renderNav() {
  if (!Sidebar) return;
  const visible = SECTIONS.filter((s) => !s.ownerOnly || App.isOwner);
  subCards = [...$("adSecBody").querySelectorAll(".ad-card")].filter((c) => c.querySelector(".ad-card-title"));
  Sidebar.render({
    active: App.section,
    // Text keeps its section shortcuts; the other pages use a flat sidebar.
    subs: App.section === "text" ? subCards.map((c) => c.querySelector(".ad-card-title").textContent) : [],
    groups: GROUPS.map(([key, label]) => ({
      label,
      items: visible
        .filter((s) => (s.group || "content") === key)
        .map((s) => {
          return { id: s.id, title: s.short || s.title, icon: s.icon };
        }),
    })),
  });
}

/* scroll the editor to a card picked in the sidebar sub-menu */
function goToCard(i) {
  const card = subCards[i];
  if (!card) return;
  card.dispatchEvent(new CustomEvent("sb-activate")); // sections may expand / activate the card
  const editor = $("adBody");
  const gap = parseFloat(getComputedStyle(card).scrollMarginTop) || 0;
  editor.scrollTo({
    top: editor.scrollTop + card.getBoundingClientRect().top - editor.getBoundingClientRect().top - gap,
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
  card.classList.remove("is-flash");
  void card.offsetWidth;
  card.classList.add("is-flash");
}

let navTimer;
const refreshNav = () => {
  clearTimeout(navTimer);
  navTimer = setTimeout(renderNav, 300); // badges follow edits
};

function setupSidebar() {
  const envLabel = App.backend.demo ? "Demo mode" : window.FIREBASE_EMULATORS ? "Emulator (local test)" : "Production";
  Sidebar = createSidebar({
    app: $("adApp"),
    side: $("adSide"),
    onNavigate: goTo,
    onSubNavigate: goToCard,
  });
  Sidebar.renderHeader({
    title: "Mahar Maung",
    subtitle: `Admin · ${envLabel}`,
    logo: "../assets/logo.jpg",
    items: () => [
      { label: "Workspace", group: true },
      { label: "Open live website", icon: "globe", href: "../index.html" },
      { label: "Show live preview", icon: "eye", onSelect: () => document.body.classList.add("ad-preview-open") },
      window.FIREBASE_EMULATORS && { label: "Emulator UI", icon: "database", href: "http://127.0.0.1:4000/" },
      "sep",
      { label: `Environment: ${envLabel}`, group: true },
    ].filter(Boolean),
  });
  Sidebar.renderUser({
    name: App.user.displayName || App.user.email.split("@")[0],
    email: App.user.email,
    role: App.role,
    items: () => [
      "sep",
      { label: "Open live website", icon: "external", href: "../index.html" },
      {
        label: "Keyboard shortcuts",
        icon: "keyboard",
        onSelect: () => toast("Ctrl/⌘ + S  save draft  ·  Ctrl/⌘ + B  toggle sidebar  ·  Esc  close menus", "info"),
      },
      "sep",
      { label: "Sign out", icon: "logOut", danger: true, onSelect: signOutFlow },
    ],
  });
}

async function signOutFlow() {
  if (App.dirty && !confirm("You have unsaved changes. Sign out anyway?")) return;
  App.content = null;
  sessionStorage.removeItem("mm-demo");
  await App.backend.signOut();
  showLogin();
}
function renderSection() {
  const s = SECTIONS.find((x) => x.id === App.section) || SECTIONS[0];
  const title = $("adSecTitle");
  const status = $("adStatus");
  title.after(status);
  title.textContent = s.id === "contact" ? "Mahar Maung Admin" : s.title;
  $("adSecDesc").textContent = s.desc || "";
  $("adSecDesc").hidden = !!s.hideDesc || !s.desc;
  const body = $("adSecBody");
  body.innerHTML = "";
  Preview.post({ type: "mm-preview-highlight", prefix: null }); // clear any section outline
  body.append(
    s.render({
      content: App.content,
      change,
      upload,
      role: App.role,
      isOwner: App.isOwner,
      user: App.user,
      backend: App.backend,
      rerender: renderSection,
      preview: (msg) => Preview.post(msg),
      loadContent: (obj) => {
        App.content = withDefaults(obj);
        renderSection();
        renderNav();
        change();
      },
    })
  );
  const contactHeading = $("contactHeading");
  if (contactHeading) contactHeading.append(status);
  updateStatus();
  $("adBody").scrollTop = 0;
  Preview.scrollTo(s.preview);
  updateBrowserTab();
}

/* ---------- save / publish ---------- */
async function save() {
  const json = JSON.stringify(App.content);
  if (sizeKB(json) > 900) return toast(`Content is ${sizeKB(json)} KB — over the 900 KB limit. Use uploaded image URLs instead of pasted data.`, "error");
  const status = App.isOwner ? "draft" : "pending";
  $("adSave").disabled = true;
  try {
    await App.backend.saveDraft(json, App.user.email, status);
    App.savedJSON = json;
    App.meta = { ...(App.meta || {}), status };
    toast(App.isOwner ? "Draft saved" : "Submitted — an owner will review and publish", "success");
  } catch (e) {
    toast("Save failed: " + e.message, "error");
  }
  updateStatus();
}

async function publish() {
  if (!App.isOwner) return;
  if (!confirm("Publish these changes to the live website?")) return;
  const json = JSON.stringify(App.content);
  if (sizeKB(json) > 900) return toast(`Content is ${sizeKB(json)} KB — over the 900 KB limit.`, "error");
  $("adPublish").disabled = true;
  try {
    await App.backend.publish(json, App.user.email);
    App.savedJSON = json;
    App.meta = { status: "published" };
    toast(App.backend.demo ? "Published (demo: this browser only)" : "Published — the live site is updated", "success");
  } catch (e) {
    toast("Publish failed: " + e.message, "error");
  } finally {
    $("adPublish").disabled = false;
  }
  updateStatus();
}

/* ---------- boot after login ---------- */
async function startApp(user) {
  App.user = user;
  try {
    App.role = await App.backend.getRole(user.uid);
  } catch (e) {
    App.role = null;
    console.error(e);
  }
  if (!App.role) {
    showLogin("This account has no admin access. Ask an owner to add you.");
    return;
  }

  const { draft, published } = await App.backend.load();
  // newest of draft / published wins (draft is kept in sync on publish)
  const src = draft || published;
  App.content = withDefaults(src ? JSON.parse(src.json) : {});
  App.savedJSON = JSON.stringify(App.content);
  App.meta = draft ? { status: draft.status, by: draft.by, date: draft.date } : { status: published ? "published" : "new" };

  $("adLogin").hidden = true;
  $("adApp").hidden = false;
  $("adDemoBanner").hidden = !App.backend.demo && !window.FIREBASE_EMULATORS;
  if (window.FIREBASE_EMULATORS) {
    $("adDemoBanner").textContent =
      "Emulator mode — local test project “demo-mahar”. Nothing here touches the real site. Emulator UI: http://127.0.0.1:4000";
  }

  if (App.isOwner && draft && draft.status === "pending") {
    toast(`${draft.by || "An editor"} submitted changes for review — check the preview, then Publish.`, "info");
  }

  const fromHash = location.hash.slice(1);
  if (SECTIONS.some((s) => s.id === fromHash && (!s.ownerOnly || App.isOwner))) App.section = fromHash;
  setupSidebar();
  renderSection();
  renderNav();
  updateStatus();
  Preview.init();
}

function showLogin(msg) {
  $("adApp").hidden = true;
  $("adLogin").hidden = false;
  $("adLoginError").textContent = msg || "";
}

/* ---------- init ---------- */
(async function init() {
  const configured = !!CFG.projectId && !!CFG.apiKey;
  $("adSetupNote").hidden = configured;
  $("adLoginForm").hidden = !configured;

  $("adDemoBtn").addEventListener("click", async () => {
    sessionStorage.setItem("mm-demo", "1");
    sessionStorage.setItem("mm-demo-auth", "1");
    location.reload();
  });

  const useDemo = !configured && sessionStorage.getItem("mm-demo");
  if (!configured && !useDemo) return showLogin();

  try {
    App.backend = useDemo ? demoBackend() : await firebaseBackend();
  } catch (e) {
    return showLogin("Could not load Firebase: " + e.message);
  }

  $("adLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button");
    btn.disabled = true;
    $("adLoginError").textContent = "";
    try {
      await App.backend.signIn($("adEmail").value.trim(), $("adPassword").value);
    } catch (err) {
      $("adLoginError").textContent = /invalid|wrong|not-found|credential/i.test(err.code || err.message)
        ? "Wrong email or password."
        : err.message;
    } finally {
      btn.disabled = false;
    }
  });
  $("adForgot").addEventListener("click", async () => {
    const email = $("adEmail").value.trim();
    if (!email) return ($("adLoginError").textContent = "Type your email first.");
    try {
      await App.backend.resetPassword(email);
      $("adLoginError").textContent = "Password reset email sent.";
    } catch (err) {
      $("adLoginError").textContent = err.message;
    }
  });

  $("adSave").addEventListener("click", save);
  $("adPublish").addEventListener("click", publish);
  // sign out lives in the sidebar user menu (signOutFlow); sidebar toggle in sidebar.js
  $("adPreviewToggle").addEventListener("click", () => document.body.classList.toggle("ad-preview-open"));
  window.addEventListener("beforeunload", (e) => {
    if (App.dirty) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (App.dirty) save();
    }
  });

  let started = false;
  App.backend.onAuth((user) => {
    if (user && !started) {
      started = true;
      startApp(user);
    } else if (!user) {
      started = false;
      showLogin();
    }
  });
})();
