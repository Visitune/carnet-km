import type { Mission, TripRecord, WorkbookCandidate, WorkspaceHandles } from '../types';
import firebaseConfig from '../../firebase-applet-config.json';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

// API Google requises par l'app. Avec le jeton OAuth (scope cloud-platform),
// l'app peut les activer elle-même sur le projet au premier lancement :
// plus aucune configuration manuelle pour l'utilisateur.
const REQUIRED_GOOGLE_APIS = [
  'drive.googleapis.com',
  'sheets.googleapis.com',
  'generativelanguage.googleapis.com',
];

async function isServiceEnabled(accessToken: string, service: string): Promise<boolean> {
  const res = await fetch(
    `https://serviceusage.googleapis.com/v1/projects/${firebaseConfig.projectId}/services/${service}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) return false;
  const data = (await res.json()) as { state?: string };
  return data.state === 'ENABLED';
}

async function enableService(accessToken: string, service: string): Promise<void> {
  const res = await fetch(
    `https://serviceusage.googleapis.com/v1/projects/${firebaseConfig.projectId}/services/${service}:enable`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    }
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(
      `Impossible d'activer automatiquement l'API ${service} (${res.status}). Activez-la manuellement dans Google Cloud Console. ${detail.slice(0, 140)}`
    );
  }
  // L'activation est une opération longue : on attend la fin (≤ 20 s)
  const operation = (await res.json()) as { name?: string; done?: boolean };
  if (!operation.name || operation.done) return;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const opRes = await fetch(
      `https://serviceusage.googleapis.com/v1/${operation.name}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!opRes.ok) return; // On laisse la suite du flow détecter un éventuel problème
    const opData = (await opRes.json()) as { done?: boolean; error?: { message?: string } };
    if (opData.done) {
      if (opData.error?.message) {
        throw new Error(`Activation de ${service} : ${opData.error.message}`);
      }
      return;
    }
  }
}

/**
 * Active automatiquement les API Google nécessaires (Drive, Sheets, Gemini)
 * sur le projet Firebase, au premier lancement de l'app.
 */
export async function ensureGoogleApis(accessToken: string): Promise<void> {
  const states = await Promise.all(
    REQUIRED_GOOGLE_APIS.map(async (service) => ({
      service,
      enabled: await isServiceEnabled(accessToken, service),
    }))
  );
  const disabled = states.filter((s) => !s.enabled).map((s) => s.service);
  if (disabled.length === 0) return;
  for (const service of disabled) {
    await enableService(accessToken, service);
  }
}

const FOLDER_NAME = 'Suivi Kilométrage';
const SPREADSHEET_NAME = 'Suivi Kilométrage - Carnet';
const TAB_TRAJETS = 'Trajets';
const TAB_MISSIONS = 'Missions';

const TRAJETS_HEADERS = [
  'ID',
  'Date',
  'Mission',
  'Client',
  'Adresse',
  'Km Départ',
  'Km Arrivée',
  'Distance (km)',
  'Photo Départ',
  'Photo Arrivée',
  'Notes',
  'Départ Latitude',
  'Départ Longitude',
  'Arrivée Latitude',
  'Arrivée Longitude',
  'Lieu Départ',
  'Lieu Arrivée',
  'ID Site',
];

const MISSIONS_HEADERS = [
  'ID',
  'Nom Mission',
  'Client',
  'Adresse',
  'Place ID',
  'Date Création',
];

export class WorkspaceAuthError extends Error {
  constructor(message = 'Votre session Google a expiré. Reconnectez-vous pour continuer.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

async function googleFetch(url: string, accessToken: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const response = await fetch(url, { ...init, headers });

  if (response.status === 401) {
    throw new WorkspaceAuthError();
  }

  if (!response.ok) {
    let errorMessage = `Erreur Google API (${response.status})`;
    try {
      const payload = (await response.json()) as {
        error?: { message?: string };
      };
      if (payload?.error?.message) {
        errorMessage = payload.error.message;
      }
    } catch {
      // Ignore JSON parse errors
    }
    throw new Error(errorMessage);
  }

  return response;
}

interface DriveFileItem {
  id: string;
  name: string;
  webViewLink?: string;
  modifiedTime?: string;
  parents?: string[];
}

interface SpreadsheetMetadata {
  spreadsheetId: string;
  spreadsheetUrl: string;
  properties?: {
    title?: string;
  };
  sheets: Array<{
    properties: {
      sheetId: number;
      title: string;
    };
  }>;
}

export function extractSpreadsheetIdFromInput(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

async function findFolder(
  accessToken: string,
  preferredFolderId?: string
): Promise<DriveFileItem | null> {
  const qByProp = encodeURIComponent(
    "mimeType='application/vnd.google-apps.folder' and appProperties has { key='carnetKmRole' and value='photos-folder' } and trashed=false"
  );
  const qByName = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${FOLDER_NAME}' and trashed=false`
  );

  const [resByProp, resByName] = await Promise.all([
    googleFetch(
      `${DRIVE_API}/files?q=${qByProp}&orderBy=modifiedTime desc&fields=files(id,name,webViewLink,modifiedTime)&pageSize=10`,
      accessToken
    ),
    googleFetch(
      `${DRIVE_API}/files?q=${qByName}&orderBy=modifiedTime desc&fields=files(id,name,webViewLink,modifiedTime)&pageSize=10`,
      accessToken
    ),
  ]);

  const dataByProp = (await resByProp.json()) as { files?: DriveFileItem[] };
  const dataByName = (await resByName.json()) as { files?: DriveFileItem[] };

  const merged = new Map<string, DriveFileItem>();
  for (const item of [...(dataByProp.files ?? []), ...(dataByName.files ?? [])]) {
    if (!merged.has(item.id)) merged.set(item.id, item);
  }
  const all = Array.from(merged.values());
  if (all.length === 0) return null;

  if (preferredFolderId) {
    const match = all.find((f) => f.id === preferredFolderId);
    if (match) return match;
  }

  return all[0];
}

async function createFolder(accessToken: string): Promise<DriveFileItem> {
  const res = await googleFetch(
    `${DRIVE_API}/files?fields=id,name,webViewLink,modifiedTime`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
        appProperties: { carnetKmRole: 'photos-folder' },
      }),
    }
  );
  return (await res.json()) as DriveFileItem;
}

async function findAllSpreadsheets(accessToken: string): Promise<DriveFileItem[]> {
  const qByProp = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and appProperties has { key='carnetKmRole' and value='workbook' } and trashed=false"
  );
  const qByName = encodeURIComponent(
    `mimeType='application/vnd.google-apps.spreadsheet' and name='${SPREADSHEET_NAME}' and trashed=false`
  );

  const [resByProp, resByName] = await Promise.all([
    googleFetch(
      `${DRIVE_API}/files?q=${qByProp}&orderBy=modifiedTime desc&fields=files(id,name,webViewLink,modifiedTime,parents)&pageSize=15`,
      accessToken
    ),
    googleFetch(
      `${DRIVE_API}/files?q=${qByName}&orderBy=modifiedTime desc&fields=files(id,name,webViewLink,modifiedTime,parents)&pageSize=15`,
      accessToken
    ),
  ]);

  const dataByProp = (await resByProp.json()) as { files?: DriveFileItem[] };
  const dataByName = (await resByName.json()) as { files?: DriveFileItem[] };

  const merged = new Map<string, DriveFileItem>();
  for (const item of [...(dataByProp.files ?? []), ...(dataByName.files ?? [])]) {
    if (!merged.has(item.id)) merged.set(item.id, item);
  }
  return Array.from(merged.values());
}

async function countWorkbookRows(
  accessToken: string,
  spreadsheetId: string
): Promise<{ missionsCount: number; tripsCount: number }> {
  try {
    const ranges = [
      encodeURIComponent(`${TAB_MISSIONS}!A2:A`),
      encodeURIComponent(`${TAB_TRAJETS}!A2:A`),
    ];
    const res = await googleFetch(
      `${SHEETS_API}/${spreadsheetId}/values:batchGet?ranges=${ranges[0]}&ranges=${ranges[1]}`,
      accessToken
    );
    const data = (await res.json()) as {
      valueRanges?: Array<{ values?: string[][] }>;
    };
    const missionsCount = data.valueRanges?.[0]?.values?.length ?? 0;
    const tripsCount = data.valueRanges?.[1]?.values?.length ?? 0;
    return { missionsCount, tripsCount };
  } catch {
    return { missionsCount: 0, tripsCount: 0 };
  }
}

async function createSpreadsheetInFolder(
  accessToken: string,
  folderId: string
): Promise<DriveFileItem> {
  const res = await googleFetch(
    `${DRIVE_API}/files?fields=id,name,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: SPREADSHEET_NAME,
        mimeType: 'application/vnd.google-apps.spreadsheet',
        parents: [folderId],
        appProperties: { carnetKmRole: 'workbook' },
      }),
    }
  );
  return (await res.json()) as DriveFileItem;
}

async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const res = await googleFetch(
    `${SHEETS_API}/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties(title),sheets(properties(sheetId,title))`,
    accessToken
  );
  return (await res.json()) as SpreadsheetMetadata;
}

async function ensureSheetTabsAndHeaders(
  accessToken: string,
  spreadsheetId: string
): Promise<{
  spreadsheetUrl: string;
  spreadsheetName: string;
  trajetsSheetId: number;
  missionsSheetId: number;
}> {
  let meta = await fetchSpreadsheetMetadata(accessToken, spreadsheetId);
  let trajetsSheet = meta.sheets.find((s) => s.properties.title === TAB_TRAJETS);
  let missionsSheet = meta.sheets.find((s) => s.properties.title === TAB_MISSIONS);

  const requests: Array<Record<string, unknown>> = [];

  // Rename default sheet to Trajets if Trajets does not exist and there is a default sheet
  if (!trajetsSheet && meta.sheets.length > 0 && meta.sheets[0].properties.title !== TAB_MISSIONS) {
    requests.push({
      updateSheetProperties: {
        properties: {
          sheetId: meta.sheets[0].properties.sheetId,
          title: TAB_TRAJETS,
          gridProperties: { frozenRowCount: 1 },
        },
        fields: 'title,gridProperties.frozenRowCount',
      },
    });
  } else if (!trajetsSheet) {
    requests.push({
      addSheet: {
        properties: {
          title: TAB_TRAJETS,
          gridProperties: { frozenRowCount: 1 },
        },
      },
    });
  }

  if (!missionsSheet) {
    requests.push({
      addSheet: {
        properties: {
          title: TAB_MISSIONS,
          gridProperties: { frozenRowCount: 1 },
        },
      },
    });
  }

  if (requests.length > 0) {
    await googleFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests }),
    });
    meta = await fetchSpreadsheetMetadata(accessToken, spreadsheetId);
    trajetsSheet = meta.sheets.find((s) => s.properties.title === TAB_TRAJETS);
    missionsSheet = meta.sheets.find((s) => s.properties.title === TAB_MISSIONS);
  }

  if (!trajetsSheet || !missionsSheet) {
    throw new Error("Impossible d'initialiser les onglets Trajets et Missions.");
  }

  // Ensure headers exist in row 1 of both sheets
  const [trajetsHeaderRes, missionsHeaderRes] = await Promise.all([
    googleFetch(
      `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB_TRAJETS}!A1:R1`)}`,
      accessToken
    ),
    googleFetch(
      `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB_MISSIONS}!A1:F1`)}`,
      accessToken
    ),
  ]);

  const trajetsHeaderData = (await trajetsHeaderRes.json()) as { values?: string[][] };
  const missionsHeaderData = (await missionsHeaderRes.json()) as { values?: string[][] };

  const formatRequests: Array<Record<string, unknown>> = [];

  if (!trajetsHeaderData.values || trajetsHeaderData.values.length === 0) {
    await googleFetch(
      `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB_TRAJETS}!A1:R1`)}?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: [TRAJETS_HEADERS] }),
      }
    );
    formatRequests.push({
      repeatCell: {
        range: {
          sheetId: trajetsSheet.properties.sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.94, green: 0.96, blue: 0.99 },
            textFormat: { bold: true },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    });
  } else {
    const existingHeaders = trajetsHeaderData.values[0] || [];
    if (existingHeaders.length < TRAJETS_HEADERS.length) {
      const columnName = (columnNumber: number) => {
        let current = columnNumber;
        let result = '';
        while (current > 0) {
          const remainder = (current - 1) % 26;
          result = String.fromCharCode(65 + remainder) + result;
          current = Math.floor((current - 1) / 26);
        }
        return result;
      };
      const firstColumn = columnName(existingHeaders.length + 1);
      const lastColumn = columnName(TRAJETS_HEADERS.length);
      await googleFetch(
        `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(
          `${TAB_TRAJETS}!${firstColumn}1:${lastColumn}1`
        )}?valueInputOption=USER_ENTERED`,
        accessToken,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            values: [TRAJETS_HEADERS.slice(existingHeaders.length)],
          }),
        }
      );
    }
  }

  if (!missionsHeaderData.values || missionsHeaderData.values.length === 0) {
    await googleFetch(
      `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB_MISSIONS}!A1:F1`)}?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: [MISSIONS_HEADERS] }),
      }
    );
    formatRequests.push({
      repeatCell: {
        range: {
          sheetId: missionsSheet.properties.sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.94, green: 0.96, blue: 0.99 },
            textFormat: { bold: true },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    });
  }

  if (formatRequests.length > 0) {
    await googleFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, accessToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: formatRequests }),
    });
  }

  return {
    spreadsheetUrl: meta.spreadsheetUrl,
    spreadsheetName: meta.properties?.title || SPREADSHEET_NAME,
    trajetsSheetId: trajetsSheet.properties.sheetId,
    missionsSheetId: missionsSheet.properties.sheetId,
  };
}

export async function initializeWorkspace(
  accessToken: string,
  preferredSpreadsheetId?: string
): Promise<WorkspaceHandles> {
  // Premier lancement : active Drive, Sheets et Gemini sur le projet.
  // Best-effort : sans scope cloud-platform (jeton à scopes fins), l'activation
  // automatique peut être refusée — l'API est normalement déjà activée.
  try {
    await ensureGoogleApis(accessToken);
  } catch {
    // L'erreur réelle remontera à l'appel Drive/Sheets/Gemini suivant
  }

  const allSpreadsheets = await findAllSpreadsheets(accessToken);

  let folder: DriveFileItem | null = null;
  let chosenSpreadsheet: DriveFileItem | null = null;
  let workbookCandidates: WorkbookCandidate[] = [];

  if (preferredSpreadsheetId) {
    const cleanId = extractSpreadsheetIdFromInput(preferredSpreadsheetId);
    const inDriveList = allSpreadsheets.find((s) => s.id === cleanId);
    if (inDriveList) {
      chosenSpreadsheet = inDriveList;
    } else if (cleanId) {
      // Allow opening a spreadsheet by explicit ID/URL even if not in the Drive query
      const meta = await fetchSpreadsheetMetadata(accessToken, cleanId);
      chosenSpreadsheet = {
        id: meta.spreadsheetId,
        name: meta.properties?.title || SPREADSHEET_NAME,
        webViewLink: meta.spreadsheetUrl,
      };
    }
  }

  if (allSpreadsheets.length > 1) {
    const scored = await Promise.all(
      allSpreadsheets.slice(0, 6).map(async (file) => {
        const counts = await countWorkbookRows(accessToken, file.id);
        return {
          file,
          candidate: {
            id: file.id,
            name: file.name,
            webViewLink: file.webViewLink || `https://docs.google.com/spreadsheets/d/${file.id}`,
            modifiedTime: file.modifiedTime,
            missionsCount: counts.missionsCount,
            tripsCount: counts.tripsCount,
          } satisfies WorkbookCandidate,
          score: counts.tripsCount * 10 + counts.missionsCount,
        };
      })
    );

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const ta = a.file.modifiedTime ? Date.parse(a.file.modifiedTime) : 0;
      const tb = b.file.modifiedTime ? Date.parse(b.file.modifiedTime) : 0;
      return tb - ta;
    });

    workbookCandidates = scored.map((s) => s.candidate);
    if (!chosenSpreadsheet) {
      chosenSpreadsheet = scored[0].file;
    }
  } else if (allSpreadsheets.length === 1) {
    const single = allSpreadsheets[0];
    if (!chosenSpreadsheet) {
      chosenSpreadsheet = single;
    }
    const counts = await countWorkbookRows(accessToken, single.id);
    workbookCandidates = [
      {
        id: single.id,
        name: single.name,
        webViewLink: single.webViewLink || `https://docs.google.com/spreadsheets/d/${single.id}`,
        modifiedTime: single.modifiedTime,
        missionsCount: counts.missionsCount,
        tripsCount: counts.tripsCount,
      },
    ];
  }

  folder = await findFolder(accessToken, chosenSpreadsheet?.parents?.[0]);
  if (!folder) {
    folder = await createFolder(accessToken);
  }

  if (!chosenSpreadsheet) {
    chosenSpreadsheet = await createSpreadsheetInFolder(accessToken, folder.id);
    workbookCandidates = [
      {
        id: chosenSpreadsheet.id,
        name: chosenSpreadsheet.name,
        webViewLink:
          chosenSpreadsheet.webViewLink ||
          `https://docs.google.com/spreadsheets/d/${chosenSpreadsheet.id}`,
        modifiedTime: chosenSpreadsheet.modifiedTime,
        missionsCount: 0,
        tripsCount: 0,
      },
    ];
  }

  const sheetInfo = await ensureSheetTabsAndHeaders(accessToken, chosenSpreadsheet.id);

  return {
    folderId: folder.id,
    folderUrl: folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`,
    spreadsheetId: chosenSpreadsheet.id,
    spreadsheetUrl:
      sheetInfo.spreadsheetUrl ||
      chosenSpreadsheet.webViewLink ||
      `https://docs.google.com/spreadsheets/d/${chosenSpreadsheet.id}`,
    spreadsheetName: sheetInfo.spreadsheetName,
    trajetsSheetId: sheetInfo.trajetsSheetId,
    missionsSheetId: sheetInfo.missionsSheetId,
    workbookCandidates,
  };
}

export async function fetchMissions(
  accessToken: string,
  spreadsheetId: string
): Promise<Mission[]> {
  const res = await googleFetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB_MISSIONS}!A2:F`)}`,
    accessToken
  );
  const data = (await res.json()) as { values?: string[][] };
  const rows = data.values ?? [];

  return rows
    .map((row, idx) => ({
      id: row[0] || `mission-${idx + 2}`,
      name: row[1] || '',
      client: row[2] || '',
      address: row[3] || '',
      placeId: row[4] || '',
      createdAt: row[5] || '',
      rowNumber: idx + 2,
    }))
    .filter((m) => m.name.trim().length > 0 || m.address.trim().length > 0);
}

export async function appendMission(
  accessToken: string,
  spreadsheetId: string,
  mission: Omit<Mission, 'rowNumber'>
): Promise<void> {
  await googleFetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB_MISSIONS}!A:F`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: [
          [
            mission.id,
            mission.name,
            mission.client,
            mission.address,
            mission.placeId,
            mission.createdAt,
          ],
        ],
      }),
    }
  );
}

export async function updateMissionRow(
  accessToken: string,
  spreadsheetId: string,
  mission: Mission
): Promise<void> {
  if (!mission.rowNumber) {
    throw new Error('Ligne de mission introuvable.');
  }
  const range = `${TAB_MISSIONS}!A${mission.rowNumber}:F${mission.rowNumber}`;
  await googleFetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: [
          [
            mission.id,
            mission.name,
            mission.client,
            mission.address,
            mission.placeId,
            mission.createdAt,
          ],
        ],
      }),
    }
  );
}

export async function deleteMissionRow(
  accessToken: string,
  spreadsheetId: string,
  missionsSheetId: number,
  rowNumber: number
): Promise<void> {
  await googleFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: missionsSheetId,
              dimension: 'ROWS',
              startIndex: rowNumber - 1,
              endIndex: rowNumber,
            },
          },
        },
      ],
    }),
  });
}

type SheetCellValue = string | number | boolean | undefined;

// Nombre sérial Google Sheets : jours écoulés depuis le 30/12/1899.
// 25569 jours séparent le 30/12/1899 du 01/01/1970.
const SHEETS_SERIAL_EPOCH_OFFSET_DAYS = 25569;

function sheetSerialToDate(serial: number): Date {
  // Arrondi à la seconde : évite les artefacts flottants du sérial (14:29:59.99)
  const ms = Math.round(((serial - SHEETS_SERIAL_EPOCH_OFFSET_DAYS) * 86400000) / 1000) * 1000;
  return new Date(ms);
}

/**
 * Convertit un nombre sérial Google Sheets en chaîne « JJ/MM/AAAA [HH:MM] ».
 * On lit les composants en UTC : le sérial encode l'heure « murale » du classeur,
 * et ce choix évite tout décalage lié au fuseau du navigateur.
 */
export function formatSheetSerialDate(serial: number): string {
  if (!Number.isFinite(serial)) return '';
  const d = sheetSerialToDate(serial);
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0) {
    return datePart;
  }
  return `${datePart} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function parseSheetNumber(raw: SheetCellValue): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const cleaned = String(raw).replace(/\s+/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseOptionalSheetNumber(raw: SheetCellValue): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const parsed = parseSheetNumber(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function sheetCellToString(raw: SheetCellValue): string {
  if (raw === undefined || raw === null || raw === false) return '';
  return String(raw);
}

export async function fetchTrips(
  accessToken: string,
  spreadsheetId: string
): Promise<TripRecord[]> {
  // UNFORMATTED_VALUE : les dates sont renvoyées en nombre sérial,
  // indépendamment de la locale du classeur (plus de jour/mois inversés).
  const res = await googleFetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(
      `${TAB_TRAJETS}!A2:R`
    )}?valueRenderOption=UNFORMATTED_VALUE`,
    accessToken
  );
  const data = (await res.json()) as { values?: SheetCellValue[][] };
  const rows = data.values ?? [];

  return rows
    .map((row, idx) => {
      const startKm = parseSheetNumber(row[5]);
      const endKm = parseSheetNumber(row[6]);
      const distanceKm = parseSheetNumber(row[7]) || Math.max(0, endKm - startKm);
      const rawDate = row[1];
      return {
        id: sheetCellToString(row[0]) || `trip-${idx + 2}`,
        date:
          typeof rawDate === 'number'
            ? formatSheetSerialDate(rawDate)
            : sheetCellToString(rawDate),
        missionName: sheetCellToString(row[2]),
        client: sheetCellToString(row[3]),
        address: sheetCellToString(row[4]),
        startKm,
        endKm,
        distanceKm,
        startPhotoUrl: sheetCellToString(row[8]),
        endPhotoUrl: sheetCellToString(row[9]),
        notes: sheetCellToString(row[10]),
        startLat: parseOptionalSheetNumber(row[11]),
        startLng: parseOptionalSheetNumber(row[12]),
        endLat: parseOptionalSheetNumber(row[13]),
        endLng: parseOptionalSheetNumber(row[14]),
        startPlace: sheetCellToString(row[15]) || undefined,
        endPlace: sheetCellToString(row[16]) || undefined,
        missionId: sheetCellToString(row[17]) || undefined,
        rowNumber: idx + 2,
      };
    })
    .filter((t) => t.missionName.trim().length > 0 || t.endKm > 0)
    .reverse();
}

export async function uploadPhotoToDrive(
  accessToken: string,
  folderId: string,
  filename: string,
  blob: Blob
): Promise<{ id: string; webViewLink: string }> {
  const metadata = {
    name: filename,
    parents: [folderId],
    mimeType: 'image/jpeg',
  };

  const boundary = 'carnet_km_boundary_' + Date.now() + '_' + Math.random().toString(36).slice(2);
  const metadataPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`;
  const mediaHeader = `--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;

  const body = new Blob([metadataPart, mediaHeader, blob, closing], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const res = await googleFetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  const uploaded = (await res.json()) as { id: string; webViewLink?: string };
  return {
    id: uploaded.id,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
  };
}

export async function appendTripRow(
  accessToken: string,
  spreadsheetId: string,
  trip: TripRecord
): Promise<void> {
  await googleFetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB_TRAJETS}!A:R`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: [
          [
            trip.id,
            trip.date,
            trip.missionName,
            trip.client,
            trip.address,
            trip.startKm,
            trip.endKm,
            trip.distanceKm,
            trip.startPhotoUrl,
            trip.endPhotoUrl,
            trip.notes || '',
            trip.startLat ?? '',
            trip.startLng ?? '',
            trip.endLat ?? '',
            trip.endLng ?? '',
            trip.startPlace || '',
            trip.endPlace || '',
            trip.missionId || '',
          ],
        ],
      }),
    }
  );
}

async function resolveTripRowNumber(
  accessToken: string,
  spreadsheetId: string,
  trip: Pick<TripRecord, 'id' | 'rowNumber'>
): Promise<number> {
  const res = await googleFetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(`${TAB_TRAJETS}!A2:A`)}?valueRenderOption=UNFORMATTED_VALUE`,
    accessToken
  );
  const data = (await res.json()) as { values?: SheetCellValue[][] };
  const idIndex = (data.values || []).findIndex((row) => sheetCellToString(row[0]) === trip.id);
  if (idIndex >= 0) return idIndex + 2;
  // Les anciennes lignes sans identifiant utilisent un identifiant de secours
  // calculé à partir de leur position. Pour les trajets identifiés, on refuse
  // d'écrire sur une ligne devenue obsolète après une modification manuelle.
  if (trip.rowNumber && trip.id.startsWith('trip-')) return trip.rowNumber;
  throw new Error('Ligne du trajet introuvable. Actualisez puis réessayez.');
}

export async function updateTripRow(
  accessToken: string,
  spreadsheetId: string,
  trip: TripRecord
): Promise<void> {
  const rowNumber = await resolveTripRowNumber(accessToken, spreadsheetId, trip);
  const range = `${TAB_TRAJETS}!A${rowNumber}:R${rowNumber}`;
  await googleFetch(
    `${SHEETS_API}/${spreadsheetId}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: [[
          trip.id,
          trip.date,
          trip.missionName,
          trip.client,
          trip.address,
          trip.startKm,
          trip.endKm,
          trip.distanceKm,
          trip.startPhotoUrl,
          trip.endPhotoUrl,
          trip.notes || '',
          trip.startLat ?? '',
          trip.startLng ?? '',
          trip.endLat ?? '',
          trip.endLng ?? '',
          trip.startPlace || '',
          trip.endPlace || '',
          trip.missionId || '',
        ]],
      }),
    }
  );
}

export async function deleteTripRow(
  accessToken: string,
  spreadsheetId: string,
  trajetsSheetId: number,
  trip: Pick<TripRecord, 'id' | 'rowNumber'>
): Promise<void> {
  const resolvedRowNumber = await resolveTripRowNumber(accessToken, spreadsheetId, trip);
  await googleFetch(`${SHEETS_API}/${spreadsheetId}:batchUpdate`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [{
        deleteDimension: {
          range: {
            sheetId: trajetsSheetId,
            dimension: 'ROWS',
            startIndex: resolvedRowNumber - 1,
            endIndex: resolvedRowNumber,
          },
        },
      }],
    }),
  });
}
