import React from 'react';
import { Camera, MoreHorizontal, Pencil, RotateCw, Trash2 } from 'lucide-react';
import type { TripRecord } from '../types';

interface TripTableProps {
  trips: TripRecord[];
  kmRateEur: number;
  onRepeatTrip?: (trip: TripRecord) => void;
  onEditTrip?: (trip: TripRecord) => void;
  onDeleteTrip?: (trip: TripRecord) => void;
}

function formatEur(km: number, rate: number): string {
  return `${(km * rate).toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €`;
}

function locationLabel(place: string | undefined, lat?: number, lng?: number): string {
  if (place?.trim()) return place;
  if (typeof lat === 'number' && typeof lng === 'number') {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }
  return 'Lieu non renseigné';
}

const TripActions: React.FC<{
  trip: TripRecord;
  onRepeatTrip?: (trip: TripRecord) => void;
  onEditTrip?: (trip: TripRecord) => void;
  onDeleteTrip?: (trip: TripRecord) => void;
}> = ({ trip, onRepeatTrip, onEditTrip, onDeleteTrip }) => (
  <details className="relative">
    <summary
      aria-label={`Actions pour le trajet du ${trip.date}`}
      className="flex min-h-[40px] min-w-[40px] cursor-pointer list-none items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 [&::-webkit-details-marker]:hidden"
    >
      <MoreHorizontal className="h-4 w-4" />
    </summary>
    <div className="absolute right-0 top-11 z-20 min-w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
      {trip.startPhotoUrl && (
        <a
          href={trip.startPhotoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-[40px] items-center gap-2 rounded-lg px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Camera className="h-3.5 w-3.5" />
          Photo départ
        </a>
      )}
      {trip.endPhotoUrl && (
        <a
          href={trip.endPhotoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-[40px] items-center gap-2 rounded-lg px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Camera className="h-3.5 w-3.5" />
          Photo arrivée
        </a>
      )}
      {onRepeatTrip && (
        <button
          type="button"
          onClick={() => onRepeatTrip(trip)}
          className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-blue-700 hover:bg-blue-50"
        >
          <RotateCw className="h-3.5 w-3.5" />
          Refaire
        </button>
      )}
      {onEditTrip && (
        <button
          type="button"
          onClick={() => onEditTrip(trip)}
          className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Pencil className="h-3.5 w-3.5" />
          Modifier / affecter
        </button>
      )}
      {onDeleteTrip && (
        <button
          type="button"
          onClick={() => onDeleteTrip(trip)}
          className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold text-red-700 hover:bg-red-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Supprimer
        </button>
      )}
    </div>
  </details>
);

export const TripTable: React.FC<TripTableProps> = ({
  trips,
  kmRateEur,
  onRepeatTrip,
  onEditTrip,
  onDeleteTrip,
}) => {
  if (trips.length === 0) return null;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="hidden overflow-x-auto lg:block">
        <table className="min-w-[980px] w-full border-collapse text-left">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Départ</th>
              <th className="px-4 py-3">Arrivée</th>
              <th className="px-4 py-3">Kilomètres</th>
              <th className="px-4 py-3">Site / client</th>
              <th className="px-4 py-3 text-right">Distance</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {trips.map((trip) => (
              <tr key={trip.id} className="align-top hover:bg-slate-50/70">
                <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-slate-800">
                  {trip.date}
                </td>
                <td className="max-w-52 px-4 py-3">
                  <p className="truncate text-xs text-slate-700">
                    {locationLabel(trip.startPlace, trip.startLat, trip.startLng)}
                  </p>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                    {trip.startKm.toLocaleString('fr-FR')} km
                  </p>
                </td>
                <td className="max-w-52 px-4 py-3">
                  <p className="truncate text-xs text-slate-700">
                    {locationLabel(trip.endPlace, trip.endLat, trip.endLng)}
                  </p>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                    {trip.endKm.toLocaleString('fr-FR')} km
                  </p>
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums text-slate-700">
                  {trip.startKm.toLocaleString('fr-FR')} → {trip.endKm.toLocaleString('fr-FR')}
                </td>
                <td className="max-w-48 px-4 py-3">
                  <p className={`truncate text-xs font-semibold ${trip.missionName ? 'text-slate-900' : 'text-amber-700'}`}>
                    {trip.missionName || 'À affecter'}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {trip.client || 'Client non renseigné'}
                  </p>
                  {trip.notes && <p className="mt-1 truncate text-[11px] italic text-slate-500">{trip.notes}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <p className="font-mono text-sm font-bold tabular-nums text-blue-700">
                    +{trip.distanceKm.toLocaleString('fr-FR')} km
                  </p>
                  {kmRateEur > 0 && (
                    <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                      {formatEur(trip.distanceKm, kmRateEur)}
                    </p>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end">
                    <TripActions
                      trip={trip}
                      onRepeatTrip={onRepeatTrip}
                      onEditTrip={onEditTrip}
                      onDeleteTrip={onDeleteTrip}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="divide-y divide-slate-100 lg:hidden">
        {trips.map((trip) => (
          <div key={trip.id} className="flex items-start gap-3 p-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <p className={`truncate text-sm font-bold ${trip.missionName ? 'text-slate-900' : 'text-amber-700'}`}>
                  {trip.missionName || 'À affecter'}
                </p>
                <p className="whitespace-nowrap font-mono text-sm font-bold tabular-nums text-blue-700">
                  +{trip.distanceKm.toLocaleString('fr-FR')} km
                </p>
              </div>
              <p className="mt-1 truncate text-xs text-slate-600">
                {trip.date} · {trip.client || 'Client non renseigné'}
              </p>
              <p className="mt-1 truncate text-[11px] text-slate-500">
                {locationLabel(trip.startPlace, trip.startLat, trip.startLng)} →{' '}
                {locationLabel(trip.endPlace, trip.endLat, trip.endLng)}
              </p>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                {trip.startKm.toLocaleString('fr-FR')} → {trip.endKm.toLocaleString('fr-FR')} km
              </p>
            </div>
            <TripActions
              trip={trip}
              onRepeatTrip={onRepeatTrip}
              onEditTrip={onEditTrip}
              onDeleteTrip={onDeleteTrip}
            />
          </div>
        ))}
      </div>
    </div>
  );
};
