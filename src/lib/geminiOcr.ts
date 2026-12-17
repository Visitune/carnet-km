// Lecture du compteur directement depuis le navigateur via l'API Gemini REST.
// Remplace l'ancien endpoint serveur /api/ocr-odometer (non disponible sur GitHub Pages).
// La clé est injectée au build (VITE_GEMINI_API_KEY) et restreinte côté Google Cloud
// (référent https://visitune.github.io/*) : elle ne fonctionne que depuis ce site.

export interface OdometerReading {
  found: boolean;
  kilometers: number;
  confidence: 'high' | 'medium' | 'low';
  rawText: string;
  note: string;
}

const MODEL = 'gemini-2.5-flash-lite';
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

interface ReadOptions {
  imageBase64: string;
  mimeType?: string;
  lastKnownKm?: number;
  expectedMinKm?: number;
  dashboardHint?: string;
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

export async function readOdometerImage(options: ReadOptions): Promise<OdometerReading> {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Clé Gemini absente du build. Enregistrez la photo en saisissant le kilométrage manuellement."
    );
  }

  const response = await fetch(`${ENDPOINT}?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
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
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Lecture du compteur indisponible (${response.status}). Saisissez le kilométrage manuellement. ${detail.slice(0, 160)}`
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
    confidence: parsed.confidence === 'high' || parsed.confidence === 'medium' ? parsed.confidence : 'low',
    rawText: parsed.rawText || '',
    note: parsed.note || '',
  };
}
