# Testing Before Deploy (Firebase Emulator)

Test the **whole system** on your own machine before going live: login, Owner/Editor roles, Save draft / Publish, image uploads, Security Rules.
Everything runs against a throw-away local project called **`demo-mahar`**, so nothing touches the real site or a real Firebase project.

## Requirements (one time)
- **Node.js 18+**
- **Java 21+**: `winget install Microsoft.OpenJDK.21`
- **Firebase CLI**: `npm install -g firebase-tools`

## Run it

**Terminal 1: start the emulators** (keep it open)
```bash
npm run emulators
```

**Terminal 2: create the test logins** (first time, or after `npm run reset`)
```bash
npm run seed
```

| Account | Password | Role |
|---|---|---|
| `owner@test.local` | `owner1234` | Owner |
| `editor@test.local` | `editor1234` | Editor |
| `stranger@test.local` | `stranger1234` | no access |

## Open

| What | URL |
|---|---|
| **Site** (reads the published content) | http://127.0.0.1:5000/ |
| **Admin Dashboard** | http://127.0.0.1:5000/admin/ |
| **Emulator UI** (see data, users, uploaded files) | http://127.0.0.1:4000/ |

Pages served on port **5000** switch to emulator mode automatically. On other local servers, add `?emulator` to the URL (and `?emulator=0` to switch it off).

## Manual test checklist

**Owner** (`owner@test.local`)
- [ ] Sign in, all 10 menus visible (including **Admins**)
- [ ] Change a text → the preview updates instantly → status shows *Unsaved changes*
- [ ] **Save draft** → reload the page → the change is still there, and the live site (port 5000) is still unchanged
- [ ] **Publish** → reload the site → the change is live
- [ ] Upload a new logo / league logo → the image shows → the file appears in Emulator UI → Storage
- [ ] Contact Buttons: disable channels until only 1 is left → the button opens the link directly; 0 → the button disappears
- [ ] FAQ: add a question → Publish → it appears on the site in EN and MY
- [ ] History: the publish is listed → **Restore** an older version → Publish
- [ ] Admins: create a new editor → sign in with it in a private window

**Editor** (`editor@test.local`)
- [ ] No **Publish** button and no **Admins** menu
- [ ] **Submit for review** works → sign in as Owner → "submitted changes for review" message → Publish

**No access** (`stranger@test.local`)
- [ ] Sign-in shows *"This account has no admin access"*

## Automated Security Rules check
With the emulators running:
```bash
npm run test:rules
```
This tries 18 allowed/forbidden actions (e.g. *Editor cannot publish*, *non-admin cannot upload*) and prints ✓/✗ for each.

## Reset
```bash
npm run reset    # wipe test users + data
npm run seed     # recreate the test logins
```
Emulator data is saved to `.emulator-data/` when you stop the emulators (Ctrl+C) and reloaded on the next start.

## When everything passes → deploy
Follow **ADMIN_SETUP.md** (create the real project, paste the config, deploy rules, create the Owner).
