# Admin Dashboard — Setup Guide (Firebase)

The Admin Dashboard lives at **`/admin/`** (e.g. `https://your-site.com/admin/`).
Until Firebase is connected you can try it in **demo mode** (changes stay in your browser only).

> [!NOTE]
> The admin needs to run over **http(s)**, not by double-clicking the file.
> Locally: VS Code **Live Server**, or `npx serve .` in this folder, then open `http://localhost:…/admin/`.

---

## 1. Create the Firebase project
1. Go to https://console.firebase.google.com → **Add project**.
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** → *Production mode* → pick a region near your users (e.g. `asia-southeast1`).
4. **Image uploads (choose one):**
   - **Firebase Storage**: **Build → Storage → Get started**. This needs the *Blaze* (pay-as-you-go) plan. The free quota is far more than this site uses.
   - **Cloudinary (free, no card)**: create an account → *Settings → Upload → Add upload preset* → **Signing mode: Unsigned**. Then in `firebase-config.js` set `provider: "cloudinary"` and fill in `cloudName` and `uploadPreset`.

## 2. Connect the site
1. **Project settings (⚙) → General → Your apps → Web (`</>`)** → register an app.
2. Copy the `firebaseConfig` values into **`firebase-config.js`** (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
3. **Authentication → Settings → Authorized domains** → add your live domain (e.g. `mahar-maung.netlify.app`). `localhost` is already allowed.

## 3. Deploy the security rules
Option A: Console (copy & paste)
- **Firestore → Rules**: paste the contents of `firestore.rules` → *Publish*.
- **Storage → Rules**: paste the contents of `storage.rules` → *Publish* (only if you use Firebase Storage).

Option B: CLI
```bash
npm i -g firebase-tools
firebase login
firebase use --add            # pick your project
firebase deploy --only firestore:rules,storage
```

## 4. Create the first Owner (one time)
1. **Authentication → Users → Add user** → enter your email and a strong password.
2. Copy that user's **User UID**.
3. **Firestore → Start collection** → Collection ID `admins` → Document ID = **the UID** → fields:
   | Field | Type | Value |
   |---|---|---|
   | `role` | string | `owner` |
   | `email` | string | your email |
   | `name` | string | your name |
4. Open `/admin/`, sign in, change something and click **Publish**. 🎉

From then on, add other admins inside the dashboard (**Admins** menu, Owner only).

---

## How it works

| | Owner | Editor |
|---|:-:|:-:|
| Edit everything + upload images | ✅ | ✅ |
| Save draft | ✅ | ✅ (as *Submit for review*) |
| **Publish** to the live site | ✅ | ❌ |
| Restore old versions | ✅ | ❌ |
| Manage admins | ✅ | ❌ |

- **Save draft** stores your changes in `site/draft`. Visitors don't see them yet.
- **Publish** copies the content to `site/published` (which the public site reads) and saves a copy in **History**.
- The public site shows its built-in/cached content instantly, then loads the published version in the background. With no Firebase connection it falls back to `content.default.js`.
- **Ctrl/⌘ + S** = save draft.
- **History → ⬇ JSON / Import JSON** gives you a full backup / restore.

## Files

| File | Purpose |
|---|---|
| `content.default.js` | Built-in content (used until something is published) |
| `content-loader.js` | Loads published content for the public site (Firestore REST, cached) |
| `firebase-config.js` | Your Firebase keys + image upload provider |
| `admin/` | The dashboard (`index.html`, `admin.js`, `sections.js`, `ui.js`, `admin.css`) |
| `firestore.rules`, `storage.rules`, `firebase.json` | Security rules |

## Troubleshooting
- **"This account has no admin access"**: the `admins/{uid}` document is missing, or the document ID doesn't exactly match the user's UID.
- **"Missing or insufficient permissions"**: the rules weren't published, or an Editor tried to Publish.
- **Upload fails**: Storage isn't enabled / not on Blaze (switch to Cloudinary), or the image is over 5 MB.
- **Live site doesn't change**: hard-refresh. The site caches the last version in the browser and updates in the background on the next load.
