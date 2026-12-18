<div align="center">

# 🚗 Carnet Km

**PWA de suivi des trajets : photo d'abord, affectation du site ensuite, tout retrouvable dans un tableau.**

L'application photographie le compteur au départ et à l'arrivée, lit les kilomètres avec OCR, capture éventuellement la position GPS, puis sauvegarde les données dans le Google Drive et le Google Sheet de l'utilisateur.

</div>

## Fonctionnement métier

Le trajet est l'objet principal.

- **Un trajet** contient les photos, les heures, les kilométrages, les lieux de départ et d'arrivée, une note et éventuellement un site.
- **Un site** est une étiquette réutilisable : usine, client ou adresse habituelle.
- L'affectation d'un site est facultative au moment du départ. Un trajet peut rester **À affecter** et être complété plus tard depuis le tableau.
- Le GPS est demandé uniquement au moment des photos. Il n'y a pas de suivi continu du téléphone.

## Parcours utilisateur

### 1. Démarrer

Depuis l'onglet **Démarrer** :

1. Photographiez le compteur de départ.
2. L'OCR propose le kilométrage ; corrigez-le si nécessaire.
3. Le navigateur propose la position GPS. Si l'autorisation est refusée, le trajet continue sans localisation.
4. Le site peut être choisi avant la photo, mais ce n'est jamais bloquant.
5. À l'arrivée, photographiez le compteur une seconde fois.
6. Le trajet est enregistré avec la distance calculée, les lieux et le site éventuel.

Le brouillon du trajet en cours est conservé dans le stockage local du téléphone afin de survivre à la fermeture ou au rechargement de la PWA.

### 2. Sites

L'onglet **Sites** sert à gérer les lieux réutilisables :

- recherche par nom, client ou adresse ;
- statistiques du mois et total historique ;
- modification et suppression ;
- accès direct aux trajets du site ;
- ouverture de l'adresse dans Google Maps.

Le mot « mission » reste utilisé uniquement dans le code historique et dans l'onglet technique `Missions` du Google Sheet. L'interface parle de **sites**.

### 3. Trajets

L'onglet **Trajets** affiche un tableau dense, avec une vue mobile compacte :

- date et heure ;
- lieu de départ et lieu d'arrivée ;
- kilométrage départ → arrivée ;
- distance ;
- site/client ou statut **À affecter** ;
- photos, modification, nouvelle affectation et suppression dans le menu d'actions.

Les filtres disponibles sont :

- période mensuelle avec navigation mois précédent/suivant ;
- recherche par site, client, lieu, date ou commentaire ;
- filtre **À affecter** ;
- bascule **Par date** / **Par site**.

Le filtre **À affecter** ouvre une boîte de traitement rapide : chaque trajet est présenté avec ses lieux, puis jusqu'à trois suggestions de site (proximité GPS lorsque les coordonnées du site sont disponibles, dernier site du jour et sites fréquents). Une affectation demande une confirmation avant l'écriture dans Sheets ; le bouton Modifier reste disponible si aucune suggestion ne convient.

Les totaux de la sélection restent visibles et l'export CSV reprend les lieux et les coordonnées GPS lorsqu'ils existent.

## Données Google Sheets

L'application crée ou réutilise un classeur nommé `Suivi Kilométrage - Carnet`, avec deux onglets techniques :

### `Trajets`

Les colonnes principales sont :

`ID`, `Date`, `Mission`, `Client`, `Adresse`, `Km Départ`, `Km Arrivée`, `Distance (km)`, `Photo Départ`, `Photo Arrivée`, `Notes`, `Départ Latitude`, `Départ Longitude`, `Arrivée Latitude`, `Arrivée Longitude`, `Lieu Départ`, `Lieu Arrivée`, `ID Site`.

Les anciennes lignes contenant uniquement les premières colonnes restent lisibles. Lors de l'initialisation, les nouvelles colonnes de localisation sont ajoutées à droite des colonnes existantes.

### `Missions`

Cet onglet conserve les sites réutilisables sous leur ancien nom technique :

`ID`, `Nom Mission`, `Client`, `Adresse`, `Place ID`, `Date Création`.

La lecture des anciens trajets reste rétrocompatible : un trajet sans site, GPS ou lieu lisible est tout de même affiché.

## Position GPS et géocodage

- La position est demandée avec `navigator.geolocation` uniquement à la capture d'une photo.
- L'application nécessite HTTPS pour que le navigateur autorise la géolocalisation, sauf contexte local de développement.
- Le géocodage inverse utilise la Base Adresse Nationale (`api-adresse.data.gouv.fr`) puis Photon en solution de repli.
- Si le GPS, le réseau ou le géocodage échoue, le trajet est conservé avec les photos et les kilomètres sans bloquer l'enregistrement.
- Le GPS ne suit pas le véhicule en continu et ne fonctionne pas en arrière-plan comme une application native.

## Photos et OCR

- La caméra directe, l'appareil photo et la galerie sont disponibles.
- Gemini lit le compteur et propose une valeur ; l'utilisateur garde toujours la possibilité de la corriger.
- Les photos sont compressées puis envoyées dans le dossier Drive `Suivi Kilométrage`.
- Le trajet peut être enregistré sans photo de départ lorsqu'un dernier kilométrage connu est repris.

## Confidentialité et sécurité

- Il n'y a pas de serveur métier propre à l'application : l'interface fonctionne dans le navigateur.
- Les données métier sont stockées dans le Drive et le Sheet du compte Google connecté.
- L'authentification utilise Firebase Auth et OAuth Google.
- L'accès Google utilise notamment `drive.file` et `spreadsheets`.
- Les appels de géocodage et d'OCR utilisent les services externes nécessaires à ces fonctions ; les permissions Drive/Sheets restent liées au compte de l'utilisateur.
- Le code d'accès côté client filtre l'accès courant mais ne constitue pas un secret impossible à contourner. La protection réelle des données vient de Google Drive et Sheets.

## Déploiement GitHub Pages

Le déploiement est automatisé par `.github/workflows/deploy.yml` à chaque push sur `main`.

### 1. Activer GitHub Pages

Dans GitHub : `Settings` → `Pages` → **Source : GitHub Actions**.

L'URL sera de la forme :

`https://<utilisateur>.github.io/<depot>/`

### 2. Autoriser le domaine Firebase

Dans Firebase : `Authentication` → `Settings` → `Authorized domains`, ajouter le domaine GitHub Pages utilisé.

Sans cette autorisation, la connexion Google échoue sur le site publié alors qu'elle peut fonctionner en local.

### 3. Activer l'API Gemini

La lecture OCR utilise l'API Generative Language avec le jeton OAuth Google. Activez l'API Generative Language dans le projet Google Cloud associé à Firebase :

<https://console.cloud.google.com/flows/enableapi?apiid=generativelanguage.googleapis.com>

## Accès contrôlé

L'application peut demander un code d'accès avant la connexion Google et filtrer les comptes autorisés.

Le code n'est pas stocké en clair : son empreinte SHA-256 est définie dans `src/lib/accessConfig.ts`.

Pour calculer une nouvelle empreinte :

```bash
node -e "console.log(require('crypto').createHash('sha256').update('VOTRE_CODE').digest('hex'))"
```

Pour autoriser un compte Google précis, calculer l'empreinte de son adresse en minuscules et l'ajouter à `ALLOWED_EMAIL_SHA256`.

## Installation locale

Prérequis : Node.js récent et npm.

```bash
npm install
npm run dev
```

Aucun fichier `.env` n'est nécessaire pour le fonctionnement OAuth prévu par le projet.

## Tests et validation

```bash
npm run lint
npm test
npm run build
```

Les tests couvrent notamment :

- lecture et tri des dates françaises et Google Sheets ;
- recherche insensible aux accents ;
- regroupement de sites homonymes par client/adresse ;
- calcul des statistiques ;
- calcul de distance GPS.

Pour tester le parcours réel sur téléphone :

1. utiliser une URL HTTPS ;
2. autoriser puis refuser la géolocalisation pour vérifier les deux chemins ;
3. prendre un départ sans site ;
4. prendre une arrivée ;
5. affecter le trajet depuis le filtre **À affecter** ;
6. vérifier les lieux, les photos et les kilomètres dans le Sheet.

## Installation comme PWA

- **Android / Chrome** : menu `⋮` → Installer l'application ou Ajouter à l'écran d'accueil ;
- **iPhone / iPad / Safari** : Partager → Sur l'écran d'accueil.

La PWA met en cache l'interface pour permettre le rechargement de base, mais la synchronisation Google, l'envoi des photos, l'OCR et le géocodage nécessitent une connexion réseau. Le GPS nécessite également l'autorisation du navigateur.

## Architecture

- `src/App.tsx` : session, synchronisation, mutations Google et état du trajet en cours ;
- `src/components/TripFlowView.tsx` : capture départ/arrivée et affectation facultative du site ;
- `src/components/OdometerCaptureStep.tsx` : caméra, galerie, OCR et capture GPS ;
- `src/components/HistoryView.tsx` : filtres, totaux, export et bascule des vues ;
- `src/components/TripTable.tsx` : tableau desktop et lignes mobiles ;
- `src/components/UnassignedTripInbox.tsx` : traitement guidé des trajets sans site ;
- `src/components/MissionsView.tsx` : gestion des sites ;
- `src/lib/googleWorkspace.ts` : Drive, Sheets, migration des colonnes et compatibilité des anciennes lignes ;
- `src/lib/geo.ts` : position du navigateur, géocodage inverse et distance GPS ;
- `src/lib/tripStats.ts` : dates, regroupements, recherche et statistiques ;
- `public/sw.js` : service worker PWA.

## Stack

React 19 · Vite · Tailwind CSS 4 · Firebase Auth · Google Drive API · Google Sheets API · Gemini OCR · Leaflet · OpenStreetMap · Base Adresse Nationale · Photon · PWA.
