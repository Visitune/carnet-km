# Carnet Km — Suivi Kilométrique Mobile

Une application web mobile-first simple et rapide pour gérer vos missions clients avec localisation Google Maps, photographier votre compteur au départ et à l'arrivée, extraire automatiquement le kilométrage, archiver les photos dans Google Drive et enregistrer chaque trajet dans Google Sheets.

## Décisions confirmées et points d'attention

> [!IMPORTANT]
> Les choix suivants ont été confirmés lors de nos échanges et orientent toute la conception :

- **Configuration automatique Drive & Sheets** : À la première connexion Google, l'application recherche ou crée automatiquement un dossier dédié dans Google Drive (`Suivi Kilométrage`) ainsi qu'une feuille Google Sheets structurée avec deux onglets (`Trajets` et `Missions`).
- **Missions partagées dans Google Sheets** : Vos missions récurrentes (nom de la mission, client, adresse validée sur Google Maps, coordonnées) sont stockées dans l'onglet `Missions` pour être réutilisées d'un appareil à l'autre.
- **Lecture photo avec validation rapide** : Chaque photo de compteur (départ ou arrivée) est analysée automatiquement pour lire le chiffre des kilomètres, puis affichée dans un écran de vérification rapide permettant de confirmer ou corriger d'un geste avant sauvegarde.
- **Colonnes enregistrées par trajet** : Chaque ligne ajoutée dans l'onglet `Trajets` contient la date/heure, la mission, le client, l'adresse, le kilométrage départ, le kilométrage arrivée, la distance parcourue (km) et les liens directs vers les deux photos dans Google Drive.

> [!NOTE]
> Lors de la phase de construction, vous serez invité à autoriser l'accès à Google Drive / Google Sheets ainsi qu'à activer la clé Google Maps Platform pour l'autocomplétion d'adresses et la carte. Toutes les modifications destructives ou écritures sensibles dans vos fichiers Workspace demanderont une confirmation explicite.

---

## 1. Vue d'ensemble et concept

- **Ce que fait l'application** : Remplace les carnets papier et tableurs manuels par un parcours mobile en trois gestes : choisir (ou créer) une mission géolocalisée, photographier le compteur au départ, puis photographier le compteur à l'arrivée.
- **Public cible et contexte d'usage** : Conducteurs, consultants, artisans ou livreurs en déplacement, utilisant leur smartphone à une main depuis l'habitacle avant de démarrer et juste après s'être garés.
- **Valeur clé** : Zéro ressaisie manuelle des adresses ou des kilomètres, preuve photographique horodatée automatiquement rangée dans Google Drive, et calcul instantané des distances dans Google Sheets.

---

## 2. Expérience utilisateur et design visuel

### Parcours utilisateur principal

1. **Connexion Google** : Écran d'accueil épuré expliquant l'accès à Google Drive et Google Sheets avec le bouton officiel « Sign in with Google ». Une fois connecté, l'application prépare automatiquement le dossier Drive et la feuille Sheets (avec un retour visuel clair).
2. **Sélection ou création de mission (Onglet Trajet)** :
   - Sélection rapide d'une mission existante dans une liste tactile ou création d'une nouvelle mission via un tiroir inférieur (*bottom sheet*).
   - Lors de la création d'une mission : saisie du nom/client et champ d'adresse connecté à **Google Maps Places Autocomplete** pour trouver et valider l'adresse exacte instantanément, avec aperçu sur carte et marqueur.
3. **Photo de départ** :
   - Bouton principal d'ouverture directe de l'appareil photo arrière (`capture="environment"`) ou sélection d'image.
   - Analyse de la photo du tableau de bord côté serveur pour isoler le compteur kilométrique total (odomètre).
   - Affichage de la photo et du chiffre extrait dans un grand champ numérique modifiable pour validation rapide, puis sauvegarde de l'état du trajet en cours (même si vous fermez l'onglet pendant la route).
4. **Trajet en cours & Photo d'arrivée** :
   - Tant qu'un trajet est actif, l'écran principal met l'accent sur la mission en cours, le km de départ et un bouton d'action unique en bas d'écran : « Prendre la photo d'arrivée ».
   - À l'arrivée : prise de la deuxième photo, lecture + validation rapide du kilométrage d'arrivée, calcul instantané de la distance (`Km arrivée − Km départ`).
5. **Enregistrement Drive & Sheets (avec confirmation)** :
   - Récapitulatif clair avant écriture (mission, départ, arrivée, distance calculée, 2 photos).
   - Envoi des deux images JPEG compressées dans le dossier Google Drive, récupération de leurs liens sécurisés, puis ajout de la ligne complète dans l'onglet `Trajets` de la Google Sheet.
6. **Historique & Missions (Onglets dédiés)** :
   - Consultation des trajets enregistrés avec totaux kilométriques et accès direct à la Google Sheet ou aux photos Drive.
   - Gestion des missions (ajout, modification, suppression avec confirmation) synchronisée avec l'onglet `Missions`.

### Identité visuelle et ergonomie mobile

- **Direction esthétique** : Utilitaire automobile sobre et lumineux (« instrument de bord de précision »), conçu pour être parfaitement lisible en plein soleil comme en soirée dans une voiture.
- **Palette de couleurs (règle 60-30-10)** :
  - *60 % Toile neutre* : Blanc minéral / gris ardoise très clair (`#F8FAFC`) pour une lisibilité maximale de jour.
  - *30 % Surfaces structurelles* : Cartes blanches (`#FFFFFF`) avec bordures fines (`1px`), typographie sombre ardoise (`#0F172A`) et gris secondaire (`#475569`).
  - *10 % Couleur d'accent* : Bleu cobalt vif (`#1D4ED8`) pour les actions principales (démarrer, photographier, valider) et vert émeraude (`#047857`) uniquement associé à un libellé textuel pour les confirmations réussies.
- **Typographie et lisibilité numérique** :
  - Titres en `Outfit` ou `Plus Jakarta Sans`, corps de texte en `DM Sans`, et chiffres de kilométrage en chasse fixe tabulaire (`JetBrains Mono` avec `tabular-nums`) pour aligner parfaitement les compteurs.
- **Ergonomie tactile (zone du pouce)** :
  - Zones cliquables minimales de `48 × 48 px` pour les actions principales.
  - Barre de navigation inférieure fixe à 3 onglets (`Trajet`, `Missions`, `Historique`) + barre supérieure compacte respectant la limite d'encombrement mobile ($\le 15\%$ de la hauteur d'écran).
  - Mise en page adaptative : fluide à une main sur mobile ($375\text{px}$–$430\text{px}$) et structurée en colonnes équilibrées sur grand écran.

---

## 3. Décisions clés et compromis

- **Compression photo avant envoi** :
  - *Approche choisie* : Redimensionnement côté navigateur (max ~1600 px, JPEG qualité 0,82) avant l'analyse par l'IA et l'envoi sur Google Drive.
  - *Pourquoi* : Les appareils photo mobiles produisent des fichiers de 5 à 12 Mo lents à téléverser sur réseau mobile 4G/5G ; la compression rend la lecture quasi instantanée tout en gardant les chiffres du compteur parfaitement nets.
  - *Alternatives écartées* : Envoyer les images brutes (trop lent et consommateur de stockage Drive).
- **Persistance locale du trajet en cours** :
  - *Approche choisie* : Sauvegarder temporairement le trajet démarré (mission, km de départ, photo de départ) dans le stockage local du navigateur jusqu'à l'arrivée, puis écrire en une seule fois dans Google Drive et Google Sheets à la fin du trajet.
  - *Pourquoi* : Évite de créer des lignes incomplètes dans Google Sheets si un trajet est annulé, et protège vos données en cours si le navigateur se ferme ou recharge pendant la conduite.
  - *Alternatives écartées* : Écrire une demi-ligne au départ puis la rechercher et la mettre à jour à l'arrivée (plus fragile en cas d'édition manuelle de la feuille).
- **Architecture client + relais serveur léger** :
  - *Approche choisie* : Les appels Google Drive et Google Sheets s'effectuent directement avec votre jeton OAuth utilisateur en mémoire, tandis que la lecture optique du compteur photo passe par une route serveur sécurisée appelant Gemini.
  - *Pourquoi* : Aucune clé d'API serveur n'est exposée côté client et aucune donnée Google Workspace ne transite par une base tierce.

---

## 4. Architecture technique et stratégie de données

### Schéma d'architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                       NAVIGATEUR MOBILE (React)                      │
│                                                                      │
│  ┌────────────────┐  ┌────────────────────┐  ┌────────────────────┐  │
│  │ Auth Google    │  │ Écran Trajet       │  │ Écrans Missions &  │  │
│  │ (Firebase Auth │  │ · Choix mission    │  │ Historique         │  │
│  │  + jeton OAuth │  │ · Caméra / Photo   │  │ · Autocomplétion   │  │
│  │  en mémoire)   │  │ · Validation Km    │  │   Google Maps      │  │
│  └───────┬────────┘  └─────────┬──────────┘  └─────────┬──────────┘  │
└──────────┼─────────────────────┼───────────────────────┼─────────────┘
           │                     │                       │
           │ Jeton Bearer        │ Photo compressée      │ Places API (New)
           ▼                     ▼                       ▼
┌─────────────────────┐ ┌──────────────────┐ ┌─────────────────────────┐
│ Google Drive &      │ │ Serveur Express  │ │ Google Maps Platform    │
│ Google Sheets API   │ │ (/api/ocr-km)    │ │ · Places Autocomplete   │
│ · Dossier Photos    │ │ · Gemini Vision  │ │ · Carte & Marqueurs     │
│ · Onglet Missions   │ │   (JSON struct.) │ └─────────────────────────┘
│ · Onglet Trajets    │ └──────────────────┘
└─────────────────────┘
```

### Modèle de données dans Google Sheets & Drive

- **Dossier Google Drive** : `Suivi Kilométrage` (créé automatiquement à la racine, ou retrouvé via propriété applicative / nom). Contient les photos nommées `YYYY-MM-DD_HHmm_depart_<mission>.jpg` et `..._arrivee_<mission>.jpg`.
- **Onglet `Missions`** :
  - Colonnes : `ID` | `Nom Mission` | `Client` | `Adresse` | `Latitude` | `Longitude` | `Date création`
- **Onglet `Trajets`** :
  - Colonnes : `ID` | `Date` | `Mission` | `Client` | `Adresse` | `Km Départ` | `Km Arrivée` | `Distance (km)` | `Photo Départ` | `Photo Arrivée`

### Flux interactifs et gestion d'états

- **Initialisation Workspace** : Au premier chargement authentifié, recherche du classeur et du dossier créés par l'application ; création automatique avec en-têtes formatés s'ils n'existent pas encore.
- **Validation du kilométrage** : En cas d'échec de lecture photo (compteur flou ou reflet), affichage d'un message clair permettant soit de reprendre la photo, soit de saisir le kilométrage manuellement.
- **Sécurité des mutations** : Chaque enregistrement final de trajet, ajout/modification/suppression de mission demande une validation claire à l'utilisateur avant d'écrire ou modifier la Google Sheet.
- **Gestion d'expiration OAuth (`401`)** : Détection automatique si le jeton d'accès Google expire après une longue pause, avec bouton de reconnexion rapide sans perdre le trajet en cours.
