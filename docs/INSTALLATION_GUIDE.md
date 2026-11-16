# Installation guide

Three ways to use the app: **A.** install the ready-made release APK on a phone, **B.** run it from source on an emulator or phone (development), **C.** build and sign your own release.
Commands are for Windows PowerShell (the development machine used); use the equivalents elsewhere.

## A. Install the APK on a phone
1. Get `app-release.apk` (built in section C; a copy is kept at `dist/NotesTasks-release.apk`, see section C).
2. On the phone allow installing from this source (Settings > Apps > Special access > Install unknown apps), then open the file.
   Or from a computer with USB debugging on: `adb install -r app-release.apk`.
3. Open **Notes & Tasks**, create an account (or sign in), and allow notifications when asked (needed for reminders).
A release built without your own keystore is signed with the **debug key**: fine for your own phone, not for publishing.

## B. Run from source (development)
### Prerequisites
| Tool | Version used |
|---|---|
| Node.js | 22.11 or newer |
| JDK | 17 |
| Android Studio / SDK | platform 36-37, build-tools 37.0.0, NDK 27.1.12297006, an emulator image (Pixel 8, API 35 was used) |
| Git | any |
| (optional) Firebase CLI | `npx firebase-tools@13.35.1` (version 13 works with JDK 17) |
Set `ANDROID_HOME` to the SDK folder.

### Steps
```powershell
git clone <your repository> ; cd "To-Do custom application"
npm install --legacy-peer-deps        # --legacy-peer-deps: one Babel plugin declares a newer peer than the toolchain
```
1. **Firebase:** follow `FIREBASE_CONFIGURATION.md` (enable Email/Password, create Firestore, put `google-services.json` in `android/app/`, deploy rules and indexes).
2. **Start an emulator** (or plug in a phone with USB debugging). For the emulator used here:
   `emulator -avd Pixel8_API35 -gpu swiftshader_indirect -dns-server 8.8.8.8,1.1.1.1`
3. **Start Metro** in one terminal: `npm start`
4. **Build and install** in another (first build takes several minutes):
   ```powershell
   adb reverse tcp:8081 tcp:8081
   cd android ; .\gradlew.bat :app:installDebug ; cd ..
   ```
5. Open the app on the device. A debug build needs Metro (and the `adb reverse`) running; it cannot start without it, for example in airplane mode.

### Tests
```powershell
npm test               # 139 unit tests
npm run test:rules     # 30 Firestore rules tests (starts the emulator on port 8089; needs Java)
npx tsc --noEmit       # type check
```

### Rebuilding the editor
The rich-text editor is a separate small web app (`editor-web`) bundled into `src/editor/editorHtml.ts`. Only after changing it: `npm run build:editor`.

## C. Build the release APK
```powershell
cd android
.\gradlew.bat :app:assembleRelease
```
Output: `android\app\build\outputs\apk\release\app-release.apk` (about 4 minutes; the first build downloads a lot; the JavaScript is compiled to Hermes bytecode and embedded, so the release app needs no development computer). To keep a copy where section A expects it:
```powershell
cd .. ; New-Item -ItemType Directory -Force dist | Out-Null
Copy-Item android\app\build\outputs\apk\release\app-release.apk dist\NotesTasks-release.apk
```
The APK contains all four CPU architectures (about 90 MB). If a download timeout stops the build, run it again; it resumes. For a smaller phone-only APK you can limit the architectures: `.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a` (not built or tested here).

### Signing a real release
Only you should create and keep the key. Once:
```powershell
keytool -genkeypair -v -storetype PKCS12 -keystore android\app\notestasks-release.jks -alias notestasks -keyalg RSA -keysize 2048 -validity 10000
```
(keytool asks for the passwords and your details.) Then create `android\keystore.properties` (git-ignored, never commit it):
```
storeFile=notestasks-release.jks
storePassword=<your store password>
keyAlias=notestasks
keyPassword=<your key password>
```
Run `assembleRelease` again; Gradle now signs with your key. **Back up the .jks file and the passwords**: without them you cannot ship updates to people who installed the app. An APK signed with a different key cannot be installed over an existing one (uninstall first, which deletes the local database; synced data stays in Firebase).

## Uninstalling / starting fresh
Uninstall the app, or clear its storage, to delete the phone's local copy. Your data stays in Firestore and downloads again at the next sign-in.

## Common problems
| Problem | Fix |
|---|---|
| `npm install` fails with ERESOLVE | use `--legacy-peer-deps` |
| Red screen "Unable to load script" | Metro is not running or `adb reverse tcp:8081 tcp:8081` was not run (airplane mode also drops it) |
| Build fails on `google-services.json` | file missing from `android/app/` |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | the installed copy was signed with another key: uninstall it first |
| Emulator cannot sign in | give it DNS: `-dns-server 8.8.8.8,1.1.1.1` |
| Notifications do not appear | allow them in Profile > Reminders or the phone's app settings |
