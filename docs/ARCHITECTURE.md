# Architecture — Future-Proofing for E2EE, Cloud Backup, SFU & APK

> Statut : **points d'intégration préparés**, code non implémenté. Cette doc
> garantit qu'aucune refonte ne sera nécessaire le jour où on active une de
> ces fonctionnalités.

---

## 1. End-to-End Encryption (E2EE)

### Choix technique
- **Algorithme** : Signal Protocol (X3DH + Double Ratchet) via la lib
  `@privacyresearch/libsignal-protocol-typescript` (pur JS, fonctionne en
  Worker Cloudflare et navigateur).
- **Stockage clés** : `IndexedDB` côté client (jamais transmis au serveur).
- **Identifiants** : chaque appareil génère une identité (`IdentityKey` +
  `SignedPreKey` + lot de `OneTimePreKey`).

### Schéma DB préparé
Quand on active E2EE, ajouter ces tables (rien à changer dans `messages`) :

```sql
-- Trousseau public publié par chaque appareil
create table public.e2ee_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  device_id text not null,                -- généré côté client
  identity_pub bytea not null,
  signed_prekey_pub bytea not null,
  signed_prekey_sig bytea not null,
  registration_id int not null,
  created_at timestamptz default now(),
  unique(user_id, device_id)
);
create table public.e2ee_prekeys (
  id uuid primary key default gen_random_uuid(),
  device_id uuid references public.e2ee_devices(id) on delete cascade,
  key_id int not null,
  public_key bytea not null,
  consumed_at timestamptz
);
```

Et **deux colonnes additives** sur `messages` :
```sql
alter table public.messages
  add column ciphertext bytea,            -- payload chiffré
  add column cipher_meta jsonb;           -- { recipient_device_id, type, ... }
```

→ Les messages chiffrés mettent `content = null, ciphertext = <bytes>`.
Aucune migration destructive nécessaire.

### Point d'intégration code
Tout passe par **un seul wrapper** à créer plus tard :

```ts
// src/lib/crypto/e2ee.ts (à créer)
export async function encryptForConversation(convId: string, plaintext: string): Promise<Uint8Array>;
export async function decryptForConversation(convId: string, ciphertext: Uint8Array): Promise<string>;
```

Le seul endroit à modifier dans le code actuel sera **`sendMessage()`** et
**`listMessages()`** dans `src/lib/messaging.functions.ts` (un seul try/catch
qui chiffre/déchiffre si `cipher_meta != null`).

### Limites assumées
- Pas de recherche serveur sur le contenu (forçat de E2EE).
- Pas de notifications push avec le texte → titre générique « Nouveau message ».
- Backup cloud doit être **client-encrypted** (voir §2).

---

## 2. Cloud Backup (chiffré)

### Choix technique
- Stocker dans **Supabase Storage**, bucket privé `chat-backups`.
- Format : un seul fichier `.jsonl.enc` par utilisateur, chiffré côté client
  avec une clé dérivée du mot de passe (`PBKDF2-SHA256`, 100k iter) +
  AES-GCM 256.
- Restauration : l'utilisateur entre son mot de passe de backup, le client
  télécharge le blob, déchiffre, ré-insère dans IndexedDB local (cache) ET
  en base via les server fns existantes.

### Schéma DB préparé
```sql
create table public.chat_backups (
  user_id uuid primary key references auth.users,
  storage_path text not null,             -- chat-backups/<user_id>/latest.enc
  size_bytes bigint not null,
  message_count int not null,
  encrypted_with text not null default 'aes-gcm-256/pbkdf2-100k',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
```

Bucket `chat-backups` à créer (privé), policies :
- `INSERT/SELECT` : owner uniquement (`(storage.foldername(name))[1] = auth.uid()::text`).

### Point d'intégration code
- Nouveau bouton dans `src/routes/_authenticated/settings.tsx` (à créer) :
  « Sauvegarder mes conversations ».
- Server fn `src/lib/backup.functions.ts` qui retourne URL signée upload/download.
- Logique chiffrement dans `src/lib/crypto/backup.ts` (réutilise `crypto.subtle`).

---

## 3. Appels de groupe → SFU-ready

### État actuel
Mesh full-mesh — chaque participant ouvre N-1 PeerConnections. Acceptable
jusqu'à ~4 personnes ; au-delà l'upload du téléphone sature.

### Migration prévue
Lib serveur compatible Worker : **mediasoup-client** côté navigateur
(le serveur SFU reste séparé — mediasoup ou LiveKit OSS auto-hébergé).

### Couche d'abstraction déjà en place
Le code des appels passe **exclusivement** par `MeshHandle` défini dans
`src/lib/webrtc-client.ts` :

```ts
export interface MeshHandle {
  localStream, addPeer, removePeer, getRemoteStream,
  handleSignal, setMuted, setVideoOff, getNetworkQuality, close, ...
}
```

→ Le jour où on bascule en SFU, on crée `src/lib/sfu-client.ts` qui exporte
**la même interface** `MeshHandle`. Aucune modification de `CallOverlay.tsx`.

Côté DB, `calls` / `call_participants` / `call_signals` sont déjà
SFU-compatibles : il suffira d'ajouter une colonne `sfu_room_id text` sur
`calls` (additive, non-destructive).

### Trigger de bascule
Logique recommandée dans `createMesh()` : si `participants > 4`, retourner
une instance SFU au lieu du mesh. Logique encapsulée — pas d'impact UI.

---

## 4. APK Android (Capacitor)

### Choix technique
- **Capacitor 6** (pas React Native — on garde le code web).
- Build : `npx cap add android`, génère un wrapper natif WebView.
- Plugins natifs nécessaires :
  - `@capacitor/push-notifications` (FCM)
  - `@capacitor/local-notifications` (rings call en background)
  - `@capacitor-community/background-mode` (maintien connexion WebSocket)
  - `@capacitor/camera`, `@capacitor/microphone` (déjà fournis par WebView mais
    plugin natif = meilleure perf + permissions Android propres).

### Préparations déjà faites
- **Service Worker** déjà en place (`public/sw-push.js`) → fonctionne en APK
  via `WebView.setServiceWorkerClient`.
- **VAPID keys** déjà générées (`src/lib/vapid.*.ts`) → réutilisables avec
  bridge FCM (Capacitor convertit VAPID ↔ FCM token automatiquement).
- **WebRTC** : `RTCPeerConnection` natif Android est exposé via WebView
  Chromium — pas de code spécifique nécessaire.
- **Manifest PWA** (`public/manifest.webmanifest`) déjà valide → Capacitor le
  consomme pour l'icône/splash.

### Points d'intégration à ajouter le jour J
1. `npm i @capacitor/core @capacitor/android @capacitor/push-notifications`
2. `capacitor.config.ts` à la racine
3. Wrapper `src/platform/native.ts` qui détecte `Capacitor.isNativePlatform()`
   et substitue les API web par les API natives quand on est en APK.
4. **Aucun changement** dans les composants React.

### Permissions Android requises
```xml
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.WAKE_LOCK" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
```

---

## 5. Convention de code à respecter dès maintenant

Pour que les 4 chantiers ci-dessus restent triviaux à brancher :

| Règle | Pourquoi |
|---|---|
| Tout I/O messagerie passe par `src/lib/messaging.functions.ts` | Un seul endroit pour brancher E2EE |
| Tout I/O appels passe par `MeshHandle` | Un seul endroit pour brancher le SFU |
| Push : passer par `notify()` (`src/lib/notify.ts`) | Sera substitué par Capacitor en APK |
| Pas d'appel direct à `supabase.from("messages")` depuis les composants | Backup et E2EE doivent intercepter |
| Stocker config sensible côté serveur (`*.server.ts`) uniquement | Évite de leaker en bundle APK |

---

## 6. Roadmap recommandée

1. ✅ **Maintenant** : fixes audio, qualité réseau, indicateurs UI.
2. **Prochain sprint** : message status (✓/✓✓), typing indicator, voice played.
3. **Sprint +2** : Capacitor APK (le moins coûteux, 1-2 jours).
4. **Sprint +3** : Backup cloud chiffré (préalable à E2EE).
5. **Sprint +4-6** : E2EE complet (Signal Protocol). 3-4 semaines, **casse
   le push notification rich + la recherche serveur**.
6. **Sprint +7** : SFU si nombre de participants > 4 par appel justifie l'infra.
