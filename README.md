<div align="center">

# 🚗 Carnet Km

**Suivi kilométrique mobile — PWA installable, connectée à votre compte Google.**

Photographiez votre compteur au départ et à l'arrivée : les kilomètres sont lus sur la photo, la distance est calculée, et tout est sauvegardé dans **votre** Google Drive (photos) et **votre** Google Sheet (trajets & missions).

</div>

## ✨ Fonctionnalités

- 📷 **Lecture photo du compteur** — Gemini (Flash Lite) lit les kilomètres sur votre photo (départ / arrivée), directement depuis le navigateur
- 🗺️ **Google Maps + autocomplétion** — adresses des missions avec carte intégrée
- 📁 **Google Drive** — un dossier « Suivi Kilométrage » est créé automatiquement, les photos du compteur y sont rangées
- 📊 **Google Sheets** — un classeur avec 2 onglets : **Trajets** (date, mission, km départ/arrivée, distance, liens photos) et **Missions** (nom, client, adresse)
- 🔁 **Aller-retour** — distance doublée en un clic
- 📈 **Statistiques** — km par mission, dernier kilométrage connu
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

### 2. Configurer les clés API

Créez les secrets (Settings → Secrets and variables → Actions, ou en CLI) :

```bash
# Google Maps : carte + autocomplétion des adresses
gh secret set VITE_GOOGLE_MAPS_API_KEY --body "VOTRE_CLE_MAPS"

# Gemini : lecture IA du compteur (photo → kilomètres)
gh secret set VITE_GEMINI_API_KEY --body "VOTRE_CLE_GEMINI"
```

> La clé Gemini est embarquée dans le bundle client (appel navigateur → Gemini en direct, sans serveur). Restreignez-la dans Google Cloud / AI Studio au domaine `https://visitune.github.io/*` et à l'API « Generative Language ».
>
> La clé Maps est utilisée pour l'API Maps JavaScript + Places. Restreignez-la dans [Google Cloud Console](https://console.cloud.google.com/) aux domaines `https://votre-user.github.io/*`.

### 3. Activer GitHub Pages

Settings → Pages → **Source : GitHub Actions**.

Le site est publié sur `https://votre-user.github.io/carnet-km/`.

### 4. Autoriser le domaine dans Firebase (obligatoire)

Firebase Auth n'accepte que les domaines listés :

1. [Console Firebase](https://console.firebase.google.com/) → votre projet → **Authentication** → **Settings** → **Authorized domains**
2. Ajoutez `votre-user.github.io`

Sans cette étape, la connexion Google échoue sur le site déployé (elle reste fonctionnelle en local).

## 💻 Développement local

```bash
npm install
npm run dev
```

Créez un fichier `.env.local` :

```
VITE_GOOGLE_MAPS_API_KEY="votre clé"
```

## 📲 Installer l'app

- **Android (Chrome)** : bannière « Ajouter à l'écran d'accueil » ou menu ⋮ → Installer l'application
- **iPhone/iPad (Safari)** : Partager → « Sur l'écran d'accueil »
- L'app s'ouvre alors en plein écran, sans barre de navigateur, comme une app native.

## 🛠️ Stack

React 19 · Vite · Tailwind CSS 4 · Firebase Auth · Google Sheets & Drive API (REST) · Google Maps Platform · PWA (manifest + service worker maison)
