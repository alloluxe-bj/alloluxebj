# Phase 3 — Notifications Web Push + Workflow Livraison + Fournisseur

Strict mode: additif, zéro régression sur l'existant.

## 1. Notifications hors-app (Web Push natif, sans Firebase)

**Stack** : VAPID + Web Push API + Service Worker (déjà présent `firebase-messaging-sw.js`, sera remplacé par `sw-push.js` neutre).

**Migration DB** — table `push_subscriptions`:
- `id uuid pk`, `user_id uuid → auth.users`, `endpoint text unique`, `p256dh text`, `auth text`, `created_at timestamptz`
- RLS: user gère ses propres subs, service_role full

**Secrets auto-générés** : `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` + `VAPID_SUBJECT` (mailto).
→ Je génère localement avec `web-push generate-vapid-keys`, j'ajoute via `secrets--add_secret` (pas d'action user).

**Backend**:
- `src/lib/push.server.ts` : helper `sendWebPush(userId, payload)` utilisant `web-push` npm
- Server fn `subscribeToPush({endpoint, keys})` → enregistre subscription
- Server fn `unsubscribeFromPush(endpoint)`
- Tous les triggers existants `notify.ts` côté serveur appellent aussi `sendWebPush`

**Frontend**:
- `src/lib/push-client.ts` : `enablePush()` demande permission, register SW, `pushManager.subscribe({applicationServerKey: VAPID_PUBLIC})`, envoie au backend
- Appelé automatiquement après login dans `_authenticated/route.tsx`
- Re-souscription si endpoint expiré (catch 410)

**SW** (`public/sw-push.js`) :
- `push` event → `showNotification(title, {body, icon, badge, data:{url}})`
- `notificationclick` → `clients.openWindow(data.url)`

**Fallback**: si permission refusée → uniquement in-app (existant intact).

## 2. Nouveau workflow statuts livraison

**Migration**: étendre enum `sale_status`:
- existants gardés: `scheduled`, `en_cours`, `livre` (alias techniques conservés pour compat)
- nouveaux: `discussion_delivery`, `issue_reported`, `in_delivery`, `ready_for_pickup`, `picked_up`

**Stratégie compat**: 
- Mapping logique: `en_cours` (legacy livraison active) → reste accepté, mais nouvelles ventes livraison créées avec `discussion_delivery`
- `livre` reste statut final livraison; `picked_up` final retrait
- Cron existant `auto_progress_scheduled_sales` mis à jour: `scheduled` → `discussion_delivery` au jour J

**Colonnes ajoutées sur `sales`**:
- `issue_reason text` (enum check: client_not_responding, client_not_seen_message, client_will_reply, waiting_client_signal, price_disagreement)
- `issue_price_announced numeric`, `issue_price_client numeric`, `issue_price_final numeric`
- `issue_reported_at timestamptz`

**Server functions** (extension `sales.functions.ts`):
- `reportDeliveryIssue({id, reason, prices?})` — livreur seulement, statut → `issue_reported`
- `relaunchDelivery({id})` — assistant/admin, statut → `in_delivery`
- `confirmPickup({id})` — supplier, `ready_for_pickup` → `picked_up`
- `confirmDelivery` existant : accepte `discussion_delivery` et `in_delivery` → `livre`

## 3. Rôle fournisseur

**Migration**: ajouter valeur `supplier` à enum `app_role`.

**Backend**: 
- `getMe` retourne `isSupplier`
- Création vente "retrait boutique" (article a une dimension/type retrait, ou nouveau flag `is_pickup`) → statut `ready_for_pickup`
- RLS sales: supplier voit `ready_for_pickup` + ses `picked_up` historiques

**Frontend**:
- Sidebar: si supplier → seul onglet "Retraits" (`/pickups`)
- Nouvelle route `_authenticated/pickups.tsx` : liste `ready_for_pickup`, bouton "Confirmer retrait client"
- Page agents : permettre approbation avec rôle supplier

## 4. UI Livreur (`deliveries.tsx`)

Filtres onglets:
- "En cours" → `discussion_delivery` + `in_delivery` + `issue_reported`
- "Livrées" → `livre` (assignées à moi)

Sur carte vente (statut discussion_delivery ou in_delivery, assignée moi):
- Bouton existant "Confirmer" → `livre` ✓
- Nouveau bouton "Signaler un problème" → ouvre Dialog avec Select des 5 motifs
- Si `price_disagreement` : 3 inputs numériques obligatoires
- Submit → `reportDeliveryIssue`

Carte avec `issue_reported` : badge orange "Problème signalé · <motif>", pas de bouton livreur (en attente assistant).

## 5. UI Assistant / Admin

Dans `sales.tsx` (ou nouvelle carte): pour ventes `issue_reported`:
- Affiche motif + prix le cas échéant
- Bouton "Relancer la livraison" → `relaunchDelivery` → `in_delivery`
- Notif Web Push + in-app au livreur

## 6. Points & gains

`computeAndCreditGain` / dashboard : 
- "Vente comptée comme livrée" si `status IN ('livre', 'picked_up')`
- Mettre à jour `getDashboard`, `getAssistantWeeklyChart`, `getTeamStats`, exports

## 7. Notifications déclenchées (push + in-app)

| Évènement | Cible |
|---|---|
| Vente assignée / dispo | livreur(s) |
| Problème signalé | assistants + admin |
| Relance livraison | livreur assigné |
| Livraison validée | admin + assistant créateur |
| Retrait confirmé | admin + assistant créateur |

## Fichiers touchés

**Migrations**:
- `..._push_subscriptions.sql`
- `..._delivery_workflow.sql` (enums + colonnes + RLS supplier)

**Nouveaux**:
- `public/sw-push.js`
- `src/lib/push.server.ts`, `src/lib/push.functions.ts`, `src/lib/push-client.ts`
- `src/routes/_authenticated/pickups.tsx`
- `src/components/IssueReportDialog.tsx`

**Modifiés**:
- `package.json` (+ `web-push`)
- `src/lib/sales.functions.ts` (reportIssue, relaunch, confirmPickup, push triggers)
- `src/lib/auth.functions.ts` (isSupplier)
- `src/lib/dashboard.functions.ts`, `team.functions.ts`, `export.functions.ts` (compter picked_up)
- `src/routes/_authenticated/route.tsx` (enablePush au login, nav supplier)
- `src/routes/_authenticated/deliveries.tsx` (filtres + bouton signaler)
- `src/routes/_authenticated/sales.tsx` (relance issue_reported)
- `src/routes/_authenticated/agents.tsx` (option rôle supplier)
- `public/firebase-messaging-sw.js` → kill-switch (remplacé par sw-push.js)

## Ordre d'exécution

1. Génération VAPID + secrets
2. Migrations DB (push_subscriptions + workflow)
3. Install `web-push`
4. Backend push + server fns workflow
5. Frontend push client + SW
6. UI livreur + assistant/admin + fournisseur
7. Dashboard/exports/stats : intégrer `picked_up`

**Confirmation demandée** avant exécution car migrations DB + ajout secrets + ~12 fichiers touchés.