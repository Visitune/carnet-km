import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { AddressAutocompleteMap } from './AddressAutocompleteMap';
import type { MissionUsageStats } from '../lib/tripStats';
import type { Mission } from '../types';

interface MissionsViewProps {
  missions: Mission[];
  missionStats: Record<string, MissionUsageStats>;
  isLoading: boolean;
  onAddMission: () => void;
  onEditMission: (mission: Mission) => void;
  onDeleteMission: (mission: Mission) => void;
  onStartTripWithMission: (mission: Mission) => void;
}

export const MissionsView: React.FC<MissionsViewProps> = ({
  missions,
  missionStats,
  isLoading,
  onAddMission,
  onEditMission,
  onDeleteMission,
  onStartTripWithMission,
}) => {
  const [search, setSearch] = useState('');
  const [previewMissionId, setPreviewMissionId] = useState<string | null>(null);

  const sortedAndFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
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
  }, [missions, missionStats, search]);

  const previewMission = useMemo(
    () =>
      sortedAndFiltered.find((m) => m.id === previewMissionId) ||
      sortedAndFiltered[0] ||
      null,
    [sortedAndFiltered, previewMissionId]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Missions enregistrées</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Vos lieux habituels, prêts à relancer en un geste.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddMission}
          className="min-h-[48px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nouvelle mission</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
        <div className="lg:col-span-7 min-w-0 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrer par nom, client ou adresse..."
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>

          {isLoading ? (
            <div className="space-y-2.5">
              <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
              <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
            </div>
          ) : sortedAndFiltered.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">
                {missions.length === 0
                  ? 'Aucune mission pour le moment.'
                  : 'Aucun résultat pour cette recherche.'}
              </p>
              <p className="text-xs text-slate-500">
                Ajoutez vos clients réguliers avec leur adresse pour démarrer un trajet en un geste.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {sortedAndFiltered.map((mission) => {
                const isActive = previewMission?.id === mission.id;
                const stats = missionStats[mission.id];
                return (
                  <div
                    key={mission.id}
                    className={`py-3.5 px-2.5 rounded-xl transition-colors ${
                      isActive ? 'bg-slate-50' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setPreviewMissionId(mission.id)}
                        className="flex-1 min-w-0 text-left min-h-[44px]"
                      >
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {mission.name}
                        </p>
                        <p className="text-xs font-semibold text-slate-600 mt-0.5 truncate">
                          {mission.client}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {mission.address}
                        </p>
                        {stats && stats.tripCount > 0 && (
                          <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                            {stats.tripCount} {stats.tripCount > 1 ? 'trajets' : 'trajet'}
                            <span aria-hidden="true"> · </span>
                            {stats.totalKm.toLocaleString('fr-FR')} km au total
                            {stats.currentMonthKm > 0 && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="text-blue-700 font-semibold">
                                  {stats.currentMonthKm.toLocaleString('fr-FR')} km ce mois
                                </span>
                              </>
                            )}
                          </p>
                        )}
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onStartTripWithMission(mission)}
                          title="Démarrer un trajet"
                          className="min-h-[44px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>Trajet</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditMission(mission)}
                          aria-label={`Modifier ${mission.name}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMission(mission)}
                          aria-label={`Supprimer ${mission.name}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 min-w-0 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
          {previewMission ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500">Aperçu carte</p>
                  <h3 className="text-base font-bold text-slate-900 truncate mt-0.5">
                    {previewMission.name}
                  </h3>
                  <p className="text-xs font-semibold text-slate-600 mt-0.5">
                    {previewMission.client}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {previewMission.address}
                  </p>
                </div>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    previewMission.address
                  )}${
                    previewMission.placeId
                      ? `&query_place_id=${encodeURIComponent(previewMission.placeId)}`
                      : ''
                  }`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                >
                  <MapPin className="w-3.5 h-3.5 text-blue-700" />
                  <span>Maps</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </a>
              </div>

              <AddressAutocompleteMap
                initialAddress={previewMission.address}
                initialPlaceId={previewMission.placeId}
                onSelectAddress={() => {}}
                readOnlyMap={true}
              />
            </>
          ) : (
            <div className="py-10 text-center text-xs text-slate-500">
              Sélectionnez une mission pour afficher sa localisation sur la carte.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
