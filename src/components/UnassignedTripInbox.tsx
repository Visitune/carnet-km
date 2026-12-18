import React, { useMemo, useState } from 'react';
import { ArrowRight, MapPin, Sparkles } from 'lucide-react';
import { suggestMissionsForTrip, type MissionSuggestion } from '../lib/tripStats';
import type { Mission, TripRecord } from '../types';

interface UnassignedTripInboxProps {
  trips: TripRecord[];
  missions: Mission[];
  allTrips: TripRecord[];
  onAssign: (trip: TripRecord, mission: Mission) => void;
  onEdit: (trip: TripRecord) => void;
}

function reasonLabel(suggestion: MissionSuggestion): string {
  if (suggestion.reason === 'proximity' && typeof suggestion.distanceMeters === 'number') {
    if (suggestion.distanceMeters < 1000) return 'À proximité';
    return `${(suggestion.distanceMeters / 1000).toLocaleString('fr-FR', {
      maximumFractionDigits: 1,
    })} km`;
  }
  if (suggestion.reason === 'day') return 'Déjà utilisé ce jour';
  return 'Site fréquent';
}

function locationLabel(place: string | undefined, lat?: number, lng?: number): string {
  if (place?.trim()) return place;
  if (typeof lat === 'number' && typeof lng === 'number') {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }
  return 'Lieu non renseigné';
}

export const UnassignedTripInbox: React.FC<UnassignedTripInboxProps> = ({
  trips,
  missions,
  allTrips,
  onAssign,
  onEdit,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeTrip = trips[Math.min(activeIndex, Math.max(0, trips.length - 1))] || null;
  const suggestions = useMemo(
    () => (activeTrip ? suggestMissionsForTrip(activeTrip, missions, allTrips) : []),
    [activeTrip, allTrips, missions]
  );

  if (!activeTrip) return null;

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <p className="text-sm font-bold text-amber-950">Affecter un site en quelques secondes</p>
          </div>
          <p className="mt-1 text-xs text-amber-800">
            Trajet {activeIndex + 1} sur {trips.length} · {activeTrip.date}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-amber-200 bg-white/70 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700">Départ</p>
              <p className="mt-0.5 truncate text-xs text-slate-800">
                {locationLabel(activeTrip.startPlace, activeTrip.startLat, activeTrip.startLng)}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-white/70 px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-amber-700">Arrivée</p>
              <p className="mt-0.5 truncate text-xs text-slate-800">
                {locationLabel(activeTrip.endPlace, activeTrip.endLat, activeTrip.endLng)}
              </p>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="font-mono text-sm font-bold tabular-nums text-blue-700">
            +{activeTrip.distanceKm.toLocaleString('fr-FR')} km
          </span>
          <button
            type="button"
            onClick={() => onEdit(activeTrip)}
            className="min-h-[40px] rounded-xl border border-amber-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-amber-100"
          >
            Modifier
          </button>
        </div>
      </div>

      <div className="mt-4 border-t border-amber-200 pt-4">
        <p className="text-xs font-bold text-amber-950">Suggestions</p>
        {suggestions.length > 0 ? (
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion.mission.id}
                type="button"
                onClick={() => onAssign(activeTrip, suggestion.mission)}
                className="min-h-[62px] rounded-xl border border-amber-200 bg-white px-3 py-2 text-left transition-colors hover:border-blue-300 hover:bg-blue-50"
              >
                <span className="block truncate text-xs font-bold text-slate-900">
                  {suggestion.mission.name}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-slate-600">
                  {suggestion.mission.client || 'Client non renseigné'}
                </span>
                <span className="mt-1 block text-[10px] font-semibold text-blue-700">
                  {reasonLabel(suggestion)}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-xs text-amber-800">
            Aucune suggestion fiable. Utilisez « Modifier » pour rechercher le bon site.
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-[11px] text-amber-800">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            Les positions sont celles capturées avec les photos.
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((value) => Math.max(0, value - 1))}
              className="min-h-[38px] rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-40"
            >
              Précédent
            </button>
            <button
              type="button"
              disabled={activeIndex >= trips.length - 1}
              onClick={() => setActiveIndex((value) => Math.min(trips.length - 1, value + 1))}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-amber-900 px-3 text-xs font-semibold text-white disabled:opacity-40"
            >
              Suivant
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
