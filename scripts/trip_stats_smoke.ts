import {
  parseFrenchTripDate,
  groupTripsByMonth,
  groupTripsByYear,
  groupTripsByMission,
  buildDateSearchText,
  normalizeText,
  sortTripsByDateDesc,
  computeMissionStats,
  suggestMissionsForTrip,
} from '../src/lib/tripStats';
import { formatSheetSerialDate } from '../src/lib/googleWorkspace';
import { distanceInMeters } from '../src/lib/geo';
import type { TripRecord } from '../src/types';

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    console.log(`PASS ${label}`);
  } else {
    failures += 1;
    console.log(`FAIL ${label} -> ${a} (attendu ${e})`);
  }
}

function fr(year: number, month1: number, day: number, h = 12, m = 0) {
  return `${String(day).padStart(2, '0')}/${String(month1).padStart(2, '0')}/${year} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const fmt = (d: Date | null) => (d ? fr(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()) : null);

// parseFrenchTripDate
check('FR date+heure', fmt(parseFrenchTripDate('12/05/2026 14:30')), fr(2026, 5, 12, 14, 30));
check('FR date seule', fmt(parseFrenchTripDate('12/05/2026')), fr(2026, 5, 12, 12, 0));
check('FR année 2 chiffres', fmt(parseFrenchTripDate('12/05/26')), fr(2026, 5, 12, 12, 0));
check('FR heure 14H30', fmt(parseFrenchTripDate('12/05/2026 14H30')), fr(2026, 5, 12, 14, 30));
check('US 5/23/2026 (23 mai)', fmt(parseFrenchTripDate('5/23/2026')), fr(2026, 5, 23, 12, 0));
check('US 5/23/2026 2:30 pm', fmt(parseFrenchTripDate('5/23/2026 2:30 pm')), fr(2026, 5, 23, 14, 30));
check('date invalide 32/13/2024 -> null', fmt(parseFrenchTripDate('32/13/2024')), null);
check('31/02/2026 -> null (pas de débordement)', fmt(parseFrenchTripDate('31/02/2026')), null);
check('ISO 2026-05-12 14:30', fmt(parseFrenchTripDate('2026-05-12 14:30')), fr(2026, 5, 12, 14, 30));
check('ISO 2026-05-12T14:30', fmt(parseFrenchTripDate('2026-05-12T14:30')), fr(2026, 5, 12, 14, 30));
check('texte vide -> null', fmt(parseFrenchTripDate('')), null);
check('texte absurde -> null', fmt(parseFrenchTripDate('bientôt')), null);

// Recherche par date
const haystack = buildDateSearchText('12/05/2026 14:30');
check('recherche 12/05', haystack.includes('12/05'), true);
check('recherche mai (sans accent)', haystack.includes('mai'), true);
check('recherche 2026', haystack.includes('2026'), true);
check('recherche année absente', haystack.includes('1999'), false);
check('accents : ecole vs École', normalizeText('École').includes('ecole'), true);

check(
  'distance GPS identique',
  Math.round(distanceInMeters({ latitude: 48.8566, longitude: 2.3522 }, { latitude: 48.8566, longitude: 2.3522 })),
  0
);
check(
  'distance GPS Paris-Lyon environ 1 km sur latitude',
  Math.round(distanceInMeters({ latitude: 45, longitude: 2 }, { latitude: 45.009, longitude: 2 })),
  1001
);

// Serial Sheets : aller-retour 12/05/2026 14:30
const ms = Date.UTC(2026, 4, 12, 14, 30) - Date.UTC(1899, 11, 30);
const serial = ms / 86400000;
check('serial Sheets -> JJ/MM/AAAA HH:MM', formatSheetSerialDate(serial), '12/05/2026 14:30');
const serialDay = (Date.UTC(2026, 4, 12) - Date.UTC(1899, 11, 30)) / 86400000;
check('serial date seule -> JJ/MM/AAAA', formatSheetSerialDate(serialDay), '12/05/2026');

// Regroupement année > mois > jour
const trips: TripRecord[] = [
  { id: 'a', date: '03/01/2026 09:00', missionName: 'T1', client: '', address: '', startKm: 0, endKm: 10, distanceKm: 10, startPhotoUrl: '', endPhotoUrl: '' },
  { id: 'b', date: '05/01/2026 10:00', missionName: 'T2', client: '', address: '', startKm: 10, endKm: 30, distanceKm: 20, startPhotoUrl: '', endPhotoUrl: '' },
  { id: 'c', date: '05/01/2026 16:00', missionName: 'T3', client: '', address: '', startKm: 30, endKm: 40, distanceKm: 10, startPhotoUrl: '', endPhotoUrl: '' },
  { id: 'd', date: '10/03/2025 08:00', missionName: 'T4', client: '', address: '', startKm: 0, endKm: 5, distanceKm: 5, startPhotoUrl: '', endPhotoUrl: '' },
  { id: 'e', date: 'date illisible', missionName: 'T5', client: '', address: '', startKm: 0, endKm: 2, distanceKm: 2, startPhotoUrl: '', endPhotoUrl: '' },
];

const years = groupTripsByYear(trips);
check('années triées desc + inconnu en dernier', years.map((y) => y.yearKey), ['2026', '2025', 'inconnu']);
check('total annuel 2026', years[0].totalKm, 40);

const months = groupTripsByMonth(trips);
check('mois triés desc', months.map((m) => m.monthKey), ['2026-01', '2025-03', 'inconnu']);
check('total mois 2026-01', months[0].totalKm, 40);

const days = months[0].byDay;
check('jours triés desc dans le mois', days.map((d) => d.dayKey), ['2026-01-05', '2026-01-03']);
check('ordre des trajets du 05/01 (heure décroissante)', days[0].trips.map((t) => t.id), ['c', 'b']);
check('libellé jour', days[0].dayLabel.includes('5') && days[0].dayLabel.toLowerCase().includes('janvier'), true);

check('tri global desc', sortTripsByDateDesc(trips).map((t) => t.id), ['c', 'b', 'a', 'd', 'e']);

// Regroupement par mission : chaque section porte SON total
const missionTrips: TripRecord[] = [
  { id: 'm1', date: '01/06/2026 09:00', missionName: 'Visite A', client: 'Client A', address: 'Rue A', startKm: 0, endKm: 50, distanceKm: 50, startPhotoUrl: '', endPhotoUrl: '' },
  { id: 'm2', date: '02/06/2026 09:00', missionName: 'Visite B', client: 'Client B', address: 'Rue B', startKm: 50, endKm: 60, distanceKm: 10, startPhotoUrl: '', endPhotoUrl: '' },
  { id: 'm3', date: '03/06/2026 09:00', missionName: 'Visite A', client: 'Client A', address: 'Rue A', startKm: 60, endKm: 100, distanceKm: 40, startPhotoUrl: '', endPhotoUrl: '' },
];
const sections = groupTripsByMission(missionTrips);
check('2 sections distinctes', sections.map((s) => s.missionName), ['Visite A', 'Visite B']);
check('total de la mission A uniquement', sections[0].totalKm, 90);
check('total de la mission B uniquement', sections[1].totalKm, 10);
check('client de chaque section', sections.map((s) => s.client), ['Client A', 'Client B']);
check('mois dans la section A', sections[0].months.length, 1);
check('total du mois de la section A', sections[0].months[0].totalKm, 90);

// Deux missions peuvent avoir le même nom mais des clients/adresses différents.
const duplicateNameMissions = [
  { id: 'm-a', name: 'IFS', client: 'Client A', address: 'Adresse A', placeId: '', createdAt: '' },
  { id: 'm-b', name: 'IFS', client: 'Client B', address: 'Adresse B', placeId: '', createdAt: '' },
];
const duplicateNameTrips: TripRecord[] = [
  { id: 'd-a', date: '18/12/2026 10:00', missionName: 'IFS', client: 'Client A', address: 'Adresse A', startKm: 0, endKm: 100, distanceKm: 100, startPhotoUrl: '', endPhotoUrl: '' },
  { id: 'd-b', date: '18/12/2026 11:00', missionName: 'IFS', client: 'Client B', address: 'Adresse B', startKm: 100, endKm: 250, distanceKm: 150, startPhotoUrl: '', endPhotoUrl: '' },
];
const duplicateNameStats = computeMissionStats(duplicateNameMissions, duplicateNameTrips);
check('missions homonymes séparées par client/adresse', duplicateNameStats['m-a'].totalKm, 100);
check('seconde mission homonyme séparée', duplicateNameStats['m-b'].totalKm, 150);

const suggestionMissions = [
  { id: 'near', name: 'Site proche', client: 'Client GPS', address: 'Paris', placeId: '', lat: 48.8566, lng: 2.3522, createdAt: '' },
  { id: 'same-day', name: 'Site du jour', client: 'Client jour', address: 'Lyon', placeId: '', createdAt: '' },
  { id: 'frequent', name: 'Site fréquent', client: 'Client régulier', address: 'Nantes', placeId: '', createdAt: '' },
];
const unassignedTrip: TripRecord = {
  id: 'unassigned',
  date: '18/12/2026 12:00',
  missionName: '',
  client: '',
  address: '',
  startKm: 300,
  endKm: 350,
  distanceKm: 50,
  startPhotoUrl: '',
  endPhotoUrl: '',
  endLat: 48.8566,
  endLng: 2.3522,
};
const suggestionTrips: TripRecord[] = [
  {
    id: 'same-day-trip',
    date: '18/12/2026 10:00',
    missionName: 'Site du jour',
    client: 'Client jour',
    address: 'Lyon',
    missionId: 'same-day',
    startKm: 100,
    endKm: 200,
    distanceKm: 100,
    startPhotoUrl: '',
    endPhotoUrl: '',
  },
  ...Array.from({ length: 3 }, (_, index) => ({
    id: `frequent-${index}`,
    date: `0${index + 1}/12/2026 10:00`,
    missionName: 'Site fréquent',
    client: 'Client régulier',
    address: 'Nantes',
    missionId: 'frequent',
    startKm: index * 10,
    endKm: index * 10 + 5,
    distanceKm: 5,
    startPhotoUrl: '',
    endPhotoUrl: '',
  })),
  unassignedTrip,
];
const suggestions = suggestMissionsForTrip(unassignedTrip, suggestionMissions, suggestionTrips);
check('suggestions : proximité en premier', suggestions[0]?.mission.id, 'near');
check('suggestions : dernier site du jour', suggestions[1]?.mission.id, 'same-day');
check('suggestions : site fréquent', suggestions[2]?.mission.id, 'frequent');

if (failures > 0) {
  console.log(`\n${failures} test(s) en échec`);
  process.exit(1);
}
console.log('\nTous les tests passent ✅');
