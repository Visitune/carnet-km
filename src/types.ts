export interface Mission {
  id: string;
  name: string;
  client: string;
  address: string;
  placeId: string;
  lat?: number;
  lng?: number;
  createdAt: string;
  rowNumber?: number;
}

export interface TripRecord {
  id: string;
  date: string;
  missionName: string;
  client: string;
  address: string;
  startKm: number;
  endKm: number;
  distanceKm: number;
  startPhotoUrl: string;
  endPhotoUrl: string;
  notes?: string;
  missionId?: string;
  startLat?: number;
  startLng?: number;
  endLat?: number;
  endLng?: number;
  startPlace?: string;
  endPlace?: string;
  rowNumber?: number;
}

export interface GeoSnapshot {
  latitude: number;
  longitude: number;
  placeLabel?: string;
  capturedAt: string;
}

export interface CapturedOdometerPhoto {
  dataUrl: string;
  mimeType: string;
  kilometers: number;
  ocrRawText?: string;
  ocrConfidence?: 'high' | 'medium' | 'low';
  ocrNote?: string;
  latitude?: number;
  longitude?: number;
  placeLabel?: string;
  capturedAt: string;
}

export interface ActiveTripDraft {
  tripId: string;
  mission?: Mission;
  startKm: number;
  startPhotoDataUrl: string;
  startPhotoMimeType: string;
  startedAt: string;
  startLat?: number;
  startLng?: number;
  startPlace?: string;
}

export interface OcrOdometerResponse {
  found: boolean;
  kilometers: number;
  confidence: 'high' | 'medium' | 'low';
  rawText: string;
  note: string;
}

export interface WorkbookCandidate {
  id: string;
  name: string;
  webViewLink: string;
  modifiedTime?: string;
  missionsCount: number;
  tripsCount: number;
}

export interface WorkspaceHandles {
  folderId: string;
  folderUrl: string;
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetName?: string;
  trajetsSheetId: number;
  missionsSheetId: number;
  workbookCandidates?: WorkbookCandidate[];
}

export type AppTab = 'trip' | 'missions' | 'history';
