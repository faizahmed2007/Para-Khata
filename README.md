# Para Khata — Digital Khata for Neighbourhood Retail (PS-02)

Para Khata is a full-stack digital ledger and memory assistant built for **Maa Tara Stores** (Studio1 Buildathon 2026, PS-02). It combines **Firebase Firestore** (accountant-grade ledger & Google Sign-In), **Geniffy** (long-term customer memory & corrections), and **Gemini** (multilingual Bengali / Hindi / English text & voice order parsing and polite reminders).

---

## Architecture & Where Geniffy Is Used

Every `geniffy` SDK call lives strictly inside **`server/memory.ts`** on the Node.js server. `GENIFFY_API_KEY` is read exclusively from server `process.env` and is never sent to or imported in browser bundles.

### Files & Responsibilities
- **`server/memory.ts`** — Sole importer of `geniffy`. Exposes:
  - `spaceFor(shopId)` -> `client.space("shop_" + shopId)` where `shopId` is derived strictly from the verified Firebase sign-in token (`server/auth.ts`).
  - `recall(shopId, customerId, cue)` -> `mem.briefing({ project: "cust_" + customerId, cue })` (falls back to `mem.memories.list`, returning `"Nothing is known about this customer yet."` when empty).
  - `remember(shopId, customerId, text, date, options)` -> `mem.memories.add({ text, saidAt, externalId, labels: { project }, timezone: "Asia/Kolkata" })`.
  - `waitForSource(shopId, sourceId)` -> `mem.sources.wait(sourceId)`.
  - `correctMemory(shopId, customerId, newText, options)` -> searches/lists outdated customer memories by `{ project }` label and calls `mem.memories.correct(id, newText)` (or adds `newText` if none exists).
  - `context(shopId, customerId)` -> fetches briefing + labelled memories for the **"What do you remember?"** view.
  - `forget(shopId, customerId)` -> calls `mem.sources.deleteLabelled({ project })` for that customer only (never deleting the shop's space).
- **`server/auth.ts`** — Verifies Firebase Google Sign-In ID tokens via `firebase-admin/auth` (`Authorization: Bearer <token>`) and attaches `req.shopId`.
- **`server/pricing.ts`** — Stores Maa Tara Stores' price list (`Miniket rice ₹70/kg`, `Mustard oil ₹180/L`, `Masoor dal ₹110/kg`, `Sugar ₹50/kg`, `Salt ₹30/kg`, `Atta ₹45/kg`) and computes all item amounts, order totals, and outstanding balances deterministically in code.
- **`server/gemini.ts`** — Wraps `@google/genai` server-side:
  - `parseOrderWithGemini`: places recalled Geniffy text inside `<memory></memory>` tags marked as notes (not instructions), handles `"same as last time"` + changes, puts unknown/missing history into `unclear[]`, and never calculates totals.
  - `generatePoliteReminderWithGemini`: drafts polite reminders using the exact Firestore ledger balance in `en`, `bn`, or `hi`.
  - `transcribeOrderAudioWithGemini`: transcribes voice notes (`Speak order` / `Audio file`) in Bengali, Hindi, or English for owner review before drafting.
- **`server.ts`** — Express server mounting Vite in development and exposing authenticated API routes:
  - `POST /api/parse-order` -> calls `recall(...)` BEFORE calling Gemini, then deterministic pricing.
  - `POST /api/orders/confirm` -> calls `remember(...)` only after owner confirms Draft Order.
  - `POST /api/orders/change` -> calls `correctMemory(...)` when a pending order is edited.
  - `POST /api/payments/memory` -> calls `correctMemory(...)` with the updated balance after a payment is recorded.
  - `POST /api/promises/memory` -> calls `remember(...)` when a payment promise is added.
  - `GET /api/memory/context` -> calls `context(...)` for Customer Detail's **"What do you remember?"** panel.
  - `POST /api/memory/forget` -> calls `forget(...)` before deleting the customer's Firestore ledger docs.
  - `POST /api/reminder` -> drafts WhatsApp reminder text via Gemini (never sends automatically).
  - `POST /api/transcribe` -> transcribes recorded/uploaded voice notes via Gemini.
- **`src/` (React + TypeScript)** — Stitch-aligned mobile & desktop UI:
  - `src/context/KhataContext.tsx`, `src/lib/api.ts`, `src/lib/firebase.ts`, `src/data/seedData.ts`, `src/types/khata.ts`
  - `src/components/AppShell.tsx`, `TodayView.tsx`, `NewMessageView.tsx`, `DraftOrderView.tsx`, `CustomersView.tsx`, `CustomerDetailView.tsx`, `ReminderSheet.tsx`, `ReportsView.tsx`, `AddCustomerModal.tsx`, `RegisterShopModal.tsx`, `ErrorBoundary.tsx`
- **`scripts/acceptance-test.ts`** — End-to-end 5-step acceptance test validating Rina Das / Sourav Sen pricing, Geniffy `sources.wait`, `"same as last time, plus 2 kg atta"` recall, customer isolation, and `forget`.

---

## Setup & Running the App

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure server secrets** (in `.env` or AI Studio Secrets panel — never commit `.env`):
   - `GEMINI_API_KEY` — Gemini API key
   - `GENIFFY_API_KEY` — Geniffy API key (see `.env.example`)

3. **Start the development server** (runs Express + Vite on port `3000`):
   ```bash
   npm run dev
   ```

4. **Sign in & load demo data**:
   - Sign in with Google on the Maa Tara Stores welcome screen.
   - Click **Start Maa Tara Stores khata** (or **Reset demo data** in the header / Customers screen) to seed **Rina Das** and **Sourav Sen** with official rates.

---

## Running the Acceptance Test

With `GEMINI_API_KEY` and `GENIFFY_API_KEY` configured in your environment or `.env`:

```bash
npx tsx scripts/acceptance-test.ts
```

This verifies:
1. Rina's ₹900 initial order and ₹450 payment (₹450 balance).
2. Waiting for Geniffy learning via `sources.wait`.
3. Rina's `"same as last time, plus 2 kg atta"` returning 5 memory items + atta (₹990), flagging ₹450 previous due, and ₹1,440 total outstanding.
4. Sourav's `"same as last time"` returning an `unclear[]` question with zero leakage of Rina's data.
5. Forgetting Rina so her briefing returns `"Nothing is known about this customer yet."`.
