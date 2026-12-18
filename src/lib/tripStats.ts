import type { Mission, TripRecord } from '../types';
import { distanceInMeters } from './geo';

export interface MissionMonthSummary {
  missionName: string;
  client: string;
  address: string;
  tripCount: number;
  totalKm: number;
}

export interface DailyTripGroup {
  dayKey: string;
  dayLabel: string;
  totalKm: number;
  tripCount: number;
  trips: TripRecord[];
}

export interface MonthlyTripGroup {
  monthKey: string;
  monthLabel: string;
  shortLabel: string;
  totalKm: number;
  tripCount: number;
  trips: TripRecord[];
  byDay: DailyTripGroup[];
  byMission: MissionMonthSummary[];
}

export interface YearlyTripGroup {
  yearKey: string;
  yearLabel: string;
  shortLabel: string;
  totalKm: number;
  tripCount: number;
  months: MonthlyTripGroup[];
}

export interface MissionUsageStats {
  tripCount: number;
  totalKm: number;
  currentMonthTripCount: number;
  currentMonthKm: number;
  lastTripTimestamp: number;
  lastTripDateLabel: string;
}

export type MissionSuggestionReason = 'proximity' | 'day' | 'frequent';

export interface MissionSuggestion {
  mission: Mission;
  reason: MissionSuggestionReason;
  distanceMeters?: number;
}

function tripCoordinates(trip: Pick<TripRecord, 'startLat' | 'startLng' | 'endLat' | 'endLng'>) {
  if (typeof trip.endLat === 'number' && typeof trip.endLng === 'number') {
    return { latitude: trip.endLat, longitude: trip.endLng };
  }
  if (typeof trip.startLat === 'number' && typeof trip.startLng === 'number') {
    return { latitude: trip.startLat, longitude: trip.startLng };
  }
  return null;
}

function missionCoordinates(mission: Pick<Mission, 'lat' | 'lng'>) {
  if (typeof mission.lat !== 'number' || typeof mission.lng !== 'number') return null;
  return { latitude: mission.lat, longitude: mission.lng };
}

/**
 * Propose jusqu'à trois sites pour un trajet sans affectation.
 * Les critères sont volontairement lisibles et déterministes : proximité GPS,
 * dernier site utilisé le même jour, puis fréquence d'utilisation.
 */
export function suggestMissionsForTrip(
  trip: TripRecord,
  missions: Mission[],
  allTrips: TripRecord[]
): MissionSuggestion[] {
  const suggestions = new Map<string, MissionSuggestion>();
  const coordinates = tripCoordinates(trip);

  if (coordinates) {
    const nearby = missions
      .map((mission) => {
        const target = missionCoordinates(mission);
        if (!target) return null;
        return {
          mission,
          distanceMeters: distanceInMeters(coordinates, target),
        };
      })
      .filter((item): item is { mission: Mission; distanceMeters: number } => item !== null)
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .filter((item) => item.distanceMeters <= 150_000)
      .slice(0, 2);

    for (const item of nearby) {
      suggestions.set(item.mission.id, {
        mission: item.mission,
        reason: 'proximity',
        distanceMeters: item.distanceMeters,
      });
    }
  }

  const targetDate = parseFrenchTripDate(trip.date);
  if (targetDate) {
    const targetDay = getDayKey(targetDate);
    const lastSameDayTrip = sortTripsByDateDesc(allTrips)
      .filter((candidate) => candidate.id !== trip.id && candidate.missionName.trim())
      .find((candidate) => {
        const candidateDate = parseFrenchTripDate(candidate.date);
        return candidateDate ? getDayKey(candidateDate) === targetDay : false;
      });

    if (lastSameDayTrip) {
      const mission = missions.find(
        (candidate) =>
          (lastSameDayTrip.missionId && candidate.id === lastSameDayTrip.missionId) ||
          missionKeyFromMission(candidate) === missionKeyFromTrip(lastSameDayTrip)
      );
      if (mission && !suggestions.has(mission.id)) {
        suggestions.set(mission.id, { mission, reason: 'day' });
      }
    }
  }

  const usage = new Map<string, number>();
  for (const candidate of allTrips) {
    if (!candidate.missionName.trim()) continue;
    const key = candidate.missionId || missionKeyFromTrip(candidate);
    usage.set(key, (usage.get(key) || 0) + 1);
  }

  for (const mission of [...missions].sort((a, b) => {
    const countA = usage.get(a.id) || usage.get(missionKeyFromMission(a)) || 0;
    const countB = usage.get(b.id) || usage.get(missionKeyFromMission(b)) || 0;
    return countB - countA || a.name.localeCompare(b.name, 'fr');
  })) {
    if (suggestions.has(mission.id)) continue;
    const count = usage.get(mission.id) || usage.get(missionKeyFromMission(mission)) || 0;
    if (count > 0) {
      suggestions.set(mission.id, { mission, reason: 'frequent' });
    }
    if (suggestions.size >= 3) break;
  }

  return Array.from(suggestions.values()).slice(0, 3);
}

function cleanMissionName(value: string): string {
  return value.replace(/\s*\(Aller-Retour\)$/i, '').trim();
}

/** Identité métier d'une mission : deux missions peuvent partager le même nom. */
export function missionKey(name: string, client: string, address: string): string {
  return [cleanMissionName(name), client, address].map((value) => normalizeText(value)).join('::');
}

export function missionKeyFromTrip(trip: Pick<TripRecord, 'missionName' | 'client' | 'address'>): string {
  return missionKey(trip.missionName, trip.client, trip.address);
}

export function missionKeyFromMission(mission: Pick<Mission, 'name' | 'client' | 'address'>): string {
  return missionKey(mission.name, mission.client, mission.address);
}

const MONTH_NAMES_FR = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

const SHORT_MONTHS_FR = [
  'Janv.',
  'Févr.',
  'Mars',
  'Avr.',
  'Mai',
  'Juin',
  'Juil.',
  'Août',
  'Sept.',
  'Oct.',
  'Nov.',
  'Déc.',
];

const UNKNOWN_YEAR_KEY = 'inconnu';
const UNKNOWN_MONTH_KEY = 'inconnu';
const UNKNOWN_DAY_KEY = 'inconnu';

/**
 * Minuscules + suppression des accents : la recherche tolère « ecole » vs « École ».
 */
export function normalizeText(value: string | undefined | null): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Texte de recherche pour la date : accepte « 12/05 », « 12 mai », « mai », « 2026 », « lundi »...
 */
export function buildDateSearchText(raw: string): string {
  const parts: string[] = [raw ?? ''];
  const parsed = parseFrenchTripDate(raw);
  if (parsed) {
    const monthIdx = parsed.getMonth();
    parts.push(
      `${parsed.getDate()}/${String(monthIdx + 1).padStart(2, '0')}`,
      MONTH_NAMES_FR[monthIdx],
      SHORT_MONTHS_FR[monthIdx]
    );
  }
  return normalizeText(parts.join(' '));
}

/**
 * Construit une date uniquement si les composants sont plausibles.
 * Évite le débordement silencieux de new Date(2024, 12, 32) -> 1er février 2025.
 */
function buildValidDate(
  year: number,
  month1based: number,
  day: number,
  hour: number,
  minute: number
): Date | null {
  if (!Number.isFinite(year) || !Number.isFinite(month1based) || !Number.isFinite(day)) {
    return null;
  }
  if (year < 1 || year > 9999) return null;
  if (month1based < 1 || month1based > 12) return null;
  if (day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  const d = new Date(year, month1based - 1, day, hour, minute);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month1based - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

export function parseFrenchTripDate(raw: string): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Format FR : JJ/MM/AAAA (ou AA) avec heure optionnelle « 14:30 », « 14h30 », « 14H30 »,
  // séparateur espace standard / insécable, et suffixe AM/PM optionnel.
  const frMatch = trimmed.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[,\s\u00a0\u202f]+(\d{1,2})[:hH](\d{2})(?:\s*([AaPp][Mm]))?)?/
  );
  if (frMatch) {
    const first = Number(frMatch[1]);
    const second = Number(frMatch[2]);
    let year = Number(frMatch[3]);
    if (year < 100) year += 2000;
    let hour = frMatch[4] ? Number(frMatch[4]) : 12;
    const minute = frMatch[5] ? Number(frMatch[5]) : 0;
    const ampm = frMatch[6]?.toLowerCase();
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;

    // Lecture française JJ/MM
    const frDate = buildValidDate(year, second, first, hour, minute);
    if (frDate) return frDate;

    // Si le 2e champ n'est pas un mois plausible mais que le 1er l'est,
    // la chaîne est probablement au format américain M/J/AAAA.
    if (second > 12 && first >= 1 && first <= 12) {
      const usDate = buildValidDate(year, first, second, hour, minute);
      if (usDate) return usDate;
    }
  }

  // ISO « 2026-05-12 » / « 2026-05-12T14:30 » / « 2026-05-12 14:30 »
  const isoCandidate = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (isoCandidate) {
    const isoDate = buildValidDate(
      Number(isoCandidate[1]),
      Number(isoCandidate[2]),
      Number(isoCandidate[3]),
      Number(isoCandidate[4]),
      Number(isoCandidate[5])
    );
    if (isoDate) return isoDate;
  }

  // Dernier recours : Date ISO du moteur
  const iso = new Date(trimmed);
  if (!Number.isNaN(iso.getTime())) return iso;
  return null;
}

export function getMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getYearKey(date: Date): string {
  return String(date.getFullYear());
}

export function getDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Clé d'année d'un trajet : « 2026 » ou « inconnu » si la date est illisible. */
export function tripYearKey(trip: Pick<TripRecord, 'date'>): string {
  const parsed = parseFrenchTripDate(trip.date);
  return parsed ? getYearKey(parsed) : UNKNOWN_YEAR_KEY;
}

function capitalizeFirst(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatMonthLabel(monthKey: string): { full: string; short: string } {
  if (monthKey === UNKNOWN_MONTH_KEY) {
    return { full: 'Date non renseignée', short: 'Autres' };
  }
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) {
    return { full: monthKey, short: monthKey };
  }
  return {
    full: `${MONTH_NAMES_FR[monthIdx]} ${year}`,
    short: `${SHORT_MONTHS_FR[monthIdx]} ${year}`,
  };
}

export function formatYearLabel(yearKey: string): { full: string; short: string } {
  if (yearKey === UNKNOWN_YEAR_KEY) {
    return { full: 'Année inconnue', short: 'Autres' };
  }
  if (!/^\d{4}$/.test(yearKey)) {
    return { full: yearKey, short: yearKey };
  }
  return { full: yearKey, short: yearKey };
}

export function formatDayLabel(dayKey: string): string {
  if (dayKey === UNKNOWN_DAY_KEY) {
    return 'Date non renseignée';
  }
  const [yStr, mStr, dStr] = dayKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const day = Number(dStr);
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11 || !Number.isFinite(day)) {
    return dayKey;
  }
  // Midi pour éviter tout décalage de fuseau horaire
  const d = new Date(year, monthIdx, day, 12, 0);
  return capitalizeFirst(
    d.toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  );
}

/** Tri par date décroissante ; les dates illisibles passent en dernier (ordre stable). */
export function sortTripsByDateDesc(trips: TripRecord[]): TripRecord[] {
  return trips
    .map((t, i) => ({ t, i, ts: parseFrenchTripDate(t.date)?.getTime() ?? -1 }))
    .sort((a, b) => b.ts - a.ts || a.i - b.i)
    .map((x) => x.t);
}

export function groupTripsByDay(trips: TripRecord[]): DailyTripGroup[] {
  const buckets = new Map<string, TripRecord[]>();

  for (const trip of trips) {
    const parsed = parseFrenchTripDate(trip.date);
    const key = parsed ? getDayKey(parsed) : UNKNOWN_DAY_KEY;
    const list = buckets.get(key);
    if (list) {
      list.push(trip);
    } else {
      buckets.set(key, [trip]);
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => {
      if (a === UNKNOWN_DAY_KEY) return 1;
      if (b === UNKNOWN_DAY_KEY) return -1;
      return b.localeCompare(a);
    })
    .map(([dayKey, dayTrips]) => ({
      dayKey,
      dayLabel: formatDayLabel(dayKey),
      totalKm: dayTrips.reduce((sum, t) => sum + (t.distanceKm || 0), 0),
      tripCount: dayTrips.length,
      trips: dayTrips,
    }));
}

export function groupTripsByMonth(trips: TripRecord[]): MonthlyTripGroup[] {
  const buckets: Record<string, TripRecord[]> = {};

  for (const trip of trips) {
    const parsed = parseFrenchTripDate(trip.date);
    const key = parsed ? getMonthKey(parsed) : UNKNOWN_MONTH_KEY;
    if (!buckets[key]) {
      buckets[key] = [];
    }
    buckets[key].push(trip);
  }

  const sortedKeys = Object.keys(buckets).sort((a, b) => {
    if (a === UNKNOWN_MONTH_KEY) return 1;
    if (b === UNKNOWN_MONTH_KEY) return -1;
    return b.localeCompare(a);
  });

  return sortedKeys.map((monthKey) => {
    const monthTrips = sortTripsByDateDesc(buckets[monthKey]);
    const labels = formatMonthLabel(monthKey);
    const totalKm = monthTrips.reduce((sum, t) => sum + (t.distanceKm || 0), 0);

    const missionBuckets: Record<string, MissionMonthSummary> = {};
    for (const t of monthTrips) {
      const mKey = missionKeyFromTrip(t);
      if (!missionBuckets[mKey]) {
        missionBuckets[mKey] = {
          missionName: t.missionName,
          client: t.client,
          address: t.address,
          tripCount: 0,
          totalKm: 0,
        };
      }
      missionBuckets[mKey].tripCount += 1;
      missionBuckets[mKey].totalKm += t.distanceKm || 0;
    }

    const byMission = Object.values(missionBuckets).sort((a, b) => b.totalKm - a.totalKm);

    return {
      monthKey,
      monthLabel: labels.full,
      shortLabel: labels.short,
      totalKm,
      tripCount: monthTrips.length,
      trips: monthTrips,
      byDay: groupTripsByDay(monthTrips),
      byMission,
    };
  });
}

export interface MissionTripSection {
  missionKey: string;
  missionName: string;
  client: string;
  address: string;
  totalKm: number;
  tripCount: number;
  lastTripTimestamp: number;
  months: MonthlyTripGroup[];
}

/**
 * Regroupe les trajets par mission (nom + client + adresse). Chaque section porte SON
 * propre total, triée par activité la plus récente. À l'intérieur : mois, jours.
 */
export function groupTripsByMission(trips: TripRecord[]): MissionTripSection[] {
  const buckets: Record<string, TripRecord[]> = {};

  for (const trip of trips) {
    const key = missionKeyFromTrip(trip);
    if (!buckets[key]) {
      buckets[key] = [];
    }
    buckets[key].push(trip);
  }

  return Object.values(buckets)
    .map((missionTrips) => {
      const sorted = sortTripsByDateDesc(missionTrips);
      const mostRecent = sorted[0];
      return {
        missionKey: missionKeyFromTrip(mostRecent),
        missionName: mostRecent.missionName,
        client: mostRecent.client,
        address: mostRecent.address,
        totalKm: missionTrips.reduce((sum, t) => sum + (t.distanceKm || 0), 0),
        tripCount: missionTrips.length,
        lastTripTimestamp: parseFrenchTripDate(mostRecent.date)?.getTime() ?? 0,
        months: groupTripsByMonth(missionTrips),
      };
    })
    .sort(
      (a, b) =>
        b.lastTripTimestamp - a.lastTripTimestamp ||
        a.missionName.localeCompare(b.missionName, 'fr')
    );
}

export function groupTripsByYear(trips: TripRecord[]): YearlyTripGroup[] {
  const buckets: Record<string, TripRecord[]> = {};

  for (const trip of trips) {
    const key = tripYearKey(trip);
    if (!buckets[key]) {
      buckets[key] = [];
    }
    buckets[key].push(trip);
  }

  const sortedKeys = Object.keys(buckets).sort((a, b) => {
    if (a === UNKNOWN_YEAR_KEY) return 1;
    if (b === UNKNOWN_YEAR_KEY) return -1;
    return b.localeCompare(a);
  });

  return sortedKeys.map((yearKey) => {
    const yearTrips = buckets[yearKey];
    const labels = formatYearLabel(yearKey);
    const months = groupTripsByMonth(yearTrips);
    return {
      yearKey,
      yearLabel: labels.full,
      shortLabel: labels.short,
      totalKm: months.reduce((sum, m) => sum + m.totalKm, 0),
      tripCount: yearTrips.length,
      months,
    };
  });
}

export function computeMissionStats(
  missions: Mission[],
  trips: TripRecord[]
): Record<string, MissionUsageStats> {
  const nowMonthKey = getMonthKey(new Date());
  const statsByMissionKey: Record<string, MissionUsageStats> = {};

  for (const trip of trips) {
    if (!trip.missionName.trim()) continue;
    const key = missionKeyFromTrip(trip);
    if (!statsByMissionKey[key]) {
      statsByMissionKey[key] = {
        tripCount: 0,
        totalKm: 0,
        currentMonthTripCount: 0,
        currentMonthKm: 0,
        lastTripTimestamp: 0,
        lastTripDateLabel: '',
      };
    }

    const entry = statsByMissionKey[key];
    entry.tripCount += 1;
    entry.totalKm += trip.distanceKm || 0;

    const parsed = parseFrenchTripDate(trip.date);
    if (parsed) {
      if (getMonthKey(parsed) === nowMonthKey) {
        entry.currentMonthTripCount += 1;
        entry.currentMonthKm += trip.distanceKm || 0;
      }
      const ts = parsed.getTime();
      if (ts > entry.lastTripTimestamp) {
        entry.lastTripTimestamp = ts;
        entry.lastTripDateLabel = trip.date;
      }
    }
  }

  const byId: Record<string, MissionUsageStats> = {};
  for (const m of missions) {
    const found = statsByMissionKey[missionKeyFromMission(m)];
    byId[m.id] = found || {
      tripCount: 0,
      totalKm: 0,
      currentMonthTripCount: 0,
      currentMonthKm: 0,
      lastTripTimestamp: 0,
      lastTripDateLabel: '',
    };
  }
  return byId;
}

export function getLatestOdometerKm(trips: TripRecord[]): number | undefined {
  let latestKm: number | undefined;
  let latestTs = -1;

  for (const t of trips) {
    if (t.endKm > 0) {
      const parsed = parseFrenchTripDate(t.date);
      const ts = parsed ? parsed.getTime() : 0;
      if (latestKm === undefined || ts > latestTs || (ts === latestTs && t.endKm > latestKm)) {
        latestKm = t.endKm;
        latestTs = ts;
      }
    }
  }
  return latestKm;
}
