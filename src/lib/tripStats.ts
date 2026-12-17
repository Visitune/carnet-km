import type { Mission, TripRecord } from '../types';

export interface MissionMonthSummary {
  missionName: string;
  client: string;
  address: string;
  tripCount: number;
  totalKm: number;
}

export interface MonthlyTripGroup {
  monthKey: string;
  monthLabel: string;
  shortLabel: string;
  totalKm: number;
  tripCount: number;
  trips: TripRecord[];
  byMission: MissionMonthSummary[];
}

export interface MissionUsageStats {
  tripCount: number;
  totalKm: number;
  currentMonthKm: number;
  lastTripTimestamp: number;
  lastTripDateLabel: string;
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

export function parseFrenchTripDate(raw: string): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();

  // Match DD/MM/YYYY or DD/MM/YY with optional time
  const frMatch = trimmed.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[,\s]+(\d{1,2})[:h](\d{2}))?/
  );
  if (frMatch) {
    const day = Number(frMatch[1]);
    const month = Number(frMatch[2]) - 1;
    let year = Number(frMatch[3]);
    if (year < 100) year += 2000;
    const hour = frMatch[4] ? Number(frMatch[4]) : 12;
    const minute = frMatch[5] ? Number(frMatch[5]) : 0;
    const d = new Date(year, month, day, hour, minute);
    if (!Number.isNaN(d.getTime())) return d;
  }

  const iso = new Date(trimmed);
  if (!Number.isNaN(iso.getTime())) return iso;
  return null;
}

export function getMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthLabel(monthKey: string): { full: string; short: string } {
  if (monthKey === 'inconnu') {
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

export function groupTripsByMonth(trips: TripRecord[]): MonthlyTripGroup[] {
  const buckets: Record<string, TripRecord[]> = {};

  for (const trip of trips) {
    const parsed = parseFrenchTripDate(trip.date);
    const key = parsed ? getMonthKey(parsed) : 'inconnu';
    if (!buckets[key]) {
      buckets[key] = [];
    }
    buckets[key].push(trip);
  }

  const sortedKeys = Object.keys(buckets).sort((a, b) => {
    if (a === 'inconnu') return 1;
    if (b === 'inconnu') return -1;
    return b.localeCompare(a);
  });

  return sortedKeys.map((monthKey) => {
    const monthTrips = buckets[monthKey];
    const labels = formatMonthLabel(monthKey);
    const totalKm = monthTrips.reduce((sum, t) => sum + (t.distanceKm || 0), 0);

    const missionBuckets: Record<string, MissionMonthSummary> = {};
    for (const t of monthTrips) {
      const mKey = `${t.missionName.toLowerCase()}::${t.client.toLowerCase()}`;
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
      byMission,
    };
  });
}

export function computeMissionStats(
  missions: Mission[],
  trips: TripRecord[]
): Record<string, MissionUsageStats> {
  const nowMonthKey = getMonthKey(new Date());
  const statsByMissionName: Record<string, MissionUsageStats> = {};

  for (const trip of trips) {
    const key = trip.missionName.trim().toLowerCase();
    if (!key) continue;
    if (!statsByMissionName[key]) {
      statsByMissionName[key] = {
        tripCount: 0,
        totalKm: 0,
        currentMonthKm: 0,
        lastTripTimestamp: 0,
        lastTripDateLabel: '',
      };
    }

    const entry = statsByMissionName[key];
    entry.tripCount += 1;
    entry.totalKm += trip.distanceKm || 0;

    const parsed = parseFrenchTripDate(trip.date);
    if (parsed) {
      if (getMonthKey(parsed) === nowMonthKey) {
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
    const found = statsByMissionName[m.name.trim().toLowerCase()];
    byId[m.id] = found || {
      tripCount: 0,
      totalKm: 0,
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
