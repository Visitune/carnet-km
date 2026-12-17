// Contrôle d'accès client : code de déverrouillage + liste blanche d'e-mails.
// Filtre les visiteurs occasionnels et les robots. Ce n'est pas un verrou
// cryptographique (le code tourne côté client) — la véritable protection des
// données de chaque utilisateur reste son propre compte Google (Drive/Sheets).

import { ACCESS_CODE_SHA256, ALLOWED_EMAIL_SHA256 } from './accessConfig';

const UNLOCK_KEY = 'carnet_km_unlocked_v1';

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isUnlocked(): boolean {
  try {
    // Le drapeau stocke l'empreinte du code : changer le code verrouille
    // automatiquement les appareils déjà déverrouillés.
    return localStorage.getItem(UNLOCK_KEY) === ACCESS_CODE_SHA256;
  } catch {
    return false;
  }
}

export async function unlockWithCode(code: string): Promise<boolean> {
  const hash = await sha256Hex(code.trim());
  if (hash !== ACCESS_CODE_SHA256) return false;
  try {
    localStorage.setItem(UNLOCK_KEY, ACCESS_CODE_SHA256);
  } catch {
    // Stockage indisponible : l'app fonctionnera tant que l'onglet est ouvert
  }
  return true;
}

export function lock(): void {
  try {
    localStorage.removeItem(UNLOCK_KEY);
  } catch {
    // Ignore
  }
}

export async function isEmailAllowed(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  if (ALLOWED_EMAIL_SHA256.length === 0) return true; // Liste vide : tous les comptes
  const hash = await sha256Hex(email.trim().toLowerCase());
  return ALLOWED_EMAIL_SHA256.includes(hash);
}
