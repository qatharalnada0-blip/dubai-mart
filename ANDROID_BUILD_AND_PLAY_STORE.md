# Dubai Mart POS — Android Build & Google Play Store Guide

**Application Name:** `Dubai Mart POS`  
**Permanent Package ID:** `com.dubaimart.pos`  
**Current Version:** `1.0.0` (`versionCode 1`)  
**Target / Compile SDK:** Android API **36** (compliant with Google Play requirements)  
**Minimum SDK:** Android API **24** (Android 7.0+)  
**Framework:** Existing React + TypeScript + Vite + Firebase + IndexedDB POS wrapped with **Capacitor 8**  
**Web POS Status:** Fully preserved. Desktop browsers continue working unchanged.

> **Important Honesty Notice:**  
> This cloud build container includes Node.js (`v22.24.0`) and npm, **not** Java/JDK, Gradle, `keytool`, or the Android SDK. Therefore, the **Debug APK** and signed **Release AAB** have **not** been compiled or tested on a physical Android device inside this container. Follow the steps below on your local computer with Android Studio to build, sign, and test on real Android hardware before publishing to Google Play.

---

## 1. Prerequisites & Android Studio Setup

1. Install the latest stable **Android Studio** (includes bundled JDK 21).
2. In Android Studio → **Settings / Preferences → Languages & Frameworks → Android SDK**:
   - **SDK Platforms:** Install **Android 16 (API Level 36)**.
   - **SDK Tools:** Install **Android SDK Build-Tools 36**, **Android SDK Platform-Tools**, and **Android Emulator** (optional).
3. Install **Node.js 22 LTS** on your computer.
4. In the project root folder, install dependencies and sync the web bundle into Android:
   ```bash
   npm install
   npm run build:android
   ```
   (`npm run build:android` runs `vite build && cap sync android`.)
5. Open the Android project in Android Studio:
   ```bash
   npm run cap:open:android
   ```
   Wait for Gradle sync to finish completely.

---

## 2. Firebase Android App Registration (Authentication & Firestore)

Your existing Firebase project (`ai-studio-applet-webapp-430d5`) powers both the web POS and Android POS with shared real-time Firestore data.

1. Open **Firebase Console → Project Settings → Your apps → Add app → Android**.
2. Enter:
   - **Android package name:** `com.dubaimart.pos`
   - **App nickname:** `Dubai Mart POS Android`
   - **Debug signing certificate SHA-1** (obtain with `cd android && ./gradlew signingReport` or `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android`).
3. Later, also add your **Release Keystore SHA-1 & SHA-256** and **Google Play App Signing SHA-1 & SHA-256** (from Play Console → Setup → App integrity).
4. Download `google-services.json` and place it at:
   ```
   android/app/google-services.json
   ```
   *(Note: `android/app/build.gradle` already detects `google-services.json` automatically and applies the Google Services plugin when present.)*
5. **Security Reminder:** Never put Firebase Admin SDK service-account keys or private secrets into the React app or Android folder. Client config (`firebase-applet-config.json` / `google-services.json`) is protected by your deployed `firestore.rules` and Authentication checks.
6. **Testing Google Sign-In on Android WebView:** Verify Google Sign-In on a real Android phone/tablet. Because some Android WebView configurations restrict popup OAuth flows, verify whether `signInWithPopup` completes cleanly on your target devices; if your Play Store test device blocks the popup inside WebView, add `@capacitor-firebase/authentication` for native Credential Manager Google Sign-In linked to the same Firebase project.

---

## 3. Building the Debug APK for Real-Device Testing

Inside Android Studio:
- Menu: **Build → Build Bundle(s) / APK(s) → Build APK(s)**
- Output path: `android/app/build/outputs/apk/debug/app-debug.apk`

Or via terminal (from the project root):
```bash
cd android
./gradlew assembleDebug
```
On Windows PowerShell:
```powershell
cd android
.\gradlew.bat assembleDebug
```

Install onto a connected Android phone or tablet (USB Debugging enabled):
```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

---

## 4. Configuring Release Signing (Never Commit Secrets)

1. Generate a **permanent** upload keystore (store it safely in multiple encrypted backups — losing it prevents updating your app if Play App Signing is not configured):
   ```bash
   keytool -genkey -v \
     -keystore dubaimart-release.jks \
     -alias dubaimart-pos \
     -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Copy the template file:
   ```bash
   cp android/keystore.properties.example android/keystore.properties
   ```
3. Fill in `android/keystore.properties` with your real keystore path and passwords:
   ```properties
   storeFile=/ABSOLUTE/PATH/TO/dubaimart-release.jks
   storePassword=YOUR_STORE_PASSWORD
   keyAlias=dubaimart-pos
   keyPassword=YOUR_KEY_PASSWORD
   ```
   *(Already excluded from Git via `.gitignore`.)*
4. Alternatively, CI/CD environments may pass environment variables:
   - `DM_KEYSTORE_PATH`
   - `DM_KEYSTORE_PASSWORD`
   - `DM_KEY_ALIAS`
   - `DM_KEY_PASSWORD`

---

## 5. Building the Signed Release AAB for Google Play

Always rebuild and sync the web app before generating a release bundle:
```bash
npm run build:android
cd android
./gradlew bundleRelease
```
Output path:
```
android/app/build/outputs/bundle/release/app-release.aab
```

Or via Android Studio: **Build → Generate Signed Bundle / APK → Android App Bundle**.

*(Release builds automatically enable `minifyEnabled true`, `shrinkResources true`, HTTPS-only network policy, and `allowBackup="false"` while preserving Capacitor & `ThermalPrinterPlugin` via `android/app/proguard-rules.pro`.)*

To release future updates, increment both `versionCode` (integer: `2`, `3`, ...) and `versionName` (e.g., `"1.0.1"`) in `android/app/build.gradle`.

---

## 6. Thermal Bluetooth & USB Printer Integration (58mm & 80mm)

This project includes a custom native Capacitor plugin (`ThermalPrinterPlugin.java`) and pure TypeScript ESC/POS encoder (`src/lib/escPos.ts`):
- **58mm thermal rolls:** 32 characters/line
- **80mm thermal rolls:** 48 characters/line
- **Bluetooth SPP printers:**
  1. Pair the thermal printer once in Android Bluetooth Settings.
  2. In **Dubai Mart POS → Settings & Users → Thermal Printer Setup**, tap **Scan Paired Bluetooth Printers**.
  3. Grant **Nearby devices** (`BLUETOOTH_CONNECT`) permission when prompted.
  4. Select the printer and tap **Print Test Slip**.
- **USB OTG printers:**
  1. Plug the thermal printer in with an OTG adapter.
  2. Tap **Scan USB OTG Printers**, select the printer, and approve Android's USB permission dialog.
- **Browser / System Print fallback:** The **Print (58mm/80mm)** button using `window.print()` remains available on both web and Android.

---

## 7. Google Play Data Safety Form Answers

Use this table when completing **Google Play Console → App content → Data safety**:

| Data Category | Data Type | Collected? | Shared w/ 3rd Parties? | Purpose | Optional / Required |
| --- | --- | --- | --- | --- | --- |
| Personal info | Name | Yes | No | App functionality, Account management (staff & optional customer billing records) | Required for staff; optional for walk-in customers |
| Personal info | Email address | Yes | No | App functionality, Account management (Firebase Authentication login) | Required for staff login |
| Personal info | Phone number | Yes | No | App functionality (optional customer/supplier ledger contacts entered by staff) | Optional |
| Personal info | Address | Yes | No | App functionality (optional store/customer/supplier delivery address) | Optional |
| Financial info | Purchase history / invoices | Yes | No | App functionality (store POS sales, credit balances, supplier purchases) | Required for POS records |
| Photos and videos | Photos | Yes (optional) | No | App functionality (product images/receipts uploaded by Admin to Firebase Storage) | Optional |
| App info and performance | Audit/activity logs | Yes | No | Security & fraud prevention (cashier/admin audit trail inside Firestore) | Required |

Additional Data Safety checkboxes:
- **Is all user data encrypted in transit?** **Yes** (HTTPS/TLS enforced by `network_security_config.xml`).
- **Do you provide a way for users to request data deletion?** **Yes** (contact `+92 336 2201980` or `qatharalnada0@gmail.com`, listed inside the app and Privacy Policy).
- **Ads / Advertising ID:** **No ads** and **no advertising SDKs**.
- **Location data:** **Not collected** (`BLUETOOTH_SCAN` uses `neverForLocation`).

---

## 8. Google Play Store Publishing Checklist

### Store Listing & Assets
- [ ] Host `public/privacy-policy.html` at a public HTTPS URL (e.g., `https://yourdomain.com/privacy-policy.html`) and enter that URL in **Play Console → App content → Privacy Policy**.
- [ ] Upload **App icon (512×512 PNG)**: generated at `public/play-store-icon-512.png`.
- [ ] Create and upload **Feature graphic (1024×500 PNG)**.
- [ ] Upload at least **2 phone screenshots** and **tablet screenshots (7-inch & 10-inch)** captured from real devices running the app.
- [ ] Complete **App access** instructions (provide a dedicated reviewer test account or explain business-only staff access).
- [ ] Complete **Content rating**, **Target audience**, and **Data safety** forms (section 7 above).
- [ ] Confirm **API 36** target SDK (`compileSdkVersion = 36`, `targetSdkVersion = 36` already configured in `android/variables.gradle`).

### Mandatory Real-Device Testing Checklist (Before Submitting)
- [ ] Test install & cold launch on an **Android phone** and an **Android tablet** (portrait & landscape).
- [ ] Confirm **branded splash screen** appears smoothly and hides once authentication loads.
- [ ] Confirm **staff Google Sign-In**, role permissions (Admin vs Cashier), and session persistence after app restart.
- [ ] Test **POS Billing** end-to-end: barcode search, decimal weights, discounts, split payments, hold/resume orders, duplicate checkout prevention.
- [ ] Test **Airplane Mode / Offline Billing**: complete a sale offline, verify queued count badge, restore internet, confirm automatic Firestore sync without duplicate invoices.
- [ ] Test **Android hardware Back button**: closes Receipt modal → Privacy modal → Drawer → returns to home tab → exits app at root.
- [ ] Test **Bluetooth thermal printer** (58mm & 80mm) — verify alignment, totals, PKR formatting, and paper cut.
- [ ] Test **USB OTG thermal printer** (58mm & 80mm) — verify USB permission prompt and crisp receipt print.
- [ ] Test **Release build (`bundleRelease` / internal testing track)** specifically to confirm ProGuard minification does not break Firebase or `ThermalPrinterPlugin`.
- [ ] Verify desktop web POS still works identically with no regressions.
