/* =========================================================
   Emulator helper (local testing only — never touches production)
     node tools/emulator.js seed   → create test Owner + Editor logins
     node tools/emulator.js test   → run security-rule checks
     node tools/emulator.js reset  → wipe emulator Auth + Firestore
   Requires: npm run emulators  (running in another terminal)
   ========================================================= */
const PROJECT = "demo-mahar";
const AUTH = "http://127.0.0.1:9099";
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const STORAGE = "http://127.0.0.1:9199";

const USERS = [
  { email: "owner@test.local", password: "owner1234", name: "Test Owner", role: "owner" },
  { email: "editor@test.local", password: "editor1234", name: "Test Editor", role: "editor" },
  { email: "stranger@test.local", password: "stranger1234", name: "Not an admin", role: null },
];

async function call(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { ok: res.ok, status: res.status, body };
}

/* sign up (or sign in if it exists) → { uid, token } */
async function login(u) {
  const q = "?key=demo-key";
  let r = await call(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword${q}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: u.email, password: u.password, returnSecureToken: true }),
  });
  if (!r.ok) {
    r = await call(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp${q}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: u.email, password: u.password, returnSecureToken: true }),
    });
  }
  if (!r.ok) throw new Error(`auth failed for ${u.email}: ${JSON.stringify(r.body)}`);
  return { uid: r.body.localId, token: r.body.idToken };
}

const str = (v) => ({ stringValue: String(v) });
/* write a doc; token "owner" = admin bypass (emulator only) */
const write = (path, fields, token) =>
  call(`${FS}/${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ fields }),
  });
const read = (path, token) => call(`${FS}/${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

async function ensureUp() {
  try {
    await fetch(AUTH);
    await fetch(`http://127.0.0.1:8080/`);
  } catch {
    console.error("✗ Emulators are not running. Start them first:  npm run emulators");
    process.exit(1);
  }
}

async function seed() {
  await ensureUp();
  for (const u of USERS) {
    const { uid } = await login(u);
    if (u.role) await write(`admins/${uid}`, { email: str(u.email), name: str(u.name), role: str(u.role) }, "owner");
    console.log(`✓ ${u.role || "no access"}  ${u.email} / ${u.password}`);
  }
  console.log("\nOpen http://127.0.0.1:5000/admin/ and sign in with one of the accounts above.");
}

async function test() {
  await ensureUp();
  const [owner, editor, stranger] = await Promise.all(USERS.map(login));
  const json = str(JSON.stringify({ schema: 1, test: Date.now() }));
  const results = [];
  const expect = async (name, promise, shouldPass) => {
    const r = await promise;
    const pass = shouldPass ? r.ok : !r.ok;
    results.push(pass);
    console.log(`${pass ? "✓" : "✗"} ${name}  (HTTP ${r.status}, expected ${shouldPass ? "allow" : "deny"})`);
  };

  console.log("— Firestore rules —");
  await expect("Owner can publish site/published", write("site/published", { json, publishedBy: str("rules-test") }, owner.token), true);
  await expect("Anyone (not signed in) can read site/published", read("site/published"), true);
  await expect("Editor CANNOT publish site/published", write("site/published", { json }, editor.token), false);
  await expect("Non-admin CANNOT publish site/published", write("site/published", { json }, stranger.token), false);
  await expect("Editor can submit draft (status=pending)", write("site/draft", { json, status: str("pending") }, editor.token), true);
  await expect("Editor CANNOT save draft as status=draft", write("site/draft", { json, status: str("draft") }, editor.token), false);
  await expect("Owner can save draft", write("site/draft", { json, status: str("draft") }, owner.token), true);
  await expect("Non-admin CANNOT read the draft", read("site/draft", stranger.token), false);
  await expect("Not signed in CANNOT read the draft", read("site/draft"), false);
  await expect("Editor CANNOT make themselves owner", write(`admins/${editor.uid}`, { role: str("owner") }, editor.token), false);
  await expect("Non-admin CANNOT add themselves as admin", write(`admins/${stranger.uid}`, { role: str("owner") }, stranger.token), false);
  await expect("Owner can change an admin role", write(`admins/${editor.uid}`, { email: str(USERS[1].email), name: str(USERS[1].name), role: str("editor") }, owner.token), true);
  await expect("Editor CANNOT write history", call(`${FS}/history`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${editor.token}` }, body: JSON.stringify({ fields: { json } }) }), false);
  await expect("Not signed in CANNOT list admins", read("admins"), false);

  console.log("— Storage rules —");
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
  const up = (token, type = "image/png", name = `rules-test-${Date.now()}.png`) =>
    call(`${STORAGE}/v0/b/${PROJECT}.appspot.com/o?name=${encodeURIComponent("uploads/" + name)}`, {
      method: "POST",
      headers: { "Content-Type": type, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: png,
    });
  await expect("Editor can upload an image", up(editor.token), true);
  await expect("Non-admin CANNOT upload", up(stranger.token), false);
  await expect("Not signed in CANNOT upload", up(null), false);
  await expect("Admin CANNOT upload a non-image file", up(owner.token, "text/html", "evil.html"), false);

  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} checks passed`);
  // restore a clean published state
  await call(`${FS}/site/published`, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
  await call(`${FS}/site/draft`, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
  process.exit(ok === results.length ? 0 : 1);
}

async function reset() {
  await ensureUp();
  await call(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
  await call(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
  console.log("✓ Emulator Auth + Firestore wiped. Run `npm run seed` to recreate test logins.");
}

const cmd = process.argv[2];
({ seed, test, reset }[cmd] || (() => console.log("usage: node tools/emulator.js seed|test|reset")))().catch((e) => {
  console.error("✗", e.message);
  process.exit(1);
});
