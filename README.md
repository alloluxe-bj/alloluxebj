# AllôLuxe

Create a complete, production-ready web application for managing a furniture sales, delivery, and financial tracking business.

The application name is: **AllôLuxe**

The app must be mobile-first, secure, modern, and designed for real daily business usage.

---

# 🧩 CORE SYSTEM (ALL-IN-ONE)

The application is a **unified business system** that combines:

* Sales management
* Delivery management
* Financial tracking (profit, expenses, savings)

All features MUST work together in a single application.

---

# 🏢 👑 ADMIN ROLE

There is ONLY ONE admin.

Email: **[alloluxebj@gmail.com](mailto:alloluxebj@gmail.com)**

The admin has full control over:

* Sales
* Deliveries
* Delivery agents
* Expenses
* Financial dashboard

---

# 📦 1. SALES MANAGEMENT (ADMIN ONLY)

The admin can create a sale with:

* Article (dropdown)
* Dimension (dynamic based on article)
* Color (dropdown)
* Amount
* Client phone number (Numéro du client)
* Scheduled delivery date (optional)
* Status (auto)
* Week number (auto)

---

## 🧠 DYNAMIC FORM LOGIC

1. Admin selects an **Article**
2. The **Dimension dropdown updates automatically** based on the selected article

---

## 📋 CONFIGURATION DATA

### Articles / Dimensions / Supplier Prices

* Pose TV

  * 1m20 → 15000
  * 1m60 → 20000

* Guéridon

  * 70/55 → 15000
  * 90/60 → 20000
  * Rond → 6000

* Porte verre

  * 1m20 → 20000
  * 1m60 → 25000

---

## 🎨 COLORS

* Noir
* Blanc
* Marron
* Beige
* Gris

---

# 🔁 STATUS SYSTEM

* 📅 Programmée
* 🚚 En cours de livraison
* ✅ Livré
* ❌ Annulé

---

## LOGIC

* If scheduled_delivery_date > today → 📅 Programmée
* Else → 🚚 En cours de livraison

---

# 🚀 SCHEDULED SALES

* Hidden from delivery agents before activation

## AUTO ACTIVATION

When date == today:

* Status → 🚚 En cours de livraison
* Visible to delivery agents
* Notification sent
* History log added

---

# 📄 SALES TAB

* Show all sales
* Button: ❌ Annuler

## CANCELLATION

* Status → ❌ Annulé
* Profit = 0
* Log history

---

# 🚚 DELIVERY TAB

Visible to:

* Admin
* Delivery agents

---

## CONTENT

* 🚚 En cours de livraison
* ✅ Livré

---

## ACTION

Button: ✅ "Confirmer la livraison"

* Status → ✅ Livré
* Save timestamp
* Instant update

---

## DELIVERY RULES

Delivery agents see ONLY:

* Article
* Dimension
* Color
* Numéro client
* Amount

---

## RESTRICTIONS

They MUST NOT see:

* Supplier price
* Profit
* Expenses
* Dashboard
* History

---

# 👷 DELIVERY AGENTS

## SIGNUP

* Allowed
* Default: pending

---

## APPROVAL TAB

* List pending users

Buttons:

* ✅ Approuver
* ❌ Rejeter

---

## LOGIC

Approved → access granted
Rejected → blocked

---

# 💰 FINANCIAL SYSTEM (FULLY INTEGRATED)

## IMPORTANT

This is NOT a separate system.

It is directly connected to sales.

---

## 🟢 PROFIT

* Based ONLY on sales with status = ✅ Livré
* Profit = Amount - Supplier Price

---

## 💸 EXPENSES TAB (ADMIN ONLY)

Admin can add expenses:

Fields:

* Title
* Amount
* Date (default today)
* Note (optional)

---

## 🔴 TOTAL EXPENSES

* Sum of expenses over selected period

---

## 💰 ÉCONOMIE (SAVINGS)

Auto-calculated:

Économie = Profit - Expenses

---

## RULES

* If no expenses → économie = profit
* If expenses > profit → negative value

---

# 📊 DASHBOARD (ADMIN ONLY)

Display:

* Total ventes
* Ventes livrées
* Ventes annulées
* 🟢 Bénéfice total
* 🔴 Total dépenses
* 💰 Économie restante

---

## 📅 FILTERS (GLOBAL)

* 7 jours
* 1 mois (default)
* 3 mois
* 6 mois
* 12 mois

All metrics MUST update dynamically.

---

# 🔎 GLOBAL FILTER SYSTEM

## Sales:

* Article
* Color
* Status

## Deliveries:

* Status

---

# 📜 HISTORY SYSTEM

Track:

* Status changes
* Delivery
* Cancellation
* Scheduled activation
* Expense creation

---

# 🔔 NOTIFICATIONS

Admin:

* Delivery confirmed
* Scheduled sale activated

Delivery:

* New delivery available

---

# 🔐 SECURITY

## ADMIN

* Only ONE admin
* Bootstrap required

---

## ADMIN BOOTSTRAP

If no admin exists:

* Allow creation ONLY for:
  [alloluxebj@gmail.com](mailto:alloluxebj@gmail.com)

After:

* Disable forever

---

## LOGIN

* Admin → Dashboard
* Delivery → Deliveries

---

# 🎨 UI / UX

Modern, clean, mobile-first

## COLORS

* Primary: #5A67D8
* Accent: #E53E3E
* Background: #F7FAFC
* Text: #1A202C

---

## STATUS COLORS

* Programmée → Violet
* En cours → Jaune
* Livré → Vert
* Annulé → Rouge

---

# 🎯 FINAL GOAL

Build a unified, intelligent business system that:

* Tracks sales
* Manages deliveries
* Controls agents
* Handles expenses
* Calculates real profit
* Shows real savings

The app must be complete, automated, and ready for real-world use.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://alloluxebj.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/bc0ee95d-9061-4187-8a32-3b221f10745d).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
