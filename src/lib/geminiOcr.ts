// Lecture du compteur directement depuis le navigateur via l'API Gemini REST,
// authentifiée avec le jeton OAuth de la connexion Google (scope cloud-platform
// + en-tête x-goog-user-project). Aucune clé API : la connexion Google couvre
// Drive + Sheets + Gemini. Si l'API est désactivée sur le projet, l'app
// l'active elle-même (Service Usage) puis réessaie.

import { ensureGoogleApis } from './googleWorkspace';

export interface OdometerReading {
  found: boolean;
  kilometers: number;
  confidence: 'high' | 'medium' | 'low';
  rawText: string;
  note: string;
}

// Projet de quota : indispensable avec un jeton OAuth (scope cloud-platform).
const QUOTA_PROJECT_ID = 'gen-lang-client-0533425409';

const MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];

/** Erreur interne : l'API Gemini n'est pas activée sur le projet de quota. */
class GeminiApiDisabledError extends Error {}

interface ReadOptions {
  imageBase64: string;
  mimeType?: string;
  lastKnownKm?: number;
  expectedMinKm?: number;
  dashboardHint?: string;
  /** Jeton OAuth (scopes drive.file + spreadsheets + cloud-platform). */
  accessToken: string;
}

function buildPrompt(options: ReadOptions): string {
  const hints: string[] = [];
  if (options.lastKnownKm && options.lastKnownKm > 0) {
    hints.push(
      `Le dernier kilométrage total connu de ce véhicule était autour de ${Math.round(
        options.lastKnownKm
      )} km. Si plusieurs nombres sont visibles (ex : journalier avec décimale, autonomie, heure), privilégie le nombre cohérent avec ce total.`
    );
  }
  if (options.expectedMinKm && options.expectedMinKm > 0) {
    hints.push(
      `Il s'agit d'une photo d'arrivée : le kilométrage total attendu est supérieur ou égal à ${Math.round(
        options.expectedMinKm
      )} km.`
    );
  }
  if (options.dashboardHint?.trim()) {
    hints.push(`Indication sur le compteur : ${options.dashboardHint.trim()}`);
  }

  return [
    "Tu es un lecteur optique ultra-rapide de compteurs kilométriques automobiles.",
    "Extrais uniquement le kilométrage TOTAL du véhicule (odomètre principal, souvent indiqué 'km' ou 'ODO'), en ignorant les compteurs journaliers ('TRIP', 'A', 'B', petits chiffres avec décimales), l'heure, la température extérieure, la vitesse ou l'autonomie restante.",
    "Retourne un entier exact (sans espaces ni décimales) si lisible. Si le compteur n'est pas lisible ou absent, mets found=false et kilometers=0, avec une courte note en français.",
    ...hints,
    "Réponds UNIQUEMENT avec un JSON valide : {\"found\": boolean, \"kilometers\": integer, \"confidence\": \"high\"|\"medium\"|\"low\", \"rawText\": string, \"note\": string (courte remarque en français)}.",
  ].join(' ');
}

async function attemptReading(
  accessToken: string,
  options: ReadOptions
): Promise<OdometerReading> {
  const buildBody = () =>
    JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: options.mimeType?.startsWith('image/') ? options.mimeType : 'image/jpeg',
                data: options.imageBase64.replace(
                  /^data:image\/[a-zA-Z0-9+.-]+;base64,/,
                  ''
                ),
              },
            },
            { text: buildPrompt(options) },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
    });

  let response: Response | null = null;
  let lastError = '';

  for (const model of MODELS) {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'x-goog-user-project': QUOTA_PROJECT_ID,
        },
        body: buildBody(),
      }
    );

    if (response.ok) break;

    const detail = await response.text().catch(() => '');
    lastError = detail;

    // Modèle indisponible sur ce compte → essaie le suivant
    if (response.status === 404) continue;
    break;
  }

  if (!response || !response.ok) {
    const status = response?.status ?? 0;
    if (status === 403 && /insufficient authentication scopes/i.test(lastError)) {
      // Diagnostic : quelles permissions porte réellement ce jeton ?
      let scopes = 'inconnus';
      try {
        const info = await fetch(
          `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${accessToken}`
        );
        if (info.ok) {
          const data = (await info.json()) as { scope?: string };
          scopes = data.scope || 'inconnus';
        }
      } catch {
        // Diagnostic best-effort uniquement
      }
      throw new Error(
        `Jeton sans l'autorisation Cloud nécessaire à Gemini (scopes actuels : ${scopes}). Déconnectez-vous puis reconnectez-vous en cochant bien TOUTES les cases de l'écran d'autorisation Google.`
      );
    }
    if (
      status === 403 &&
      /has not been used in project|is disabled|SERVICE_DISABLED/i.test(lastError)
    ) {
      throw new GeminiApiDisabledError(lastError);
    }
    if (status === 401) {
      throw new Error(
        'Session Google expirée. Reconnectez-vous, ou saisissez le kilométrage manuellement.'
      );
    }
    throw new Error(
      `Lecture du compteur indisponible (${status}). Saisissez le kilométrage manuellement. ${lastError.slice(0, 160)}`
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error('Réponse IA vide. Saisissez le kilométrage manuellement.');
  }

  const parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as OdometerReading;
  return {
    found: Boolean(parsed.found),
    kilometers: Number(parsed.kilometers) || 0,
    confidence:
      parsed.confidence === 'high' || parsed.confidence === 'medium' ? parsed.confidence : 'low',
    rawText: parsed.rawText || '',
    note: parsed.note || '',
  };
}

export async function readOdometerImage(options: ReadOptions): Promise<OdometerReading> {
  const accessToken = options.accessToken?.trim();
  if (!accessToken) {
    throw new Error(
      'Session Google non disponible. Reconnectez-vous, ou saisissez le kilométrage manuellement.'
    );
  }

  try {
    return await attemptReading(accessToken, options);
  } catch (err: unknown) {
    // Auto-réparation : API désactivée sur le projet → on l'active puis on réessaie
    if (err instanceof GeminiApiDisabledError) {
      await ensureGoogleApis(accessToken);
      return await attemptReading(accessToken, options);
    }
    throw err;
  }
}
