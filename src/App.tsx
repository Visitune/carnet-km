import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  ClipboardList,
  History,
  Loader2,
  LogOut,
  Navigation,
  RefreshCw,
} from 'lucide-react';
import { ConfirmModal } from './components/ConfirmModal';
import { AccessGate } from './components/AccessGate';
import { HistoryView } from './components/HistoryView';
import { MissionSheetModal, type MissionDraftInput } from './components/MissionSheetModal';
import { MissionsView } from './components/MissionsView';
import { SignedOutLanding } from './components/SignedOutLanding';
import { TripEditModal } from './components/TripEditModal';
import { TripFlowView, type CompletedTripOptions } from './components/TripFlowView';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import {
  appendMission,
  appendTripRow,
  deleteMissionRow,
  deleteTripRow,
  fetchMissions,
  fetchTrips,
  initializeWorkspace,
  updateMissionRow,
  updateTripRow,
  uploadPhotoToDrive,
  WorkspaceAuthError,
} from './lib/googleWorkspace';
import { dataUrlToBlob } from './lib/imageUtils';
import { computeMissionStats, getLatestOdometerKm } from './lib/tripStats';
import { isUnlocked, isEmailAllowed } from './lib/accessControl';
import type {
  ActiveTripDraft,
  AppTab,
  CapturedOdometerPhoto,
  Mission,
  TripRecord,
  WorkspaceHandles,
} from './types';

const ACTIVE_TRIP_STORAGE_KEY = 'carnet_km_active_trip_v1';
const PREFERRED_SHEET_STORAGE_KEY = 'carnet_km_preferred_sheet_v1';

function getSavedPreferredSheetId(email?: string | null): string | undefined {
  if (!email) return undefined;
  try {
    const raw = localStorage.getItem(`${PREFERRED_SHEET_STORAGE_KEY}_${email.toLowerCase()}`);
    return raw?.trim() || undefined;
  } catch {
    return undefined;
  }
}

function savePreferredSheetId(email: string | null | undefined, spreadsheetId: string) {
  if (!email) return;
  try {
    localStorage.setItem(`${PREFERRED_SHEET_STORAGE_KEY}_${email.toLowerCase()}`, spreadsheetId);
  } catch {
    // Ignore storage error
  }
}

function loadActiveTripDraft(): ActiveTripDraft | null {
  try {
    const raw = localStorage.getItem(ACTIVE_TRIP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveTripDraft;
    if (parsed && parsed.tripId && typeof parsed.startKm === 'number') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveActiveTripDraft(draft: ActiveTripDraft | null) {
  try {
    if (draft) {
      localStorage.setItem(ACTIVE_TRIP_STORAGE_KEY, JSON.stringify(draft));
    } else {
      localStorage.removeItem(ACTIVE_TRIP_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function sanitizeFilenamePart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

function formatPhotoFilename(isoDate: string, phase: 'depart' | 'arrivee', missionName: string) {
  const d = new Date(isoDate);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(
    d.getHours()
  )}${pad(d.getMinutes())}`;
  const slug = sanitizeFilenamePart(missionName) || 'trajet';
  return `${stamp}_${phase}_${slug}.jpg`;
}

type PendingMutation =
  | {
      kind: 'save-trip';
      activeTrip: ActiveTripDraft;
      arrivalPhoto: CapturedOdometerPhoto;
      options: CompletedTripOptions;
    }
  | {
      kind: 'create-mission';
      draft: MissionDraftInput;
    }
  | {
      kind: 'update-mission';
      draft: MissionDraftInput;
    }
  | {
      kind: 'delete-mission';
      mission: Mission;
    }
  | {
      kind: 'cancel-active-trip';
    }
  | {
      kind: 'update-trip';
      trip: TripRecord;
    }
  | {
      kind: 'delete-trip';
      trip: TripRecord;
    };

export default function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => isUnlocked());
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [emailNotAllowed, setEmailNotAllowed] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('trip');
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [workspace, setWorkspace] = useState<WorkspaceHandles | null>(null);
  const [isInitializingWorkspace, setIsInitializingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [missions, setMissions] = useState<Mission[]>([]);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);

  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null);
  const [activeTrip, setActiveTrip] = useState<ActiveTripDraft | null>(() => loadActiveTripDraft());

  const [missionModalOpen, setMissionModalOpen] = useState(false);
  const [editingMission, setEditingMission] = useState<Mission | null>(null);
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<TripRecord | null>(null);

  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const workspaceInitPromiseRef = useRef<Promise<WorkspaceHandles | null> | null>(null);
  const lastSyncMsRef = useRef<number>(0);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleAuthExpired = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice(
      'Votre session Google a expiré. Reconnectez-vous pour synchroniser avec Drive et Sheets.'
    );
  }, []);

  const markSyncedNow = useCallback(() => {
    lastSyncMsRef.current = Date.now();
    setLastSyncedAt(
      new Date().toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
  }, []);

  const loadWorkspaceData = useCallback(
    async (
      accessToken: string,
      options?: { preferredSpreadsheetId?: string; email?: string | null; force?: boolean }
    ): Promise<WorkspaceHandles | null> => {
      if (workspaceInitPromiseRef.current && !options?.force) {
        return workspaceInitPromiseRef.current;
      }

      const run = (async (): Promise<WorkspaceHandles | null> => {
        setIsInitializingWorkspace(true);
        setWorkspaceError(null);
        try {
          const preferredId =
            options?.preferredSpreadsheetId ?? getSavedPreferredSheetId(options?.email);
          const handles = await initializeWorkspace(accessToken, preferredId);
          setWorkspace(handles);
          setIsLoadingData(true);
          const [loadedMissions, loadedTrips] = await Promise.all([
            fetchMissions(accessToken, handles.spreadsheetId),
            fetchTrips(accessToken, handles.spreadsheetId),
          ]);
          setMissions(loadedMissions);
          setTrips(loadedTrips);
          markSyncedNow();
          return handles;
        } catch (err: unknown) {
          if (err instanceof WorkspaceAuthError) {
            handleAuthExpired();
            return null;
          }
          const message =
            err instanceof Error
              ? err.message
              : 'Impossible de préparer votre Google Drive et Google Sheets.';
          setWorkspaceError(message);
          return null;
        } finally {
          setIsInitializingWorkspace(false);
          setIsLoadingData(false);
          workspaceInitPromiseRef.current = null;
        }
      })();

      workspaceInitPromiseRef.current = run;
      return run;
    },
    [handleAuthExpired, markSyncedNow]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        void isEmailAllowed(signedInUser.email).then((allowed) => {
          if (!allowed) {
            clearAccessToken();
            void logout();
            setUser(null);
            setToken(null);
            setNeedsAuth(true);
            setIsCheckingAuth(false);
            setEmailNotAllowed(true);
            setAuthNotice(
              'Ce compte Google n’est pas autorisé à utiliser cette application.'
            );
            return;
          }
          setUser(signedInUser);
          setToken(accessToken);
          setNeedsAuth(false);
          setIsCheckingAuth(false);
          void loadWorkspaceData(accessToken, { email: signedInUser.email });
        });
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, [loadWorkspaceData]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    setEmailNotAllowed(false);
    try {
      const result = await googleSignIn();
      if (result) {
        const allowed = await isEmailAllowed(result.user.email);
        if (!allowed) {
          await logout();
          clearAccessToken();
          setEmailNotAllowed(true);
          setAuthNotice(
            'Ce compte Google n’est pas autorisé à utiliser cette application.'
          );
          return;
        }
        setToken(result.accessToken);
        setUser(result.user);
        setNeedsAuth(false);
        await loadWorkspaceData(result.accessToken, { email: result.user.email });
      }
    } catch (err: unknown) {
      console.error('Sign-in error:', err);
      setAuthNotice(
        "La connexion Google a été annulée ou bloquée. Autorisez les fenêtres pop-up et réessayez."
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setWorkspace(null);
    setMissions([]);
    setTrips([]);
    setToken(null);
    setUser(null);
    setLastSyncedAt(null);
    lastSyncMsRef.current = 0;
    setNeedsAuth(true);
  };

  const refreshAllData = useCallback(
    async (options?: { silent?: boolean }) => {
      const activeToken = (await getAccessToken()) || token;
      if (!activeToken || !workspace) return;
      if (!options?.silent) {
        setIsLoadingData(true);
      }
      try {
        const [loadedMissions, loadedTrips] = await Promise.all([
          fetchMissions(activeToken, workspace.spreadsheetId),
          fetchTrips(activeToken, workspace.spreadsheetId),
        ]);
        setMissions(loadedMissions);
        setTrips(loadedTrips);
        markSyncedNow();
        if (!options?.silent) {
          setToast({
            type: 'success',
            message: `Données synchronisées (${loadedMissions.length} sites, ${loadedTrips.length} trajets).`,
          });
        }
      } catch (err: unknown) {
        if (err instanceof WorkspaceAuthError) {
          handleAuthExpired();
          return;
        }
        if (!options?.silent) {
          setToast({
            type: 'error',
            message: err instanceof Error ? err.message : "Échec de l'actualisation.",
          });
        }
      } finally {
        if (!options?.silent) {
          setIsLoadingData(false);
        }
      }
    },
    [token, workspace, markSyncedNow, handleAuthExpired]
  );

  // Auto-sync when returning to the app window/tab (e.g. switching between phone and preview)
  useEffect(() => {
    const triggerSyncIfStale = () => {
      if (document.visibilityState === 'hidden') return;
      if (needsAuth || !workspace || isInitializingWorkspace || isMutating) return;
      if (Date.now() - lastSyncMsRef.current < 8000) return;
      void refreshAllData({ silent: true });
    };

    window.addEventListener('focus', triggerSyncIfStale);
    document.addEventListener('visibilitychange', triggerSyncIfStale);
    return () => {
      window.removeEventListener('focus', triggerSyncIfStale);
      document.removeEventListener('visibilitychange', triggerSyncIfStale);
    };
  }, [needsAuth, workspace, isInitializingWorkspace, isMutating, refreshAllData]);

  const handleSwitchSpreadsheet = async (spreadsheetIdOrUrl: string) => {
    const activeToken = (await getAccessToken()) || token;
    if (!activeToken) {
      handleAuthExpired();
      return;
    }
    const handles = await loadWorkspaceData(activeToken, {
      preferredSpreadsheetId: spreadsheetIdOrUrl,
      email: user?.email,
      force: true,
    });
    if (handles) {
      savePreferredSheetId(user?.email, handles.spreadsheetId);
      setToast({
        type: 'success',
        message: 'Google Sheet connectée et synchronisée.',
      });
    }
  };

  const handleStartTrip = (mission: Mission | null, startPhoto: CapturedOdometerPhoto) => {
    const draft: ActiveTripDraft = {
      tripId: `TR-${Date.now()}`,
      mission: mission || undefined,
      startKm: startPhoto.kilometers,
      startPhotoDataUrl: startPhoto.dataUrl,
      startPhotoMimeType: startPhoto.mimeType,
      startedAt: startPhoto.capturedAt,
      startLat: startPhoto.latitude,
      startLng: startPhoto.longitude,
      startPlace: startPhoto.placeLabel,
    };
    setActiveTrip(draft);
    saveActiveTripDraft(draft);
    setToast({
      type: 'success',
      message: `Trajet démarré (${startPhoto.kilometers.toLocaleString('fr-FR')} km). Bonne route !`,
    });
  };

  const handleAssignMissionToActiveTrip = (mission: Mission | null) => {
    if (!activeTrip) return;
    const updatedDraft: ActiveTripDraft = {
      ...activeTrip,
      mission: mission || undefined,
    };
    setActiveTrip(updatedDraft);
    saveActiveTripDraft(updatedDraft);
  };

  const handleAssignTripToMission = (trip: TripRecord, mission: Mission) => {
    setPendingMutation({
      kind: 'update-trip',
      trip: {
        ...trip,
        missionName: mission.name,
        client: mission.client,
        address: mission.address,
        missionId: mission.id,
      },
    });
  };

  const executePendingMutation = async () => {
    if (!pendingMutation) return;

    if (pendingMutation.kind === 'cancel-active-trip') {
      setActiveTrip(null);
      saveActiveTripDraft(null);
      setPendingMutation(null);
      setToast({ type: 'success', message: 'Trajet en cours annulé.' });
      return;
    }

    const activeToken = (await getAccessToken()) || token;
    if (!activeToken || !workspace) {
      handleAuthExpired();
      setPendingMutation(null);
      return;
    }

    setIsMutating(true);
    try {
      if (pendingMutation.kind === 'save-trip') {
        const { activeTrip: tripDraft, arrivalPhoto, options } = pendingMutation;
        const endBlob = dataUrlToBlob(arrivalPhoto.dataUrl);
        const endFilename = formatPhotoFilename(
          arrivalPhoto.capturedAt,
          'arrivee',
          tripDraft.mission?.name || 'trajet'
        );

        let uploadedStartUrl = '';
        let uploadedEnd;

        if (tripDraft.startPhotoDataUrl) {
          const startBlob = dataUrlToBlob(tripDraft.startPhotoDataUrl);
          const startFilename = formatPhotoFilename(
            tripDraft.startedAt,
            'depart',
            tripDraft.mission?.name || 'trajet'
          );
          const [uploadedStart, endRes] = await Promise.all([
            uploadPhotoToDrive(activeToken, workspace.folderId, startFilename, startBlob),
            uploadPhotoToDrive(activeToken, workspace.folderId, endFilename, endBlob),
          ]);
          uploadedStartUrl = uploadedStart.webViewLink;
          uploadedEnd = endRes;
        } else {
          uploadedEnd = await uploadPhotoToDrive(
            activeToken,
            workspace.folderId,
            endFilename,
            endBlob
          );
        }

        const baseDistance = Math.max(0, arrivalPhoto.kilometers - tripDraft.startKm);
        const distanceKm = options.isRoundTrip ? baseDistance * 2 : baseDistance;
        const missionLabel = tripDraft.mission
          ? options.isRoundTrip
            ? `${tripDraft.mission.name} (Aller-Retour)`
            : tripDraft.mission.name
          : '';

        // Date écrite en ISO : Google Sheets l'interprète à l'identique quelle que soit sa locale
        const arrivalDate = new Date(arrivalPhoto.capturedAt);
        const pad2 = (n: number) => String(n).padStart(2, '0');
        const formattedDate = `${arrivalDate.getFullYear()}-${pad2(
          arrivalDate.getMonth() + 1
        )}-${pad2(arrivalDate.getDate())} ${pad2(arrivalDate.getHours())}:${pad2(
          arrivalDate.getMinutes()
        )}`;

        const record: TripRecord = {
          id: tripDraft.tripId,
          date: formattedDate,
          missionName: missionLabel,
          client: tripDraft.mission?.client || '',
          address: tripDraft.mission?.address || '',
          startKm: tripDraft.startKm,
          endKm: arrivalPhoto.kilometers,
          distanceKm,
          startPhotoUrl: uploadedStartUrl,
          endPhotoUrl: uploadedEnd.webViewLink,
          notes: options.notes || undefined,
          missionId: tripDraft.mission?.id,
          startLat: tripDraft.startLat,
          startLng: tripDraft.startLng,
          endLat: arrivalPhoto.latitude,
          endLng: arrivalPhoto.longitude,
          startPlace: tripDraft.startPlace,
          endPlace: arrivalPhoto.placeLabel,
        };

        await appendTripRow(activeToken, workspace.spreadsheetId, record);

        setActiveTrip(null);
        saveActiveTripDraft(null);
        const updatedTrips = await fetchTrips(activeToken, workspace.spreadsheetId);
        setTrips(updatedTrips);
        markSyncedNow();
        setPendingMutation(null);
        setToast({
          type: 'success',
          message: `Trajet enregistré (+${distanceKm.toLocaleString('fr-FR')} km) dans Drive et Sheets.`,
        });
      } else if (pendingMutation.kind === 'create-mission') {
        const newId = `MIS-${Date.now()}`;
        const createdAt = new Date().toLocaleDateString('fr-FR');
        await appendMission(activeToken, workspace.spreadsheetId, {
          id: newId,
          name: pendingMutation.draft.name,
          client: pendingMutation.draft.client,
          address: pendingMutation.draft.address,
          placeId: pendingMutation.draft.placeId,
          createdAt,
        });
        const updatedMissions = await fetchMissions(activeToken, workspace.spreadsheetId);
        setMissions(updatedMissions);
        setSelectedMissionId(newId);
        setMissionModalOpen(false);
        setEditingMission(null);
        setPendingMutation(null);
        setToast({
          type: 'success',
          message: `Site « ${pendingMutation.draft.name} » ajouté à votre Google Sheet.`,
        });
      } else if (pendingMutation.kind === 'update-mission') {
        const { draft } = pendingMutation;
        if (!draft.id || !draft.rowNumber) {
          throw new Error('Ligne du site introuvable.');
        }
        await updateMissionRow(activeToken, workspace.spreadsheetId, {
          id: draft.id,
          name: draft.name,
          client: draft.client,
          address: draft.address,
          placeId: draft.placeId,
          createdAt: draft.createdAt || new Date().toLocaleDateString('fr-FR'),
          rowNumber: draft.rowNumber,
        });
        const updatedMissions = await fetchMissions(activeToken, workspace.spreadsheetId);
        setMissions(updatedMissions);
        setMissionModalOpen(false);
        setEditingMission(null);
        setPendingMutation(null);
        setToast({
          type: 'success',
          message: `Site « ${draft.name} » mis à jour.`,
        });
      } else if (pendingMutation.kind === 'delete-mission') {
        const { mission } = pendingMutation;
        if (!mission.rowNumber) {
          throw new Error('Ligne du site introuvable.');
        }
        await deleteMissionRow(
          activeToken,
          workspace.spreadsheetId,
          workspace.missionsSheetId,
          mission.rowNumber
        );
        const updatedMissions = await fetchMissions(activeToken, workspace.spreadsheetId);
        setMissions(updatedMissions);
        if (selectedMissionId === mission.id) {
          setSelectedMissionId(null);
        }
        setPendingMutation(null);
        setToast({
          type: 'success',
          message: `Site « ${mission.name} » supprimé de la Google Sheet.`,
        });
      } else if (pendingMutation.kind === 'update-trip') {
        await updateTripRow(activeToken, workspace.spreadsheetId, pendingMutation.trip);
        const updatedTrips = await fetchTrips(activeToken, workspace.spreadsheetId);
        setTrips(updatedTrips);
        markSyncedNow();
        setPendingMutation(null);
        setEditingTrip(null);
        setToast({
          type: 'success',
          message: 'Trajet mis à jour dans votre Google Sheet.',
        });
      } else if (pendingMutation.kind === 'delete-trip') {
        const { trip } = pendingMutation;
        await deleteTripRow(
          activeToken,
          workspace.spreadsheetId,
          workspace.trajetsSheetId,
          trip
        );
        const updatedTrips = await fetchTrips(activeToken, workspace.spreadsheetId);
        setTrips(updatedTrips);
        markSyncedNow();
        setPendingMutation(null);
        setToast({
          type: 'success',
          message: 'Trajet supprimé de votre Google Sheet. Les photos Drive sont conservées.',
        });
      }
    } catch (err: unknown) {
      if (err instanceof WorkspaceAuthError) {
        setPendingMutation(null);
        handleAuthExpired();
        return;
      }
      setToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erreur lors de la synchronisation.',
      });
    } finally {
      setIsMutating(false);
    }
  };

  const missionStats = useMemo(
    () => computeMissionStats(missions, trips),
    [missions, trips]
  );
  const lastKnownKm = useMemo(() => getLatestOdometerKm(trips), [trips]);

  // Verrou d'accès : écran de code avant toute autre vue
  if (!unlocked) {
    return <AccessGate onUnlock={() => setUnlocked(true)} />;
  }

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
        <p className="text-sm font-medium text-slate-600">Vérification de votre session...</p>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <SignedOutLanding
        onSignIn={() => void handleLogin()}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  const getConfirmModalConfig = () => {
    if (!pendingMutation) return null;
    if (pendingMutation.kind === 'save-trip') {
      const { activeTrip: t, arrivalPhoto, options } = pendingMutation;
      const baseDist = Math.max(0, arrivalPhoto.kilometers - t.startKm);
      const finalDist = options.isRoundTrip ? baseDist * 2 : baseDist;
      const hasStartPhoto = Boolean(t.startPhotoDataUrl);
      return {
        title: 'Enregistrer le trajet ?',
        description: hasStartPhoto
          ? 'Les deux photos du compteur seront ajoutées dans votre dossier Google Drive « Suivi Kilométrage » et une ligne sera ajoutée dans l’onglet Trajets de votre Google Sheet.'
          : 'La photo d’arrivée sera ajoutée dans votre dossier Google Drive « Suivi Kilométrage » et une ligne sera ajoutée dans l’onglet Trajets de votre Google Sheet.',
        details: [
          {
            label: 'Site',
            value: t.mission
              ? options.isRoundTrip
                ? `${t.mission.name} (Aller-Retour)`
                : t.mission.name
              : 'À affecter',
          },
          { label: 'Départ', value: `${t.startKm.toLocaleString('fr-FR')} km` },
          { label: 'Arrivée', value: `${arrivalPhoto.kilometers.toLocaleString('fr-FR')} km` },
          {
            label: options.isRoundTrip ? 'Distance (×2)' : 'Distance calculée',
            value: `${finalDist.toLocaleString('fr-FR')} km`,
          },
          ...(options.notes ? [{ label: 'Notes', value: options.notes }] : []),
        ],
        confirmLabel: 'Enregistrer dans Drive & Sheets',
        destructive: false,
      };
    }
    if (pendingMutation.kind === 'create-mission') {
      return {
        title: 'Ajouter ce site ?',
        description:
          "Ce site sera enregistré dans l'onglet technique « Missions » de votre Google Sheet pour pouvoir être réutilisé à chaque trajet.",
        details: [
          { label: 'Site', value: pendingMutation.draft.name },
          { label: 'Client', value: pendingMutation.draft.client },
          { label: 'Adresse', value: pendingMutation.draft.address },
        ],
        confirmLabel: 'Ajouter à la Sheet',
        destructive: false,
      };
    }
    if (pendingMutation.kind === 'update-mission') {
      return {
        title: 'Mettre à jour ce site ?',
        description:
          "Les informations de ce site seront modifiées dans l'onglet technique « Missions » de votre Google Sheet.",
        details: [
          { label: 'Site', value: pendingMutation.draft.name },
          { label: 'Client', value: pendingMutation.draft.client },
          { label: 'Adresse', value: pendingMutation.draft.address },
        ],
        confirmLabel: 'Enregistrer',
        destructive: false,
      };
    }
    if (pendingMutation.kind === 'delete-mission') {
      return {
        title: 'Supprimer ce site ?',
        description:
          "La ligne correspondante sera supprimée de l'onglet Missions de votre Google Sheet. Les trajets passés dans l'onglet Trajets ne sont pas modifiés.",
        details: [
          { label: 'Site', value: pendingMutation.mission.name },
          { label: 'Client', value: pendingMutation.mission.client },
        ],
        confirmLabel: 'Supprimer',
        destructive: true,
      };
    }
    if (pendingMutation.kind === 'update-trip') {
      return {
        title: 'Enregistrer les modifications ?',
        description:
          'Les informations et le commentaire de ce trajet seront mis à jour dans votre Google Sheet. Les photos existantes sont conservées.',
        details: [
          { label: 'Site', value: pendingMutation.trip.missionName },
          { label: 'Distance', value: `${pendingMutation.trip.distanceKm.toLocaleString('fr-FR')} km` },
          ...(pendingMutation.trip.notes
            ? [{ label: 'Commentaire', value: pendingMutation.trip.notes }]
            : []),
        ],
        confirmLabel: 'Enregistrer',
        destructive: false,
      };
    }
    if (pendingMutation.kind === 'delete-trip') {
      return {
        title: 'Supprimer ce trajet ?',
        description:
          'La ligne du trajet sera supprimée de Google Sheets. Les photos déjà archivées dans Google Drive seront conservées.',
        details: [
          { label: 'Site', value: pendingMutation.trip.missionName },
          { label: 'Date', value: pendingMutation.trip.date },
          { label: 'Distance', value: `${pendingMutation.trip.distanceKm.toLocaleString('fr-FR')} km` },
        ],
        confirmLabel: 'Supprimer le trajet',
        destructive: true,
      };
    }
    return {
      title: 'Annuler le trajet en cours ?',
      description:
        'La photo de départ et le kilométrage en attente seront effacés. Rien n’a encore été écrit dans Google Drive ou Google Sheets.',
      details: activeTrip
        ? [{ label: 'Site', value: activeTrip.mission?.name || 'À affecter' }]
        : undefined,
      confirmLabel: 'Annuler le trajet',
      destructive: true,
    };
  };

  const confirmConfig = getConfirmModalConfig();

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 flex flex-col">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
        <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('trip')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Carnet Km
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('missions')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                activeTab === 'missions'
                  ? 'text-blue-700 font-semibold underline underline-offset-8 decoration-2'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sites
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('trip')}
              className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-xl transition-colors ${
                activeTab === 'trip'
                  ? 'bg-blue-700 text-white font-semibold shadow-sm'
                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
              }`}
            >
              Démarrer
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                activeTab === 'history'
                  ? 'text-blue-700 font-semibold underline underline-offset-8 decoration-2'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Trajets
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {user?.email && (
              <span
                title={`Connecté avec ${user.email}`}
                className="hidden sm:inline text-xs text-slate-500 max-w-[180px] truncate"
              >
                {user.email}
              </span>
            )}
            <button
              type="button"
              onClick={() => void refreshAllData()}
              disabled={isLoadingData || !workspace}
              title="Synchroniser avec Google Drive & Sheets"
              aria-label="Synchroniser avec Google Drive et Sheets"
              className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-slate-600 ${isLoadingData ? 'animate-spin' : ''}`}
              />
              <span className="hidden md:inline">Sync</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title={user?.email || 'Déconnexion'}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-500" />
              <span>Déconnexion</span>
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10">
          {toast && (
            <div
              role="status"
              className={`mb-4 rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium flex items-center gap-2.5 ${
                toast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toast.message}</span>
            </div>
          )}

          {isInitializingWorkspace ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-blue-700 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                Préparation de votre espace Google Drive et Google Sheets...
              </p>
              <p className="text-xs text-slate-500">
                Recherche ou création automatique du dossier « Suivi Kilométrage » et des onglets Trajets / Missions.
              </p>
            </div>
          ) : workspaceError ? (
            <div className="bg-white border border-red-200 rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm font-semibold text-red-800">{workspaceError}</p>
              <button
                type="button"
                onClick={() => {
                  if (token) void loadWorkspaceData(token);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Réessayer</span>
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'trip' && (
                <TripFlowView
                  missions={missions}
                  missionStats={missionStats}
                  lastKnownKm={lastKnownKm}
                  selectedMissionId={selectedMissionId}
                  onSelectMissionId={setSelectedMissionId}
                  activeTrip={activeTrip}
                  onStartTrip={handleStartTrip}
                  onAssignMissionToActiveTrip={handleAssignMissionToActiveTrip}
                  onCancelActiveTrip={() =>
                    setPendingMutation({ kind: 'cancel-active-trip' })
                  }
                  onRequestSaveCompletedTrip={(draft, arrivalPhoto, options) =>
                    setPendingMutation({
                      kind: 'save-trip',
                      activeTrip: draft,
                      arrivalPhoto,
                      options,
                    })
                  }
                  onOpenNewMission={() => {
                    setEditingMission(null);
                    setMissionModalOpen(true);
                  }}
                  isLoadingMissions={isLoadingData}
                />
              )}

              {activeTab === 'missions' && (
                <MissionsView
                  missions={missions}
                  missionStats={missionStats}
                  isLoading={isLoadingData}
                  onAddMission={() => {
                    setEditingMission(null);
                    setMissionModalOpen(true);
                  }}
                  onEditMission={(mission) => {
                    setEditingMission(mission);
                    setMissionModalOpen(true);
                  }}
                  onDeleteMission={(mission) =>
                    setPendingMutation({ kind: 'delete-mission', mission })
                  }
                  onStartTripWithMission={(mission) => {
                    setSelectedMissionId(mission.id);
                    setActiveTab('trip');
                  }}
                  onViewTripsWithMission={(mission) => {
                    setHistorySearchQuery(`${mission.name} ${mission.client}`.trim());
                    setActiveTab('history');
                  }}
                />
              )}

              {activeTab === 'history' && (
                <HistoryView
                  trips={trips}
                  missions={missions}
                  initialSearchQuery={historySearchQuery}
                  isLoading={isLoadingData}
                  workspace={workspace}
                  userEmail={user?.email}
                  lastSyncedAt={lastSyncedAt}
                  onRefresh={() => void refreshAllData()}
                  onEditTrip={(trip) => {
                    setEditingTrip(trip);
                    setTripModalOpen(true);
                  }}
                  onDeleteTrip={(trip) => setPendingMutation({ kind: 'delete-trip', trip })}
                  onAssignTrip={handleAssignTripToMission}
                  onSwitchSpreadsheet={(sheetIdOrUrl) =>
                    void handleSwitchSpreadsheet(sheetIdOrUrl)
                  }
                  onRepeatTrip={(trip) => {
                    const cleanName = trip.missionName
                      .replace(/\s*\(Aller-Retour\)$/i, '')
                      .trim()
                      .toLowerCase();
                    const matchedMission = missions.find(
                      (m) => m.name.trim().toLowerCase() === cleanName
                    );
                    if (matchedMission) {
                      setSelectedMissionId(matchedMission.id);
                      setActiveTab('trip');
                      setToast({
                        type: 'success',
                        message: `Site « ${matchedMission.name} » prêt pour un nouveau trajet.`,
                      });
                    } else {
                      setActiveTab('missions');
                      setToast({
                        type: 'error',
                        message: `Le site « ${trip.missionName} » n'est plus dans votre liste. Créez-le ou choisissez-en un autre.`,
                      });
                    }
                  }}
                />
              )}
            </>
          )}
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Navigation principale"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3 h-16 pb-safe"
        >
          <button
            type="button"
            onClick={() => setActiveTab('missions')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
              activeTab === 'missions' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <ClipboardList className="w-5 h-5" />
            <span className="text-[11px] font-semibold mt-0.5">Sites</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('trip')}
            className={`m-1 flex flex-col items-center justify-center min-h-[44px] rounded-xl transition-colors ${
              activeTab === 'trip'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-blue-700 hover:bg-blue-50'
            }`}
          >
            <Navigation className="w-5 h-5" />
            <span className="text-[11px] font-semibold mt-0.5">Démarrer</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
              activeTab === 'history' ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <History className="w-5 h-5" />
            <span className="text-[11px] font-semibold mt-0.5">Trajets</span>
          </button>
        </nav>

        <MissionSheetModal
          open={missionModalOpen}
          editingMission={editingMission}
          onClose={() => {
            setMissionModalOpen(false);
            setEditingMission(null);
          }}
          onSubmitDraft={(draft) => {
            setPendingMutation({
              kind: draft.id ? 'update-mission' : 'create-mission',
              draft,
            });
          }}
        />

        <TripEditModal
          open={tripModalOpen}
          trip={editingTrip}
          missions={missions}
          onClose={() => {
            if (!isMutating) {
              setTripModalOpen(false);
              setEditingTrip(null);
            }
          }}
          onSubmit={(trip) => {
            setTripModalOpen(false);
            setPendingMutation({ kind: 'update-trip', trip });
          }}
        />

        {confirmConfig && (
          <ConfirmModal
            open={true}
            title={confirmConfig.title}
            description={confirmConfig.description}
            details={confirmConfig.details}
            confirmLabel={confirmConfig.confirmLabel}
            destructive={confirmConfig.destructive}
            isLoading={isMutating}
            onConfirm={() => void executePendingMutation()}
            onCancel={() => {
              if (!isMutating) setPendingMutation(null);
            }}
          />
        )}
      </div>
  );
}
