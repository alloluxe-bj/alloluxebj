This request bundles ~10 large features. I'd like to confirm scope and sequencing before implementing — building all of this in one shot risks breaking the working system you asked me to protect.

## What's requested

1. **Smart notifications** (in-app push + sound + vibration) for new deliveries (→ livreur) and completed deliveries (→ admin), via Supabase Realtime.
2. **WhatsApp notifications** to livreurs (+22951382769),(+22960824282) and admin (+22959496476) — requires a WhatsApp provider (Twilio recommended, available as connector).
3. **Auto-link client phones to `wa.me/**` in delivery views.
4. **New product catalog**:
  - Armoires (2 battants 60k, 3 battants 85k)
  - Modèle luxueux (Pose TV 1m60 + Guéridon 90/60 → fournisseur 22500)
  - "Article Autre" — custom dynamic article with no duplicates
  - "Complet" smart pack (66k/73k/90k auto-detected from amount, fournisseur 50k/55k/65k)
5. **Color list replacement**: Suze, Blanc, Jaune, Militaire, Blanc sale, Noir traits blancs.
6. **"Autres entrées"** (additional income) — new table + UI, factored into profit/économie + dashboard.
7. **Dashboard filters**: 7j / 1m / 3m / 6m / 12m (already exists, confirm).
8. **Export** livré-only, last 6 days, PDF + Excel, excludes prix fournisseur and deleted/non-livré.
9. **Assistants role** — new role in existing user system:
  - Self-register → admin approval
  - Personal dashboard (sales, gains, filters)
  - Weekly gain logic: `SUM(gains) - 8000`
  - Can add/view sales, not delete; cancellation requires reason
  - Per-sale `assistant_gain` stored
  - Admin sees sales/profits per assistant
10. **Smart livreur assignment**:
  - Dropdown shows only "available" livreurs (no pending delivery)
    - If none available → fallback: sale visible to all livreurs with "Je gère" button (first-click claims)
11. **Corbeille extension** for assistants (restrict / restore / hard delete) — already exists for sales/expenses/agents.
12. **History entries** for all new actions.

## Risks / open questions

- **WhatsApp provider**: Twilio is the cleanest path (already documented connector). Confirm you want Twilio — I'll need you to connect it (one click) and approve a WhatsApp sandbox/number. Alternative: skip WhatsApp for now and ship only in-app notifications.
- **Assistant `gain` formula**: what's the per-sale gain? Fixed amount? Percentage of profit? You mentioned `SUM(gains) - 8000` weekly but not how each gain is computed.
- **"Complet" pack**: ranges (60k–66k → 66k) — what about 67k–69k? Round to nearest? Reject?
- **Article Autre persistence**: should custom articles persist in DB (new `custom_articles` table) and appear in future dropdowns, or be one-off per sale?
- **Smart livreur "available"**: definition — livreur with zero `en_cours` sales assigned? Currently the schema has no `assigned_to` on sales, so this requires a new column + assignment flow.
- **UI modernization scope**: I'll polish cards/spacing/typography on Sales, Deliveries, Expenses, Trash, Agents, Assistant pages — keeping Dashboard untouched.

## Proposed sequencing (3 batches)

**Batch A — Data & catalog (low risk)**

- Add color list, new articles (Armoires, Luxueux, Complet pack auto-detect, Article Autre)
- "Autres entrées" table + UI + dashboard integration
- Export livré PDF/Excel
- `wa.me/` link in deliveries

**Batch B — Roles & assignment**

- Add `assistant` role + approval flow + assistant dashboard + per-sale gain
- Cancellation reason field
- Smart livreur assignment (`assigned_to` column, available-dropdown, "Je gère" fallback)
- Corbeille assistant management

**Batch C — Notifications**

- Supabase Realtime in-app push (sound + vibration)
- WhatsApp via Twilio connector (after you connect it)
- History entries for all new actions

**Batch D — UI polish** across non-dashboard pages.

## My ask

Please answer:

1. **WhatsApp provider**: Twilio (I'll prompt you to connect) or skip WhatsApp? Skip Whatsapp
2. **Assistant gain formula**: how is each sale's `assistant_gain` calculated? 💰 GAINS SYSTEM (REAL-TIME)
  Each sale generates:
  assistant_gain
  ### RULES
  Pose TV  
  19k → 1500  
  25k → 1500  
  28k–29.999 → 2500  
  30k → 3000
  Guéridon  
  20k → 2000  
  25k → 2000  
  27k → 2500
  Guéridon rond  
  12k → 2000  
  10k–11k → 1500
  Porte verre  
  27k → 2500  
  25k → 2000  
  30k → 2000  
  30.001–32.999 → 2500  
  33k → 3000
  Armoires  
  2 battants: 70k–90k → 5000  
  3 battants: 100k–125k → 10000
  COMPLET  
  Gain = SUM of items
  ---
  ## 📈 WEEKLY LOGIC
  assistant_total = SUM(gains) - 8000
  ---
  ## 📊 GLOBAL PROFIT (ADMIN)
  ONLY COUNT:
  (profit vente - assistant_gain)
3. **"Complet" pack amount ranges**: how to handle amounts between defined ranges (e.g. 66k)? **"Complet" pack amount ranges:**  
👉 Use **smart rounding to the nearest defined pack**
  - 64k–66k → 66k
  - 69k–73k → 73k
  - 80k–90k → 90k  
  ➡️ No rejection, always auto-adjust.
4. **Article Autre**: persist as reusable catalog entries or one-off? 👉 Persist as **reusable catalog entries (stored in DB)**  
➡️ Must prevent duplicates and be selectable in future sales.
5. **Should I ship Batch A first** and confirm it works before B/C/D, or do you want everything in one go (higher risk)? 👉 Build **everything in one go**  
➡️ BUT strictly follow the existing anti-bug and safe-loading rules to avoid breaking the system.

Once answered I'll implement.