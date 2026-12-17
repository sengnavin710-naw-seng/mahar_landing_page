/* =========================================================
   FIREBASE CONFIG — paste your project's web config here
   Firebase Console → Project settings → General → Your apps
   → Web app → "SDK setup and configuration" → Config
   (These values are public by design; security comes from
    firestore.rules / storage.rules.)
   ========================================================= */
window.FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: "",
};

/* =========================================================
   IMAGE UPLOADS (Admin Dashboard)
   provider: "firebase"   → Firebase Storage (needs Blaze plan)
             "cloudinary" → Cloudinary unsigned upload (free plan)
   For Cloudinary: Settings → Upload → Add upload preset
   → Signing mode: "Unsigned", then fill cloudName + uploadPreset.
   ========================================================= */
window.IMAGE_UPLOAD = {
  provider: "firebase",
  cloudinary: { cloudName: "", uploadPreset: "" },
  maxSizeMB: 5,
};

/* used in uploaded file names, e.g. logos/mahar-maung_logo-1734…png */
window.SITE_ID = "mahar-maung";

/* =========================================================
   LOCAL TESTING — Firebase Emulator Suite (see TESTING.md)
   Only on localhost / 127.0.0.1:
     • open any page with  ?emulator    → switch ON  (remembered)
     • open any page with  ?emulator=0  → switch OFF
   When ON, the site + admin talk to the local emulators with a
   throw-away "demo-mahar" project; your real config is ignored.
   ========================================================= */
(function () {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  if (!local) return;
  const q = new URLSearchParams(location.search);
  if (q.has("emulator")) localStorage.setItem("mm-emulator", q.get("emulator") === "0" ? "0" : "1");
  // served by the Firebase Hosting emulator (port 5000) → emulator mode by default
  const flag = localStorage.getItem("mm-emulator");
  const on = flag === "1" || (flag === null && location.port === "5000");
  if (!on) return;

  window.FIREBASE_CONFIG = {
    apiKey: "demo-key",
    authDomain: "demo-mahar.firebaseapp.com",
    projectId: "demo-mahar",
    storageBucket: "demo-mahar.appspot.com",
    appId: "demo-app",
  };
  window.IMAGE_UPLOAD = { ...window.IMAGE_UPLOAD, provider: "firebase" };
  window.FIREBASE_EMULATORS = { host: "127.0.0.1", auth: 9099, firestore: 8080, storage: 9199 };
})();
