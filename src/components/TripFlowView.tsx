import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Repeat,
  Trash2,
} from 'lucide-react';
import { MissionPicker } from './MissionPicker';
import { OdometerCaptureStep } from './OdometerCaptureStep';
import type { MissionUsageStats } from '../lib/tripStats';
import type { ActiveTripDraft, CapturedOdometerPhoto, Mission } from '../types';

export interface CompletedTripOptions {
  isRoundTrip: boolean;
  notes: string;
}

interface TripFlowViewProps {
  missions: Mission[];
  missionStats: Record<string, MissionUsageStats>;
  lastKnownKm?: number;
  selectedMissionId: string | null;
  onSelectMissionId: (id: string) => void;
  activeTrip: ActiveTripDraft | null;
  onStartTrip: (mission: Mission | null, startPhoto: CapturedOdometerPhoto) => void;
  onAssignMissionToActiveTrip: (mission: Mission | null) => void;
  onCancelActiveTrip: () => void;
  onRequestSaveCompletedTrip: (
    activeTrip: ActiveTripDraft,
    arrivalPhoto: CapturedOdometerPhoto,
    options: CompletedTripOptions
  ) => void;
  onOpenNewMission: () => void;
  isLoadingMissions: boolean;
}

function buildMapsDirectionsUrl(address: string, placeId: string): string {
  const params = new URLSearchParams({
    api: '1',
    destination: address,
  });
  if (placeId) {
    params.set('destination_place_id', placeId);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export const TripFlowView: React.FC<TripFlowViewProps> = ({
  missions,
  missionStats,
  lastKnownKm,
  selectedMissionId,
  onSelectMissionId,
  activeTrip,
  onStartTrip,
  onAssignMissionToActiveTrip,
  onCancelActiveTrip,
  onRequestSaveCompletedTrip,
  onOpenNewMission,
  isLoadingMissions,
}) => {
  const [arrivalCaptured, setArrivalCaptured] = useState<CapturedOdometerPhoto | null>(null);
  const [isRoundTrip, setIsRoundTrip] = useState(false);
  const [tripNotes, setTripNotes] = useState('');
  const capturePanelRef = useRef<HTMLDivElement>(null);

  const selectedMission = useMemo(
    () => missions.find((m) => m.id === selectedMissionId) || null,
    [missions, selectedMissionId]
  );

  useEffect(() => {
    if (!selectedMissionId || activeTrip || typeof window === 'undefined') return;
    if (!window.matchMedia('(max-width: 1023px)').matches) return;
    requestAnimationFrame(() => {
      capturePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [activeTrip, selectedMissionId]);

  // Active trip in progress -> Arrival flow
  if (activeTrip) {
    const baseDistance = arrivalCaptured
      ? Math.max(0, arrivalCaptured.kilometers - activeTrip.startKm)
      : null;
    const finalDistance =
      baseDistance !== null ? (isRoundTrip ? baseDistance * 2 : baseDistance) : null;

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
        <div className="lg:col-span-5 min-w-0 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-blue-700">
                Trajet en cours sur cet appareil (synchronisé à l&apos;arrivée)
              </p>
              <h2 className="text-xl font-bold text-slate-900 mt-0.5">
                {activeTrip.mission?.name || 'Site à affecter'}
              </h2>
              {activeTrip.mission ? (
                <>
                  <p className="text-xs font-semibold text-slate-600 mt-1 truncate">
                    {activeTrip.mission.client}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {activeTrip.mission.address}
                  </p>
                </>
              ) : (
                <p className="text-[11px] text-amber-700 mt-1">
                  Le site pourra être affecté après la photo d&apos;arrivée.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onCancelActiveTrip}
              aria-label="Annuler le trajet en cours"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Kilométrage départ</p>
              <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                {activeTrip.startKm.toLocaleString('fr-FR')} km
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Heure de départ</p>
              <p className="font-mono tabular-nums text-sm font-semibold text-slate-800 mt-1">
                {new Date(activeTrip.startedAt).toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            {activeTrip.startPhotoDataUrl ? (
              <img
                src={activeTrip.startPhotoDataUrl}
                alt="Compteur au départ"
                className="w-20 h-14 object-cover rounded-xl border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-20 h-14 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[10px] text-slate-500 text-center px-1 shrink-0">
                Reprise sans photo
              </div>
            )}
            {activeTrip.mission ? (
              <a
                href={buildMapsDirectionsUrl(
                  activeTrip.mission.address,
                  activeTrip.mission.placeId
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[48px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <MapPin className="w-4 h-4 text-blue-700" />
                <span>Ouvrir dans Maps</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </a>
            ) : (
              <p className="text-[11px] text-slate-500">
                {activeTrip.startPlace || 'Position de départ non disponible'}
              </p>
            )}
          </div>

          {!activeTrip.mission && (
            <div className="border-t border-slate-100 pt-4">
              <MissionPicker
                missions={missions}
                missionStats={missionStats}
                selectedMissionId={selectedMissionId}
                onSelectMissionId={(missionId) => {
                  const mission = missions.find((item) => item.id === missionId) || null;
                  onAssignMissionToActiveTrip(mission);
                }}
                onOpenNewMission={onOpenNewMission}
                isLoadingMissions={isLoadingMissions}
              />
            </div>
          )}
        </div>

        <div className="lg:col-span-7 min-w-0 space-y-4">
          {!arrivalCaptured ? (
            <OdometerCaptureStep
              phase="end"
              minExpectedKm={activeTrip.startKm}
              lastKnownKm={activeTrip.startKm}
              onConfirmReading={(captured) => {
                setArrivalCaptured(captured);
              }}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Arrivée validée — Prêt à enregistrer</span>
                  </p>
                  <h3 className="text-lg font-bold text-slate-900 mt-1">
                    Récapitulatif du trajet
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setArrivalCaptured(null)}
                  className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  Modifier arrivée
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div>
                  <p className="text-xs text-slate-500">Départ</p>
                  <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-slate-900 mt-0.5">
                    {activeTrip.startKm.toLocaleString('fr-FR')} km
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Arrivée</p>
                  <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-slate-900 mt-0.5">
                    {arrivalCaptured.kilometers.toLocaleString('fr-FR')} km
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">
                    {isRoundTrip ? 'Distance (×2)' : 'Distance'}
                  </p>
                  <p className="font-mono tabular-nums text-sm sm:text-base font-bold text-blue-700 mt-0.5">
                    +{finalDistance?.toLocaleString('fr-FR')} km
                  </p>
                </div>
              </div>

              {/* Practical Trip Options: Round-Trip & Notes */}
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setIsRoundTrip((v) => !v)}
                  className={`w-full min-h-[48px] px-4 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                    isRoundTrip
                      ? 'bg-blue-50 border-blue-600 text-slate-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold">
                    <Repeat className={`w-4 h-4 ${isRoundTrip ? 'text-blue-700' : 'text-slate-400'}`} />
                    <span>Compter en Aller-Retour (×2)</span>
                  </span>
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center text-xs font-bold ${
                      isRoundTrip
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {isRoundTrip ? '✓' : ''}
                  </span>
                </button>

                <div>
                  <label
                    htmlFor="trip-notes"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Notes du trajet (optionnel)
                  </label>
                  <textarea
                    id="trip-notes"
                    rows={2}
                    value={tripNotes}
                    onChange={(e) => setTripNotes(e.target.value)}
                    placeholder="Ex : Péage 12 €, Parking, Livraison urgente..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 resize-y focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs text-slate-500 mb-1.5">Photo départ</p>
                  {activeTrip.startPhotoDataUrl ? (
                    <img
                      src={activeTrip.startPhotoDataUrl}
                      alt="Compteur départ"
                      className="w-full h-28 object-cover rounded-xl border border-slate-200"
                    />
                  ) : (
                    <div className="w-full h-28 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-xs text-slate-500 px-3 text-center">
                      Reprise au dernier compteur
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-xs text-slate-500 mb-1.5">Photo arrivée</p>
                  <img
                    src={arrivalCaptured.dataUrl}
                    alt="Compteur arrivée"
                    className="w-full h-28 object-cover rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onRequestSaveCompletedTrip(activeTrip, arrivalCaptured, {
                    isRoundTrip,
                    notes: tripNotes.trim(),
                  });
                }}
                className="w-full min-h-[54px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all"
              >
                <span>Enregistrer dans Drive &amp; Sheets</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // No active trip -> Choose site + start odometer photo
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
      <div ref={capturePanelRef} className="lg:col-span-7 min-w-0 order-first scroll-mt-20">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Départ</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Photographiez le compteur maintenant. Le site peut être affecté plus tard.
            </p>
          </div>
          {selectedMission && (
            <div className="rounded-xl bg-blue-50 border border-blue-100 px-3.5 py-2.5">
              <p className="text-[11px] font-semibold text-blue-700">Site associé (facultatif)</p>
              <p className="text-sm font-bold text-slate-900 truncate">{selectedMission.name}</p>
              <p className="text-[11px] text-slate-600 truncate">
                {selectedMission.client} · {selectedMission.address}
              </p>
            </div>
          )}
          <OdometerCaptureStep
            phase="start"
            lastKnownKm={lastKnownKm}
            onConfirmReading={(captured) => {
              setIsRoundTrip(false);
              setTripNotes('');
              setArrivalCaptured(null);
              onStartTrip(selectedMission, captured);
            }}
          />
        </div>
      </div>

      <div className="lg:col-span-5 min-w-0 order-last">
        <MissionPicker
          missions={missions}
          missionStats={missionStats}
          selectedMissionId={selectedMissionId}
          onSelectMissionId={onSelectMissionId}
          onOpenNewMission={onOpenNewMission}
          isLoadingMissions={isLoadingMissions}
        />
      </div>
    </div>
  );
};
