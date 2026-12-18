import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { parseFrenchTripDate } from '../lib/tripStats';
import type { Mission, TripRecord } from '../types';

interface TripEditModalProps {
  open: boolean;
  trip: TripRecord | null;
  missions: Mission[];
  onClose: () => void;
  onSubmit: (trip: TripRecord) => void;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function toDateTimeInput(value: string): string {
  const parsed = parseFrenchTripDate(value);
  const date = parsed || new Date();
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}`;
}

function fromDateTimeInput(value: string): string {
  const [datePart, timePart = '00:00'] = value.split('T');
  return `${datePart} ${timePart.slice(0, 5)}`;
}

function withoutRoundTripSuffix(value: string): string {
  return value.replace(/\s*\(Aller-Retour\)$/i, '').trim();
}

export const TripEditModal: React.FC<TripEditModalProps> = ({
  open,
  trip,
  missions,
  onClose,
  onSubmit,
}) => {
  const [date, setDate] = useState('');
  const [missionId, setMissionId] = useState('');
  const [startKm, setStartKm] = useState('');
  const [endKm, setEndKm] = useState('');
  const [isRoundTrip, setIsRoundTrip] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !trip) return;
    const baseMissionName = withoutRoundTripSuffix(trip.missionName);
    const matchingMission = missions.find(
      (mission) => mission.name.trim().toLowerCase() === baseMissionName.toLowerCase()
    );
    setDate(toDateTimeInput(trip.date));
    setMissionId(matchingMission?.id || 'current');
    setStartKm(String(trip.startKm));
    setEndKm(String(trip.endKm));
    setIsRoundTrip(/\(Aller-Retour\)$/i.test(trip.missionName));
    setNotes(trip.notes || '');
    setError(null);
  }, [open, trip]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const currentMission = trip ? {
    id: 'current',
    name: withoutRoundTripSuffix(trip.missionName),
    client: trip.client,
    address: trip.address,
  } : null;

  const availableMissions = useMemo(() => {
    if (!currentMission || missions.some((mission) => mission.id === 'current')) {
      return missions;
    }
    const alreadyListed = missions.some(
      (mission) => mission.name.trim().toLowerCase() === currentMission.name.trim().toLowerCase()
    );
    return alreadyListed ? missions : [currentMission, ...missions];
  }, [missions, currentMission]);

  const selectedMission =
    availableMissions.find((mission) => mission.id === missionId) || currentMission;
  const numericStart = Number(startKm);
  const numericEnd = Number(endKm);
  const baseDistance = Number.isFinite(numericStart) && Number.isFinite(numericEnd)
    ? Math.max(0, numericEnd - numericStart)
    : 0;
  const distance = isRoundTrip ? baseDistance * 2 : baseDistance;

  if (!open || !trip) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleanStart = Number(startKm);
    const cleanEnd = Number(endKm);

    if (!date) {
      setError('Veuillez renseigner la date du trajet.');
      return;
    }
    if (!Number.isFinite(cleanStart) || !Number.isFinite(cleanEnd) || cleanStart < 0 || cleanEnd < 0) {
      setError('Les kilométrages doivent être des nombres positifs.');
      return;
    }
    if (cleanEnd < cleanStart) {
      setError("Le kilométrage d'arrivée doit être supérieur ou égal au départ.");
      return;
    }

    const missionName = selectedMission?.name || withoutRoundTripSuffix(trip.missionName);
    onSubmit({
      ...trip,
      date: fromDateTimeInput(date),
      missionName: isRoundTrip ? `${missionName} (Aller-Retour)` : missionName,
      client: selectedMission?.client || trip.client,
      address: selectedMission?.address || trip.address,
      missionId: selectedMission?.id === 'current' ? undefined : selectedMission?.id,
      startKm: Math.round(cleanStart),
      endKm: Math.round(cleanEnd),
      distanceKm: Math.round(distance),
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trip-edit-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl flex flex-col">
        <div className="px-5 pt-3 pb-3 border-b border-slate-100 shrink-0">
          <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="trip-edit-modal-title" className="text-lg font-bold text-slate-900">
                Modifier le trajet
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Les photos existantes sont conservées.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          <div>
            <label htmlFor="trip-edit-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Date et heure
            </label>
            <input
              id="trip-edit-date"
              type="datetime-local"
              value={date}
              onChange={(event) => { setDate(event.target.value); setError(null); }}
              className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="trip-edit-mission" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Site
            </label>
            <select
              id="trip-edit-mission"
              value={missionId}
              onChange={(event) => { setMissionId(event.target.value); setError(null); }}
              className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            >
              {availableMissions.map((mission) => (
                <option key={mission.id} value={mission.id}>
                  {mission.id === 'current'
                    ? 'À affecter'
                    : `${mission.name}${mission.client ? ` · ${mission.client}` : ''}`}
                </option>
              ))}
            </select>
            {selectedMission?.address && (
              <p className="text-[11px] text-slate-500 mt-1.5 truncate">{selectedMission.address}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="trip-edit-start" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Km départ
              </label>
              <input
                id="trip-edit-start"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={startKm}
                onChange={(event) => { setStartKm(event.target.value); setError(null); }}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-lg font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="trip-edit-end" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Km arrivée
              </label>
              <input
                id="trip-edit-end"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={endKm}
                onChange={(event) => { setEndKm(event.target.value); setError(null); }}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-lg font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsRoundTrip((value) => !value)}
            className={`w-full min-h-[48px] px-4 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
              isRoundTrip ? 'bg-blue-50 border-blue-600' : 'bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span className="text-xs sm:text-sm font-semibold text-slate-800">Compter en aller-retour (×2)</span>
            <span className={`w-5 h-5 rounded-md border flex items-center justify-center text-xs font-bold ${
              isRoundTrip ? 'bg-blue-700 border-blue-700 text-white' : 'border-slate-300 bg-white'
            }`}>{isRoundTrip ? '✓' : ''}</span>
          </button>

          <div className="rounded-xl bg-blue-50 border border-blue-100 px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Distance recalculée</span>
            <span className="font-mono text-base font-bold text-blue-700">{distance.toLocaleString('fr-FR')} km</span>
          </div>

          <div>
            <label htmlFor="trip-edit-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Commentaire (optionnel)
            </label>
            <textarea
              id="trip-edit-notes"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Péage, parking, client absent, détour..."
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 resize-y focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>

          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}

          <div className="pt-1 pb-2 flex flex-col-reverse sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:flex-1 min-h-[48px] px-4 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
            >Annuler</button>
            <button
              type="submit"
              className="w-full sm:flex-1 min-h-[48px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors"
            >Enregistrer</button>
          </div>
        </form>
      </div>
    </div>
  );
};
