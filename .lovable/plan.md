# AllôLuxe — Patch Global V5

Mode strict : aucune fonctionnalité existante ne sera cassée. Toutes les modifications sont additives ou des corrections ciblées.

---

## 1. Format des montants (priorité max)

Créer `formatAmount()` dans `src/lib/config.ts` :

```ts
export function formatAmount(n: number) {
  return new Intl.NumberFormat('fr-FR').format(Math.round(n));
}
```

`fmtMoney()` existant utilisera `formatAmount(n) + " FCFA"`. Aucune occurrence de `/000`. Vérification : dashboard, PDF (`receipt.ts`), inputs (sales/expenses), exports CSV, notifications.

---

## 2. Sécurité des rôles (zéro flash)

**Front** — `src/routes/_authenticated/dashboard.tsx` :

- `beforeLoad` appelle `getMe` ; si non-admin → `redirect({ to: '/app' })` AVANT tout rendu.
- `/app` dispatcher déjà en place envoie livreur → `/deliveries`, assistant → `/assistant`.

**Backend** — `src/lib/dashboard.functions.ts` :

- `getDashboard` jette `Error("Access denied")` si `!isAdmin` (déjà partiellement le cas, à durcir).

Résultat : un livreur connecté qui tape `/dashboard` est redirigé instantanément sans aucun rendu admin.

---

## 3. Limites de montants par article

Nouveau bloc dans `src/lib/config.ts` :

```ts
export const PRICE_LIMITS: Record<string, Record<string, {min:number;max:number}>> = { ... }
export function getPriceLimits(article, dimension, tvModel?) { ... }
```

**Validation front** (`sales.tsx`) : message d'erreur live sous l'input montant.
**Validation backend** (`sales.functions.ts` → `createSale`, `updateSale`) : `throw new Error("Montant hors limites pour <article>")`.

Les bornes proviennent du brief (Pose TV, Armoire, Guéridon, Guéridon rond, Télévision avec model+dim, Porte verre, Complet pack, Luxueux).

---

## 4. Gains assistants — grille linéaire

Remplacer `computeAssistantGain()` dans `src/lib/config.ts` par une table linéaire par +1000 F :

- **Pose TV 1m20 : 19k → 1500**
  **Pose TV 1m60 : 25k → 1500, 26k → 1500, 27k → 2000, 28k → 2000, 29k → 3000, 30k → 3000**
  **Pose TV 1m20 luxueux : 25k → 2000**
  **Pose TV 1m60 luxueux : 35k → 2500**
  **Guéridon 70/55 : 20k → 1500**
  **Guéridon 70/55 luxueux : 25k → 2000**
  **Guéridon 90/60 : 25k → 1500, 26k → 1500, 27k → 2000**
  **Guéridon 90/60 luxueux : 35k → 2500**
  **Guéridon rond : 10k → 1500, 11k → 1500, 12k → 2000**
  **Porte verre 1m20 : 25k → 1500, 26k → 1500, 27k → 2000**
  **Porte verre 1m60 : 30k → 2000, 31k → 2000, 32k → 2500, 33k → 3000**
  **Armoire : 2 battants 70k–90k → 5000 fixe ; 3 battants 110k–125k → 10000 fixe**
  **Complet (pack) : somme des gains des articles inclus (calculée à partir de la dimension du pack)**

**UX** sous le champ montant dans `sales.tsx` :

```
💰 Gain min: X · Gain max: Y · Gain actuel: Z
👉 Plus tu vends cher, plus tu gagnes
```

---

## 5. Dashboards modernes (additif)

- **Admin dashboard.tsx** : graphique ventes 7j (recharts AreaChart, déjà dispo), total semaine, top 3 assistants. Server fn `getWeeklyStats()`.
- **Assistant.tsx** : graph gains par jour 7j, total semaine, progression. Server fn `getMyWeeklyGains()`.

---

## 6. Notifications in-app

`notify.ts` est déjà en place. Ajouter triggers :

- vente enregistrée (toast + son `info`)
- objectif atteint (gain quotidien ≥ X) — toast `completed`
- top vendeur du jour — affichage sur assistant.tsx

---

## 7. Notifications hors-app (FCM)

**Décision** : structure prête (`public/sw.js` + manifest), mais l'activation FCM nécessite :

- secret `FCM_SERVER_KEY` (le user doit le fournir depuis Firebase Console)
- table `device_tokens` (user_id, token, platform)
- server route `/api/public/hooks/fcm-send`

Je prépare le squelette mais ne déclencherai l'envoi réel qu'après que le user fournisse `FCM_SERVER_KEY`. En attendant : in-app notifications via Supabase Realtime restent fonctionnelles.

---

## 8. Reçu premium

`src/lib/receipt.ts` : ajouter

- tampon "PAYÉ" (texte rouge tourné -20° en filigrane)
- ligne signature "Le gérant — AllôLuxe"

---

## 9. PDF fix débordement

`receipt.ts` : `autoTable` avec `styles: { overflow: 'linebreak', cellWidth: 'wrap' }` et largeurs explicites pour éviter le débordement des longues dimensions (ex. "Pose TV 1m20 + Guéridon 90/60 + Porte verre 1m20").

---

## 10. Corbeille (soft delete)

Déjà en place (`deleted_at` sur sales/expenses/other_income/custom_articles). Vérifier que la route `/trash` filtre `deleted_at IS NOT NULL` et permet la restauration (admin only).

---

## 11. Export hebdo lundi→dimanche

`export.functions.ts` : ajouter `exportCurrentWeek()` calculant le lundi 00:00 → dimanche 23:59 en `Africa/Porto-Novo`. Bouton dans dashboard.

---

## 12. Onglet Équipe

Nouvelle route `/_authenticated/team.tsx` (admin only) :

- liste assistants avec stats : ventes semaine, gains semaine, top vendeur badge 🥇🥈🥉
- server fn `getTeamStats()`

Lien dans la nav admin (route.tsx).

---

## Fichiers touchés

**Config & logique**

- `src/lib/config.ts` — `formatAmount`, `PRICE_LIMITS`, `getPriceLimits`, nouveau `computeAssistantGain` linéaire
- `src/lib/sales.functions.ts` — validation montant serveur
- `src/lib/dashboard.functions.ts` — durcir admin guard, ajouter `getWeeklyStats`
- `src/lib/team.functions.ts` (NEW) — stats équipe
- `src/lib/receipt.ts` — tampon PAYÉ, signature, fix overflow
- `src/lib/export.functions.ts` — export hebdo
- `src/lib/notify.ts` — triggers vente/objectif

**Routes**

- `src/routes/_authenticated/dashboard.tsx` — `beforeLoad` admin guard, graph semaine
- `src/routes/_authenticated/sales.tsx` — UX gain min/max/live, validation
- `src/routes/_authenticated/assistant.tsx` — graph gains, badges
- `src/routes/_authenticated/team.tsx` (NEW)
- `src/routes/_authenticated/route.tsx` — lien Équipe (admin)

**Pas de migration DB requise** pour cette phase (FCM différé en attente de `FCM_SERVER_KEY`).

---

## Hors scope explicite (à confirmer)

- **FCM push notifications réelles** : nécessitent que tu actives Firebase Cloud Messaging et me fournisses la clé serveur. Je préviens dès que tu veux activer.
- **Aucune migration DB cette phase** sauf si tu confirmes vouloir la table `device_tokens` maintenant.

---

## Question avant exécution

Veux-tu que je commence directement par les **3 points critiques** (1. format montants, 2. sécurité rôles, 3. limites + gains linéaires) puis qu'on traite le reste dans une 2e passe ? Ça limite le risque de régression sur un patch aussi large.