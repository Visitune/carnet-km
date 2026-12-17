// Configuration du contrôle d'accès de l'app.
//
// 1) CODE D'ACCÈS : écran de déverrouillage affiché avant la connexion Google.
//    Le code n'est jamais stocké en clair : seule son empreinte SHA-256 l'est.
//    Pour changer le code, calcule la nouvelle empreinte :
//      node -e "console.log(require('crypto').createHash('sha256').update('TON_NOUVEAU_CODE').digest('hex'))"
//    puis remplace ACCESS_CODE_SHA256 ci-dessous et redéploie.
//
// 2) LISTE BLANCHE D'E-MAILS (optionnelle) : si non vide, seuls ces comptes
//    Google peuvent se connecter. Empreinte SHA-256 de l'e-mail en minuscules :
//      node -e "console.log(require('crypto').createHash('sha256').update('prenom.nom@gmail.com').digest('hex'))"
//    Liste vide = tout compte Google peut se connecter (avec le code d'accès).

export const ACCESS_CODE_SHA256 = '781038164c87abbbeab9f2c3b958351849cb8b2b6ac6fea6db1ba781dc35fdec';

export const ALLOWED_EMAIL_SHA256: string[] = [];
