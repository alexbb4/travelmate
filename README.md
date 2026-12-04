# Travelmate

Offline-first mobile travel companion for capturing **Scrapbook memories** with markups and tracking **multi-currency group expenses & settlements** (React Native + Expo SDK 58, TypeScript, SQLite).

## Key Features

- **Scrapbook Timeline & Studio:** Capture or import travel photos, draw markups/arrows/pins, tag entries to trips, switch between **Masonry**, **Timeline Spine**, and **3× Mosaic Grid** views, search across notes/pins, and export shareable **Postcards** (`IG Stories`, `WA Status`, `More Apps`).
- **Two-Way Trip ↔ Memory Linking:** Tag memories in 1 tap from card badges or action sheets, or attach/detach Scrapbook photos directly from a Trip using a visual thumbnail grid with `Unlinked` / `In Trip` / `All` filters.
- **Multi-Currency Expense & Split Ledger:** Fast numpad expense entry with **Equal**, **Exact**, and **Percentage** splits, receipt photo attachments (`🧾` Camera / Gallery / Scrapbook), interactive trip switching, and itemized edit/delete.
- **Consolidated Settle Up & UPI Pay:** Debt-minimizing `Who Pays Whom` transfers per currency, member `Paid − Share = Net` breakdown, **Android UPI Deep Links (`⚡ UPI Pay`)** for `INR`, WhatsApp & Email consolidated slips, printable **PDF Trip Recaps**, and member-change bill reconciliation when editing trips.
- **Reminders, Themes & Device Backup:** Local scheduled reminders for memories and settlements, **White / Dark / System** themes, customizable owner profile (`"You"` by default), and portable `.json` + media backup export/restore.

## Tech Stack

- **Framework:** React Native `0.88.1` + Expo SDK `58` + Expo Router (`src/app`)
- **Storage:** `expo-sqlite` (migrated schema `v4`) + `expo-file-system` offline photo storage
- **UI & Media:** `react-native-svg`, `react-native-view-shot`, `expo-image-picker`, `expo-notifications`, `expo-print`, `expo-sharing`, `expo-document-picker`
- **Testing:** Jest + `ts-jest` for pure domain math & serialization modules

## Getting Started

```bash
npm install
npx expo start
```

- Press **`w`** for Web (`http://localhost:8081`, or `npx expo start --web --port 8085`).
- Scan the QR code with **Expo Go** on Android (`Android 7.0+`, API `24`–`36`).

## Building an Android APK (`eas.json`)

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview
```

## Verification & Tests

```bash
npx tsc --noEmit
npx jest --coverage
npx expo config --type public
```
