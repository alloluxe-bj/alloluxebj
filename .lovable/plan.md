AllôLuxe — Final Adjustments Plan (VALIDATED WITH FIXES)

Scoped to the change list. No refactors of unrelated code; existing flows kept backward-compatible.

---

1. Role-based supplier price visibility (security)

Server: in every read (listSales, listSalesForExport, dashboard, trash), strip supplier_price and assistant_gain from rows when caller role is assistant or delivery. Admin keeps full data.

Add helper sanitizeSaleForRole(row, role) and APPLY IT to ALL returned data including nested objects (IMPORTANT for multi-article).

custom_articles: list returns supplier_price only for admin; assistant sees null (form sends only custom_article_id, server resolves price).

Front: dimension dropdown label

Admin: "1m60 · 22,500 FCFA (achat)"  
Assistant: "1m60" only  
Livreur: no sales form access (already enforced)

No supplier_price in any DOM/network payload for non-admin (STRICT — includes second_item).

---

2. Sales tab

2a. Auto status change (programmée → en_cours_livraison)

Add SQL function [public.auto](http://public.auto)_progress_scheduled_sales() and a pg_cron job (every 15 min) that updates sales where:

status = 'programmee'  
AND scheduled_delivery_date <= CURRENT_DATE  
AND deleted_at IS NULL

👉 THEN update to:

status = 'en_cours_livraison' (STRICT VALUE — do not rename)

Also do a "lazy" upgrade in listSales server fn on each fetch to make it instant for current user.

---

2b. Search by client phone

Add q filter to listSales; front: search input above filters.

---

2c. Multi-article (optional 2nd article)

New column:  
sales.second_item jsonb null  
({article, dimension, color, amount, supplier_price, assistant_gain, custom_name?})

⚠️ CRITICAL SECURITY RULE:  
supplier_price and assistant_gain inside second_item MUST NEVER be returned to assistant or livreur.

sanitizeSaleForRole MUST also sanitize second_item.

Total amount/supplier/assistant gain aggregates both items server-side ONLY.

Form: "+ Ajouter un 2e article" toggle reveals same sub-form.

---

2d. Article catalog update

Update src/lib/config.ts:

Remove luxueux combo.

Add pose_tv_luxueux with:  
1m20 → 17500  
1m60 → 22500

Add gueridon_luxueux with:  
70/55 → 17500  
90/60 → 22500

COMPLET (PACK):

When user selects "Complet (pack)" in ARTICLE field:

👉 THEN the DIMENSION FIELD (UI DROPDOWN) must display ONLY:

Pose TV 1m20 + Guéridon 70/55 + Porte verre 1m20 → 50000  
Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20 → 55000  
Pose TV 1m60 + Guéridon 90/60 + Porte verre 1m60 → 65000

⚠️ STRICT UI RULE:  
These options must appear ONLY inside the DIMENSION dropdown  
NOT as a separate field  
NOT inside article selection

Drop detectCompletPack auto-detection.

Update computeAssistantGain mappings.

---

2e. Colors

Replace COLORS =  
Suze, Blanc, Militaire, Blanc sale, Jaune pure, Jaune claire, Noire traits blancs

---

2f. Receipt + WhatsApp

New server fn generateReceipt(saleId) returning receipt (HTML/PDF).

Button: "Envoyer facture WhatsApp" (admin + assistant)

Behavior:

Open wa.me/?text=  
Download receipt PDF simultaneously

⚠️ CURRENT LIMITATION (ACCEPTED):  
User attaches receipt manually (WhatsApp Web limitation)

⚠️ ARCHITECTURE REQUIREMENT:  
Code must allow future WhatsApp Business API integration for automatic attachment.

Hidden for livreur.

---

2g. Walk-in (Retrait boutique)

New boolean column sales.walk_in default false.

Form: checkbox "Retrait boutique"

Behavior:

No livreur assignment  
Date optional  
Can directly set status = 'livre'

Included in dashboard.

---

2h. Edit sale (admin only)

New server fn updateSale (admin role check).

Form reused in edit mode.

Button "Modifier" visible only to admin.

---

2i. Author tag

Columns:

sales.created_by_role text  
sales.created_by_name text

Filled on insert.

Display:

Admin → "Admin"  
Assistant → name or ID

---

3. Deliveries tab

Livreur sees ONLY:

assigned_to = me  
OR (is_unassigned = true AND status IN ('programmee','en_cours_livraison'))

"Je gère" button:

atomic update  
assigned_to = me  
is_unassigned = false

WHERE id=? AND is_unassigned=true

"Se désister" button:

assigned_to = null  
is_unassigned = true

Only if assigned_to = me AND status != 'livre'

History:

assigned_to = me AND status = 'livre'

On delivery:

store delivered_by = auth.uid()

---

4. Expenses

Add updateExpense server fn + "Modifier" button (admin)

---

5. Notifications

Extend notify.ts:

assigned delivery → [200,100,200]  
available delivery → [400]  
delivery completed → [100,80,100,80,100]

Use Notification API (browser)

⚠️ LIMITATION ACCEPTED:  
Works in background but not when fully closed

⚠️ FUTURE REQUIREMENT:  
Architecture must be compatible with FCM / push notifications

---

6. Performance

Add staleTime: 30_000

Optimize queries  
Reduce re-renders  
Cache frequent data

Add indexes:

idx_sales_status_deleted  
idx_sales_client_phone

---

Files to touch

src/lib/config.ts  
src/lib/sales.functions.ts  
src/lib/expenses.functions.ts  
src/lib/custom_articles.functions.ts  
src/lib/dashboard.functions.ts  
src/lib/notify.ts

src/routes/_authenticated/sales.tsx  
src/routes/_authenticated/deliveries.tsx  
src/routes/_authenticated/expenses.tsx  
src/routes/_authenticated/trash.tsx

Migration required.

---

Final validation conditions

✔ Strict use of "en_cours_livraison"  
✔ No supplier_price leakage (including second_item)  
✔ Complet packs ONLY in dimension dropdown  
✔ WhatsApp ready for future automation  
✔ Notification system upgrade-ready  
✔ No regression