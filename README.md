<div align="center">

# 🚗 Carnet Km

**Suivi kilométrique mobile — PWA installable, connectée à votre compte Google.**

Photographiez votre compteur au départ et à l'arrivée : les kilomètres sont lus sur la photo, la distance est calculée, et tout est sauvegardé dans **votre** Google Drive (photos) et **votre** Google Sheet (trajets & missions).

</div>

## ✨ Fonctionnalités

- 📷 **Lecture photo du compteur** — Gemini (Flash Lite) lit les kilomètres sur votre photo (départ / arrivée), via votre connexion Google (aucune clé API)
- 🗺️ **Carte + autocomplétion d'adresses** — OpenStreetMap / Leaflet, gratuit et sans clé API
- 📁 **Google Drive** — un dossier « Suivi Kilométrage » est créé automatiquement, les photos du compteur y sont rangées
- 📊 **Google Sheets** — un classeur avec 2 onglets : **Trajets** (date, mission, km départ/arrivée, distance, liens photos) et **Missions** (nom, client, adresse)
- ✅ **Zéro clé API, zéro secret** — la connexion Google fournit tous les jetons (Drive + Sheets + Gemini)
- 🔁 **Aller-retour** — distance doublée en un clic
- 📈 **Statistiques** — km par mission, dernier kilométrage connu
- ✏️ **Historique pratique** — recherche par mission, client, date ou commentaire
- 🛠️ **Modification et suppression** — corrigez un trajet existant ou supprimez-le depuis le téléphone, avec confirmation
- 💬 **Commentaires** — ajoutez ou modifiez une note pour chaque trajet
- 📲 **PWA installable** — s'ajoute à l'écran d'accueil Android/iOS, fonctionne comme une vraie app, mode hors-ligne de base (l'app se recharge même sans réseau)

## 🔐 Confidentialité

Vos données ne transitent **jamais** par un serveur tiers :

- l'app tourne **entièrement dans votre navigateur** (site statique, pas de backend)
- la connexion se fait via **votre compte Google** (Firebase Auth) avec les permissions `drive.file` (uniquement les fichiers créés par l'app) et `spreadsheets`
- vos trajets et photos sont stockés dans **votre** Drive et **votre** Sheet

## 🚀 Déploiement sur GitHub Pages

Le déploiement est **automatique** via GitHub Actions (`.github/workflows/deploy.yml`) à chaque push sur `main`.

### 1. Créer le dépôt et pousser

```bash
git init
git add .
git commit -m "Carnet Km — PWA prête pour GitHub Pages"
gh repo create carnet-km --public --source=. --push
```

### 2. Activer GitHub Pages

Settings → Pages → **Source : GitHub Actions**.

Le site est publié sur `https://votre-user.github.io/carnet-km/`.

### 3. Autoriser le domaine dans Firebase (obligatoire)

Firebase Auth n'accepte que les domaines listés :

1. [Console Firebase](https://console.firebase.google.com/) → votre projet → **Authentication** → **Settings** → **Authorized domains**
2. Ajoutez `votre-user.github.io`

Sans cette étape, la connexion Google échoue sur le site déployé (elle reste fonctionnelle en local).

### 4. Activer l'API Gemini (obligatoire, une seule fois)

La lecture du compteur utilise l'API Gemini **avec votre jeton OAuth** — aucune clé API à créer ni secret à gérer :

👉 [Activer l'API Generative Language](https://console.cloud.google.com/flows/enableapi?apiid=generativelanguage.googleapis.com&project=gen-lang-client-0533425409)

Un clic sur **Enable** et c'est fini. (Si vous déployez sous un autre projet Firebase, adaptez `project=` dans l'URL.)

## 🔒 Sécurité & accès

L'app est **privée** : un **code d'accès** est demandé avant toute utilisation, et une **liste blanche d'e-mails** peut restreindre les comptes Google autorisés.

### Changer le code d'accès

Le code n'est jamais stocké en clair (empreinte SHA-256 dans `src/lib/accessConfig.ts`) :

```bash
# 1. Calcule l'empreinte du nouveau code
node -e "console.log(require('crypto').createHash('sha256').update('TON_NOUVEAU_CODE').digest('hex'))"

# 2. Remplace ACCESS_CODE_SHA256 dans src/lib/accessConfig.ts, commit & push
```

### Restreindre les comptes Google autorisés

Par défaut, tout compte Google avec le bon code peut se connecter (données isolées : chacun son Drive/Sheet). Pour autoriser uniquement certains comptes :

```bash
# Empreinte de chaque e-mail autorisé (minuscules)
node -e "console.log(require('crypto').createHash('sha256').update('prenom.nom@gmail.com').digest('hex'))"
```

Ajoute les empreintes dans `ALLOWED_EMAIL_SHA256` (`src/lib/accessConfig.ts`), commit & push.

### Ce que protège (ou non) ce verrou

- ✅ Filtre les visiteurs occasionnels et les robots qui tomberaient sur l'URL
- ✅ Protège ton **quota Gemini** d'un usage de masse
- ⚠️ Le code tourne côté client : un expert pourrait le contourner. La protection réelle des **données** de chacun reste son compte Google — personne ne peut lire le Drive/Sheet d'un autre
- ℹ️ Le mode « test » OAuth (max 100 comptes) limite aussi qui peut se connecter

## 💻 Développement local

```bash
npm install
npm run dev
```

Aucun fichier `.env` n'est nécessaire : la connexion Google fournit tous les jetons.

## 📲 Installer l'app

- **Android (Chrome)** : bannière « Ajouter à l'écran d'accueil » ou menu ⋮ → Installer l'application
- **iPhone/iPad (Safari)** : Partager → « Sur l'écran d'accueil »
- L'app s'ouvre alors en plein écran, sans barre de navigateur, comme une app native.

## 🛠️ Stack

React 19 · Vite · Tailwind CSS 4 · Firebase Auth (OAuth Google : Drive + Sheets + Gemini) · Google Sheets & Drive API (REST) · Leaflet + OpenStreetMap + Photon · PWA (manifest + service worker maison)
