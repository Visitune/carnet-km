import React, { useMemo, useState } from 'react';
import { ChevronRight, Navigation, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { normalizeText } from '../lib/tripStats';
import type { MissionUsageStats } from '../lib/tripStats';
import type { Mission } from '../types';

export interface MissionRowProps {
  mission: Mission;
  stats?: MissionUsageStats;
  selected?: boolean;
  onSelect?: (mission: Mission) => void;
  onStart?: (mission: Mission) => void;
  onEdit?: (mission: Mission) => void;
  onDelete?: (mission: Mission) => void;
  showStats?: boolean;
}

export const MissionRow: React.FC<MissionRowProps> = ({
  mission,
  stats,
  selected = false,
  onSelect,
  onStart,
  onEdit,
  onDelete,
  showStats = false,
}) => {
  const hasActions = Boolean(onStart || onEdit || onDelete);

  return (
    <div
      className={`flex items-start gap-2 py-2.5 px-2.5 rounded-xl transition-colors ${
        selected ? 'bg-blue-50 ring-1 ring-blue-600' : 'hover:bg-slate-50'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect?.(mission)}
        disabled={!onSelect}
        className={`flex-1 min-w-0 text-left min-h-[44px] ${
          onSelect ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        <p className="text-sm font-bold text-slate-900 truncate">{mission.name}</p>
        <p className="text-xs text-slate-600 mt-0.5 truncate">
          <span className="font-semibold">{mission.client || 'Client non renseigné'}</span>
          {mission.address && (
            <>
              <span aria-hidden="true"> · </span>
              <span>{mission.address}</span>
            </>
          )}
        </p>
        {showStats && stats && stats.tripCount > 0 && (
          <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-1 truncate">
            {stats.currentMonthTripCount > 0 && (
              <>
                {stats.currentMonthTripCount}{' '}
                {stats.currentMonthTripCount > 1 ? 'trajets' : 'trajet'} ce mois
                <span aria-hidden="true"> · </span>
                <span className="text-blue-700 font-semibold">
                  {stats.currentMonthKm.toLocaleString('fr-FR')} km ce mois
                </span>
                <span aria-hidden="true"> · </span>
              </>
            )}
            {stats.tripCount} {stats.tripCount > 1 ? 'trajets' : 'trajet'} au total ·{' '}
            {stats.totalKm.toLocaleString('fr-FR')} km au total
          </p>
        )}
      </button>

      {!hasActions && onSelect && (
        <ChevronRight
          aria-hidden="true"
          className={`w-4 h-4 mt-3 shrink-0 ${selected ? 'text-blue-700' : 'text-slate-300'}`}
        />
      )}

      {hasActions && (
        <div className="flex items-center gap-1 shrink-0">
          {onStart && (
            <button
              type="button"
              onClick={() => onStart(mission)}
              title="Démarrer un trajet"
              aria-label={`Démarrer un trajet vers ${mission.name}`}
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Trajet</span>
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(mission)}
              aria-label={`Modifier ${mission.name}`}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <Pencil className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(mission)}
              aria-label={`Supprimer ${mission.name}`}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

interface MissionPickerProps {
  missions: Mission[];
  missionStats: Record<string, MissionUsageStats>;
  selectedMissionId: string | null;
  onSelectMissionId: (id: string) => void;
  onOpenNewMission: () => void;
  isLoadingMissions: boolean;
}

export const MissionPicker: React.FC<MissionPickerProps> = ({
  missions,
  missionStats,
  selectedMissionId,
  onSelectMissionId,
  onOpenNewMission,
  isLoadingMissions,
}) => {
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);

  const sortedMissions = useMemo(() => {
    const query = normalizeText(search.trim());
    const list = query
      ? missions.filter((mission) =>
          normalizeText(
            `${mission.name} ${mission.client} ${mission.address} ${mission.placeId}`
          ).includes(query)
        )
      : [...missions];

    return list.sort((a, b) => {
      const aStats = missionStats[a.id];
      const bStats = missionStats[b.id];
      const lastTripDiff = (bStats?.lastTripTimestamp || 0) - (aStats?.lastTripTimestamp || 0);
      if (lastTripDiff !== 0) return lastTripDiff;
      return a.name.localeCompare(b.name, 'fr');
    });
  }, [missions, missionStats, search]);

  const visibleMissions = useMemo(() => {
    const query = search.trim();
    if (showAll || query) return sortedMissions;

    const selected = sortedMissions.find((mission) => mission.id === selectedMissionId);
    return [selected, ...sortedMissions]
      .filter((mission): mission is Mission => Boolean(mission))
      .filter((mission, index, list) => list.findIndex((item) => item.id === mission.id) === index)
      .slice(0, 6);
  }, [search, selectedMissionId, showAll, sortedMissions]);

  const isShowingSubset = !showAll && !search.trim() && sortedMissions.length > visibleMissions.length;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">Choisir un site</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isShowingSubset
              ? 'Vos derniers sites visités sont affichés en premier.'
              : `${sortedMissions.length} site${sortedMissions.length > 1 ? 's' : ''} disponible${sortedMissions.length > 1 ? 's' : ''}.`}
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

      {missions.length > 0 && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher un site, un client ou une ville…"
            aria-label="Rechercher un site, un client ou une ville"
            autoComplete="off"
            enterKeyHint="search"
            className="w-full min-h-[46px] pl-10 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
          />
        </div>
      )}

      {isLoadingMissions ? (
        <div className="space-y-2.5">
          <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
        </div>
      ) : sortedMissions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700">
            {missions.length === 0
              ? 'Aucun site enregistré pour le moment.'
              : 'Aucun site ne correspond à votre recherche.'}
          </p>
          <button
            type="button"
            onClick={onOpenNewMission}
            className="min-h-[44px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Créer un site</span>
          </button>
        </div>
      ) : (
        <>
          <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto -mx-2 px-2">
            {visibleMissions.map((mission) => (
              <MissionRow
                key={mission.id}
                mission={mission}
                stats={missionStats[mission.id]}
                selected={mission.id === selectedMissionId}
                onSelect={(item) => onSelectMissionId(item.id)}
              />
            ))}
          </div>
          {sortedMissions.length > 6 && !search.trim() && (
            <button
              type="button"
              onClick={() => setShowAll((value) => !value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
            >
              {showAll ? 'Afficher seulement les récents' : `Voir tous les sites (${sortedMissions.length})`}
            </button>
          )}
        </>
      )}
    </div>
  );
};
