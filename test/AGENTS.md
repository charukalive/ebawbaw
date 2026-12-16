# Sanctuary Project Summary

## Architecture
- **Backend**: Firebase Firestore (cloud-hosted, not emulator)
- **Frontend**: Vanilla JS, modular ES6 imports, Tailwind CSS
- **No npm/build step** — JS modules loaded via `importmap` in index.html

## Modules
- `app.js` — main entry, tab switching, init
- `db.js` — Firestore helpers (collection, addDoc, etc.)
- `state.js` — shared state + auto-sync subscribers
- `auth.js` — login/logout, session management
- `animals.js` — animal CRUD, dashboard grid, animal modal
- `treatments.js` — treatments tab with date/animal/stock filters
- `activitylog.js` — activity log tab with filters by date/animal/type
- `reports.js` — reporting tab with export (CSV/JSON/Excel) via SheetJS
- `stock.js` — stock management, low stock, batch history
- `data.js` — data import/export
- `hr.js` — HR employee management
- `notifications.js` — notification ticker
- `settings.js` — app settings (logo, org name, intervals)
- `outbreaks.js` — outbreak ticker/display
- `ui.js` — modal, loading overlay, toast helpers
- `utils.js` — shared helpers (esc, today, getStatusColor, etc.)

## Key Conventions
- Use `window.*` for functions called from inline HTML event handlers
- Never use `return` inside `onSnapshot` callbacks
- Use `handleFirestoreError` for Firestore error handling
- Status pill: `getStatusColor(status)` + Tailwind pill classes
- Only commit when explicitly asked

## Accomplished Features
- Animal Dashboard — grid view, modal with full details, filters
- Stock Management — CRUD, low stock alerts, stock history per animal
- Animals Module — full CRUD with treatment/rehoming/death recording
- HR Module — employee management
- Data Module — bulk import/export (CSV/JSON)
- Reporting — Performance Summary, Animal Master List, Rehomed Animals, Treatments, Activity Log, Donations, Stock Report with CSV/JSON/XLSX export
- Treatments Tab — dedicated nav tab with date range, animal search, stock item filters
- Activity Log Tab — dedicated nav tab with date range, animal search, and activity type filters
- Settings — logo upload, org name, interval tracking dates
- Auth — login with session persistence
