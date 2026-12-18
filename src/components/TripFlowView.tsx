import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  MapPin,
  Plus,
  Repeat,
  Search,
  Trash2,
} from 'lucide-react';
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
  onStartTrip: (mission: Mission, startPhoto: CapturedOdometerPhoto) => void;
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
  onCancelActiveTrip,
  onRequestSaveCompletedTrip,
  onOpenNewMission,
  isLoadingMissions,
}) => {
  const [missionSearch, setMissionSearch] = useState('');
  const [arrivalCaptured, setArrivalCaptured] = useState<CapturedOdometerPhoto | null>(null);
  const [isRoundTrip, setIsRoundTrip] = useState(false);
  const [tripNotes, setTripNotes] = useState('');

  const selectedMission = useMemo(
    () => missions.find((m) => m.id === selectedMissionId) || null,
    [missions, selectedMissionId]
  );

  const sortedAndFilteredMissions = useMemo(() => {
    const q = missionSearch.trim().toLowerCase();
    const list = q
      ? missions.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.client.toLowerCase().includes(q) ||
            m.address.toLowerCase().includes(q)
        )
      : [...missions];

    return list.sort((a, b) => {
      const sa = missionStats[a.id];
      const sb = missionStats[b.id];
      const tsDiff = (sb?.lastTripTimestamp || 0) - (sa?.lastTripTimestamp || 0);
      if (tsDiff !== 0) return tsDiff;
      return a.name.localeCompare(b.name, 'fr');
    });
  }, [missions, missionStats, missionSearch]);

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
                {activeTrip.mission.name}
              </h2>
              <p className="text-xs font-semibold text-slate-600 mt-1 truncate">
                {activeTrip.mission.client}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {activeTrip.mission.address}
              </p>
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
          </div>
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

  // No active trip -> Choose mission + start odometer photo
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
      <div className="lg:col-span-6 min-w-0 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">1. Choisir une mission</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Vos missions récentes s&apos;affichent en premier.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewMission}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle</span>
          </button>
        </div>

        {missions.length > 1 && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={missionSearch}
              onChange={(e) => setMissionSearch(e.target.value)}
              placeholder="Rechercher une mission, un client, une ville..."
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>
        )}

        {isLoadingMissions ? (
          <div className="space-y-2.5">
            <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
          </div>
        ) : sortedAndFilteredMissions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              {missions.length === 0
                ? 'Aucune mission enregistrée pour le moment.'
                : 'Aucune mission ne correspond à votre recherche.'}
            </p>
            <button
              type="button"
              onClick={onOpenNewMission}
              className="min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Créer ma première mission</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto -mx-2 px-2">
            {sortedAndFilteredMissions.map((mission) => {
              const isSelected = mission.id === selectedMissionId;
              const stats = missionStats[mission.id];
              return (
                <button
                  key={mission.id}
                  type="button"
                  onClick={() => onSelectMissionId(mission.id)}
                  className={`w-full min-h-[60px] py-3 px-3 rounded-xl text-left flex items-center justify-between gap-3 transition-colors ${
                    isSelected
                      ? 'bg-blue-50 text-slate-900 ring-1 ring-blue-600'
                      : 'hover:bg-slate-50 text-slate-900'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{mission.name}</p>
                    <p className="text-xs font-semibold text-slate-600 truncate mt-0.5">
                      {mission.client}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {mission.address}
                    </p>
                    {stats && stats.tripCount > 0 && (
                      <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                        {stats.tripCount} {stats.tripCount > 1 ? 'trajets' : 'trajet'}
                        {` · ${stats.totalKm.toLocaleString('fr-FR')} km au total`}
                        {stats.currentMonthKm > 0
                          ? ` · ${stats.currentMonthKm.toLocaleString('fr-FR')} km ce mois`
                          : ''}
                      </p>
                    )}
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 shrink-0 ${
                      isSelected ? 'text-blue-700' : 'text-slate-300'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="lg:col-span-6 min-w-0 space-y-4">
        {selectedMission ? (
          <>
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-blue-700">Mission sélectionnée</p>
                <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                  {selectedMission.name}
                </p>
                <p className="text-xs font-semibold text-slate-600 truncate">
                  {selectedMission.client}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {selectedMission.address}
                </p>
              </div>
              <a
                href={buildMapsDirectionsUrl(selectedMission.address, selectedMission.placeId)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
              >
                <MapPin className="w-3.5 h-3.5 text-blue-700" />
                <span>Maps</span>
              </a>
            </div>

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
          </>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              2. Photo compteur au départ
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Sélectionnez ou créez d&apos;abord une mission à gauche pour photographier votre compteur de départ.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
