# Firebase configuration

Everything here uses the **free Spark plan**. Billing is not required and must not be enabled.

| Item | Value |
|---|---|
| Firebase project id | `to-do-reactnative-project` (see `.firebaserc`) |
| Android package name | `com.pranay.notestasks` |
| Services used | Authentication (Email / Password), Cloud Firestore (native mode) |
| Services not used | Cloud Storage, Cloud Functions, Cloud Messaging, Analytics, Crashlytics, App Check |

## One-time setup in the Firebase console (manual steps)
1. **Create the project** (or reuse yours) and keep it on Spark.
2. **Authentication > Sign-in method:** enable **Email/Password**. (No SMS, so no cost.)
3. **Firestore Database > Create database:** production mode, native mode, choose a region close to you (cannot be changed later).
4. **Project settings > Your apps > Add app > Android:** package name `com.pranay.notestasks`. SHA-1 is **not** needed for email + password.
5. **Download `google-services.json`** and put it at `android/app/google-services.json`. It is git-ignored; every developer machine needs its own copy.
6. If you use a different project, change the id in `.firebaserc` and in the commands below.

## Deploying rules and indexes (command line)
The CLI needs a login once (`npx firebase-tools@13.35.1 login`; version 13 because newer ones need JDK 21).
```sh
npx firebase-tools@13.35.1 deploy --only firestore:rules,firestore:indexes --project to-do-reactnative-project
```
* `firestore.rules` - owner-only access, exact key sets, version / timestamp rules, hard delete only from the trash.
* `firestore.indexes.json` - 25 composite indexes. A query that needs a missing index fails with a link in the error text that creates it.

## Testing the rules locally (no cloud involved)
```sh
npm run test:rules     # starts the Firestore emulator on port 8089 and runs tests/rules.test.js (30 tests)
```
Needs JDK 17+ (Java) on the PATH.

## What the app stores
`users/{uid}` (profile) and `users/{uid}/{notes,tasks,checklists,folders,categories}`; see `FIRESTORE_DATABASE_DESIGN.md`.

## Troubleshooting
| Symptom | Likely cause |
|---|---|
| `[firestore/permission-denied]` on everything | rules not deployed, or you are not signed in |
| `permission-denied` only on updates | a client sends a field the rules forbid (this happened once with `createdAt`; the sync sends only allowed fields) |
| `failed-precondition ... requires an index` | deploy `firestore.indexes.json`, or open the link in the message |
| App cannot sign in, `auth/network-request-failed` | no internet (the emulator needs working DNS: start it with `-dns-server 8.8.8.8`) |
| Build error about `google-services.json` | the file is missing from `android/app/` |
| Sync dialog shows "refused by the server and are being retried" | open the dialog: it prints the server's message; usually a rules mismatch |

## Things you must not do
Do not enable billing, do not commit `google-services.json`, keystores or passwords, and do not loosen the rules to "make an error go away" (fix the client instead; the rules tests will tell you what they allow).
