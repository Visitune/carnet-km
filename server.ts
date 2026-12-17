import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/ocr-odometer', async (req, res) => {
    try {
      const ai = createGeminiClient();
      if (!ai) {
        res.status(500).json({
          error: "La clé API serveur n'est pas configurée dans Settings > Secrets.",
        });
        return;
      }

      const { imageBase64, mimeType, lastKnownKm, expectedMinKm, dashboardHint } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        lastKnownKm?: unknown;
        expectedMinKm?: unknown;
        dashboardHint?: unknown;
      };

      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({ error: 'Aucune image fournie.' });
        return;
      }

      const cleanMime =
        typeof mimeType === 'string' && mimeType.startsWith('image/')
          ? mimeType
          : 'image/jpeg';

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

      const contextHints: string[] = [];
      if (typeof lastKnownKm === 'number' && Number.isFinite(lastKnownKm) && lastKnownKm > 0) {
        contextHints.push(
          `Le dernier kilométrage total connu de ce véhicule était autour de ${Math.round(
            lastKnownKm
          )} km. Si plusieurs nombres sont visibles (ex : journalier avec décimale, autonomie, heure), privilégie le nombre cohérent avec ce total.`
        );
      }
      if (typeof expectedMinKm === 'number' && Number.isFinite(expectedMinKm) && expectedMinKm > 0) {
        contextHints.push(
          `Il s'agit d'une photo d'arrivée : le kilométrage total attendu est supérieur ou égal à ${Math.round(
            expectedMinKm
          )} km.`
        );
      }
      if (typeof dashboardHint === 'string' && dashboardHint.trim()) {
        contextHints.push(`Indication sur le compteur : ${dashboardHint.trim()}`);
      }

      const systemInstruction = [
        "Tu es un lecteur optique ultra-rapide de compteurs kilométriques automobiles.",
        "Extrais uniquement le kilométrage TOTAL du véhicule (odomètre principal, souvent indiqué 'km' ou 'ODO'), en ignorant les compteurs journaliers ('TRIP', 'A', 'B', petits chiffres avec décimales), l'heure, la température extérieure, la vitesse ou l'autonomie restante.",
        "Retourne un entier exact (sans espaces ni décimales) si lisible. Si le compteur n'est pas lisible ou absent, mets found=false et kilometers=0, avec une courte note en français.",
        ...contextHints,
      ].join(' ');

      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        store: false,
        system_instruction: systemInstruction,
        input: [
          {
            type: 'image',
            mime_type: cleanMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: "Lis le kilométrage total affiché sur cette photo de compteur.",
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              found: {
                type: 'boolean',
                description: "true si un kilométrage total plausible est visible sur la photo.",
              },
              kilometers: {
                type: 'integer',
                description: "Le nombre entier de kilomètres lu sur le compteur total (0 si non trouvé).",
              },
              confidence: {
                type: 'string',
                enum: ['high', 'medium', 'low'],
                description: "Niveau de confiance de la lecture.",
              },
              rawText: {
                type: 'string',
                description: "Texte brut lu à l'écran du compteur.",
              },
              note: {
                type: 'string',
                description: "Courte remarque en français (ex: reflet, chiffre partiel, lecture nette).",
              },
            },
            required: ['found', 'kilometers', 'confidence', 'rawText', 'note'],
          },
        },
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({
          error: "Impossible d'analyser la photo pour le moment.",
        });
        return;
      }

      const parsed = JSON.parse(rawOutput) as {
        found: boolean;
        kilometers: number;
        confidence: 'high' | 'medium' | 'low';
        rawText: string;
        note: string;
      };

      res.json(parsed);
    } catch (error: unknown) {
      console.error('Odometer OCR error:', error);
      const message =
        error instanceof Error ? error.message : 'Erreur lors de la lecture du compteur.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
