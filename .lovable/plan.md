AllôLuxe — Final Adjustments V2 (PRODUCTION READY)

Plan d'implémentation strict, sans casser l'existant. Toutes les extensions sont additives.

---

## 1. Export PDF direct (Point 6 derniers jours)

- Remplacer window.print() par génération PDF côté client via jsPDF + autoTable
- Téléchargement automatique (aucune preview)

Nom du fichier :  
AlloLuxe_Point_.pdf

---

## 2. Sales tab — Ordre des articles

Dans src/lib/config.ts :

pose_tv, armoire, gueridon, television, porte_verre, complet, pose_tv_luxueux, gueridon_luxueux, autre

---

## 3. Article Télévision (nouveau)

### Configuration

Dimensions :

- 32"
- 45"
- 50"

### Formulaire (sales.tsx)

- Masquer champ Couleur
- Afficher champ Modèle dynamique
- Montant manuel

### Logique

- 32"/45" → LED ou SMART
- 50" → SMART uniquement

### Base de données

Colonne :  
tv_model TEXT NULL

### 🔒 CONTRAINTE (FIX CRITIQUE)

```sql
ALTER TABLE sales
ADD CONSTRAINT tv_model_check
CHECK (
  tv_model IS NULL OR
  tv_model IN ('LED', 'SMART')
);

```

---

## 4. Prix fournisseur TV (admin only)

Helper serveur :

- 32" → LED 50000 / SMART 55000
- 45" → LED 75000 / SMART 80000
- 50" → SMART 90000

Invisible côté assistant/livreur.

---

## 5. Article Autre — Catalogue intelligent

### Migration

Ajouter :

- category TEXT (moquette|rideaux|woofer|ventilo|autre)

Index unique conservé :  
(name, dimension)

---

### Formulaire

Champs :

- Nom
- Catégorie
- Quantité (obligatoire)

---

### Cas dynamiques

Moquette / Rideaux :

- Dimension
- Quantité
- Montant

Woofer / Ventilo / Autres :

- Quantité
- Montant

---

### Anti-doublon

Si (nom + dimension) existe :

Erreur :  
"Cet article existe déjà…"

---

### Auto-enregistrement

- Sauvegarde automatique
- Réutilisable dans dropdown

---

## 6. Multi-article — 3e article

### Migration

sales.third_item JSONB NULL

---

### UI

Bouton :  
"+ Ajouter un 3e article"

---

### 🔒 VALIDATION (FIX CRITIQUE)

Validation serveur obligatoire :

```ts
function validateItem(item) {
  return (
    item &&
    typeof item.article === 'string' &&
    typeof item.quantity === 'number' &&
    typeof item.amount === 'number'
  )
}

```

Rejeter si invalide.

---

### Sécurité

sanitizeSaleForRole :

- Supprimer supplier_price
- Supprimer assistant_gain

---

### Calculs

Somme des 3 articles côté serveur.

---

## 7. Status auto à minuit

### Cron

pg_cron :  
0 0 * * *

---

### Fonction

programmee → en_cours  
si scheduled_delivery_date <= CURRENT_DATE

---

### 🌍 TIMEZONE (FIX CRITIQUE)

Configurer :

```sql
SET TIME ZONE 'Africa/Porto-Novo';

```

OU gérer dans la fonction.

---

### Lazy check

Conservé dans listSales.

---

## 8. Prévisions (forecasts)

### Table

forecasts :

- id
- type (expense|income)
- label
- amount
- date
- status (pending|confirmed|rejected)
- created_by
- confirmed_at
- created_at
- deleted_at

---

### Sécurité

- RLS admin only
- GRANT authenticated + service_role

---

### UI

- Route /forecasts OU onglets
- Expenses / Other-income

---

### Workflow

- Créer prévision
- Confirmer → devient réelle entrée/sortie
- Mise à jour dashboard

---

### Édition

Admin peut modifier :

- date
- montant

---

## 9. Notifications externes (PWA-ready)

- manifest.webmanifest
- Service Worker minimal

---

### Règles

- Désactivé en preview
- Activé en production

---

### Activation

requestNotificationPermission()

---

### Triggers

Livreur :

- nouvelle livraison
- assignation

Admin :

- livraison terminée
- rappel prévision

---

## 10. Fix delete user

### Problème

FK bloquent suppression auth.users

---

### Solution

Configurer :

- [profiles.id](http://profiles.id) → CASCADE
- user_roles.user_id → CASCADE
- sales.* → SET NULL
- expenses.created_by → SET NULL
- other_income.created_by → SET NULL
- custom_articles.created_by → SET NULL
- history.user_id → SET NULL
- forecasts.created_by → SET NULL

---

## 11. Facture professionnelle

### Génération PDF

generateReceiptPdf(sale)

---

### Contenu

Header :  
AllôLuxe  
+229 59 49 64 76

Abomey-Calavi Carrefour Gbègnigan

---

N° reçu :  
ID court (8 chars) + date/heure

---

Client :  
Téléphone

---

Table :

Article | Dimension/Modèle | Qté | Montant

---

Total

---

Footer :  
Merci pour votre confiance — AllôLuxe

---

### WhatsApp

Ouverture :

wa.me/?text=...

---

### 📱 NORMALISATION NUMÉRO (FIX CRITIQUE)

```ts
function formatPhone(phone) {
  return phone.replace(/\D/g, '').replace(/^0/, '229');
}

```

Utiliser toujours :

wa.me/229XXXXXXXX

---

### Fallback

Bouton :  
Télécharger facture

---

## 12. Validation finale

✔ No supplier_price leak  
✔ TV sans couleur  
✔ Catalogue sans doublon  
✔ Validation JSON stricte  
✔ Cron minuit exact (timezone OK)  
✔ WhatsApp toujours fonctionnel  
✔ Aucune régression

---

## Fichiers touchés

### Migrations

- [sales.tv](http://sales.tv)_model
- sales.third_item
- custom_articles.category
- forecasts (nouvelle table)
- FK cascade/set null
- contrainte tv_model
- timezone cron

---

### Code

- config.ts
- config.server.ts
- sales.functions.ts
- custom_articles.functions.ts
- forecasts.functions.ts (NEW)
- auth.functions.ts
- receipt.ts (NEW)
- export.functions.ts

---

### Routes

- sales.tsx
- expenses.tsx
- other-income.tsx
- dashboard.tsx
- route.tsx
- __root.tsx

---

### Public

- manifest.webmanifest
- sw.js

---

### Package

- jspdf
- jspdf-autotable

---

## Risques connus (acceptés)

- WhatsApp ne peut pas attacher automatiquement le PDF
- FCM non encore implémenté (structure prête)
- Service Worker désactivé en preview

---

## RESULTAT FINAL

- Système stable
- Données sécurisées
- UX propre
- Logique métier verrouillée
- Produit prêt à être exploité commercialement