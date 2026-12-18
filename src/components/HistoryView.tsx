import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  HelpCircle,
  RefreshCw,
  RotateCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  buildDateSearchText,
  groupTripsByMonth,
  groupTripsByYear,
  normalizeText,
  tripYearKey,
} from '../lib/tripStats';
import type { MonthlyTripGroup } from '../lib/tripStats';
import type { TripRecord, WorkspaceHandles } from '../types';

const KM_RATE_STORAGE_KEY = 'carnet_km_rate_eur_v1';

interface HistoryViewProps {
  trips: TripRecord[];
  isLoading: boolean;
  workspace: WorkspaceHandles | null;
  userEmail?: string | null;
  lastSyncedAt?: string | null;
  onRefresh: () => void;
  onRepeatTrip?: (trip: TripRecord) => void;
  onSwitchSpreadsheet?: (spreadsheetIdOrUrl: string) => void;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  trips,
  isLoading,
  workspace,
  userEmail,
  lastSyncedAt,
  onRefresh,
  onRepeatTrip,
  onSwitchSpreadsheet,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedMissionFilter, setSelectedMissionFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'trips' | 'by-mission'>('trips');

  const [showRateSettings, setShowRateSettings] = useState(false);
  const [showAccountGuide, setShowAccountGuide] = useState(false);
  const [customSheetInput, setCustomSheetInput] = useState('');
  const [kmRateInput, setKmRateInput] = useState<string>(() => {
    try {
      return localStorage.getItem(KM_RATE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const kmRateEur = useMemo(() => {
    const parsed = Number(kmRateInput.replace(',', '.'));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [kmRateInput]);

  const handleRateChange = (val: string) => {
    setKmRateInput(val);
    try {
      if (val.trim()) {
        localStorage.setItem(KM_RATE_STORAGE_KEY, val);
      } else {
        localStorage.removeItem(KM_RATE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage error
    }
  };

  // Changement d'année : on repart sur tous les mois
  useEffect(() => {
    setSelectedMonth('all');
  }, [selectedYear]);

  // Available mission names for quick filtering
  const uniqueMissionNames = useMemo(() => {
    const names = new Set<string>();
    for (const t of trips) {
      if (t.missionName.trim()) names.add(t.missionName.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [trips]);

  // Années disponibles pour la barre de sélection (tous trajets)
  const allYearTabs = useMemo(() => {
    return groupTripsByYear(trips).map((g) => ({
      yearKey: g.yearKey,
      shortLabel: g.shortLabel,
      fullLabel: g.yearLabel,
    }));
  }, [trips]);

  // Mois disponibles, limités à l'année sélectionnée
  const yearFilteredTrips = useMemo(() => {
    if (selectedYear === 'all') return trips;
    return trips.filter((t) => tripYearKey(t) === selectedYear);
  }, [trips, selectedYear]);

  const allMonthTabs = useMemo(() => {
    return groupTripsByMonth(yearFilteredTrips).map((g) => ({
      monthKey: g.monthKey,
      shortLabel: g.shortLabel,
      fullLabel: g.monthLabel,
    }));
  }, [yearFilteredTrips]);

  // Recherche insensible aux accents, y compris sur la date (12/05, mai, 2026...)
  const filteredTrips = useMemo(() => {
    const q = normalizeText(searchQuery.trim());
    return trips.filter((t) => {
      if (selectedMissionFilter !== 'all' && t.missionName.trim() !== selectedMissionFilter) {
        return false;
      }
      if (q) {
        const matches =
          normalizeText(t.missionName).includes(q) ||
          normalizeText(t.client).includes(q) ||
          normalizeText(t.address).includes(q) ||
          normalizeText(t.notes).includes(q) ||
          buildDateSearchText(t.date).includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [trips, selectedMissionFilter, searchQuery]);

  const groupedMonths = useMemo(() => {
    const base =
      selectedYear === 'all'
        ? filteredTrips
        : filteredTrips.filter((t) => tripYearKey(t) === selectedYear);
    const groups = groupTripsByMonth(base);
    if (selectedMonth === 'all') return groups;
    return groups.filter((g) => g.monthKey === selectedMonth);
  }, [filteredTrips, selectedYear, selectedMonth]);

  // Regroupement des mois affichés par année (en-têtes « 2026 », « 2025 »...)
  const yearSections = useMemo(() => {
    const map = new Map<string, MonthlyTripGroup[]>();
    for (const g of groupedMonths) {
      const yearKey = g.monthKey === 'inconnu' ? 'inconnu' : g.monthKey.slice(0, 4);
      const list = map.get(yearKey);
      if (list) {
        list.push(g);
      } else {
        map.set(yearKey, [g]);
      }
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => {
        if (a === 'inconnu') return 1;
        if (b === 'inconnu') return -1;
        return b.localeCompare(a);
      })
      .map(([yearKey, months]) => ({
        yearKey,
        label: yearKey === 'inconnu' ? 'Année inconnue' : yearKey,
        totalKm: months.reduce((acc, m) => acc + m.totalKm, 0),
        tripCount: months.reduce((acc, m) => acc + m.tripCount, 0),
        months,
      }));
  }, [groupedMonths]);

  const visibleTripsFlat = useMemo(
    () => groupedMonths.flatMap((g) => g.trips),
    [groupedMonths]
  );

  const totalKmFiltered = useMemo(
    () => groupedMonths.reduce((acc, g) => acc + g.totalKm, 0),
    [groupedMonths]
  );
  const totalTripsFiltered = useMemo(
    () => groupedMonths.reduce((acc, g) => acc + g.tripCount, 0),
    [groupedMonths]
  );

  const hasActiveFilters =
    selectedYear !== 'all' ||
    selectedMonth !== 'all' ||
    selectedMissionFilter !== 'all' ||
    searchQuery.trim() !== '';

  const handleExportCsv = () => {
    if (visibleTripsFlat.length === 0) return;
    const headers = [
      'Date',
      'Mission',
      'Client',
      'Adresse',
      'Km Départ',
      'Km Arrivée',
      'Distance (km)',
      ...(kmRateEur > 0 ? ['Indemnités (€)'] : []),
      'Notes',
      'Photo Départ',
      'Photo Arrivée',
    ];
    const rows = visibleTripsFlat.map((t) => [
      t.date,
      t.missionName,
      t.client,
      t.address,
      t.startKm,
      t.endKm,
      t.distanceKm,
      ...(kmRateEur > 0 ? [(t.distanceKm * kmRateEur).toFixed(2).replace('.', ',')] : []),
      t.notes || '',
      t.startPhotoUrl,
      t.endPhotoUrl,
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) => row.map(escapeCsvCell).join(';'))
        .join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const suffix =
      selectedMonth !== 'all'
        ? selectedMonth
        : selectedYear !== 'all'
          ? selectedYear
          : 'complet';
    link.download = `carnet_km_${suffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const formatEur = (km: number) =>
    (km * kmRateEur).toLocaleString('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 2,
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Historique</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Regroupement par année, mois et jour, recherche par date, export CSV et bilan par mission.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={visibleTripsFlat.length === 0}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>Export CSV</span>
          </button>

          {workspace && (
            <>
              <a
                href={workspace.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>Sheet</span>
                <ExternalLink className="w-3 h-3 text-slate-400" />
              </a>
              <a
                href={workspace.folderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5 text-blue-700" />
                <span>Drive</span>
                <ExternalLink className="w-3 h-3 text-slate-400" />
              </a>
            </>
          )}
        </div>
      </div>

      {/* KPI Totals */}
      <div className={`grid gap-3.5 ${kmRateEur > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-slate-500">
            {hasActiveFilters ? 'Total (sélection)' : 'Total parcouru'}
          </p>
          <p className="font-mono tabular-nums text-xl sm:text-3xl font-bold text-slate-900 mt-1">
            {totalKmFiltered.toLocaleString('fr-FR')} km
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-slate-500">Trajets</p>
          <p className="font-mono tabular-nums text-xl sm:text-3xl font-bold text-slate-900 mt-1">
            {totalTripsFiltered}
          </p>
        </div>
        {kmRateEur > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
            <p className="text-xs text-slate-500">Indemnités est.</p>
            <p className="font-mono tabular-nums text-xl sm:text-3xl font-bold text-emerald-700 mt-1">
              {formatEur(totalKmFiltered)}
            </p>
          </div>
        )}
      </div>

      {/* Practical Rate & Account Guide Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowRateSettings((v) => !v)}
          className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
            showRateSettings || kmRateEur > 0
              ? 'border-blue-200 bg-blue-50 text-blue-800'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>
            {kmRateEur > 0
              ? `Barème : ${kmRateEur.toLocaleString('fr-FR')} €/km`
              : 'Régler le barème €/km'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowAccountGuide((v) => !v)}
          className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5 text-slate-500" />
          <span>Compte &amp; Synchro Drive</span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
              showAccountGuide ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {workspace?.workbookCandidates && workspace.workbookCandidates.length > 1 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-amber-950">
                {workspace.workbookCandidates.length} fichiers « Suivi Kilométrage - Carnet » trouvés dans votre Drive
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                L&apos;application a ouvert automatiquement celui contenant le plus de données. Vous pouvez basculer si vos trajets sont dans un autre :
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {workspace.workbookCandidates.map((cand) => {
              const isCurrent = cand.id === workspace.spreadsheetId;
              return (
                <button
                  key={cand.id}
                  type="button"
                  disabled={isCurrent || isLoading}
                  onClick={() => onSwitchSpreadsheet?.(cand.id)}
                  className={`min-h-[48px] px-3.5 py-2 rounded-xl border text-left transition-colors ${
                    isCurrent
                      ? 'bg-white border-amber-500 ring-1 ring-amber-500 text-slate-900'
                      : 'bg-white/80 border-amber-200 hover:bg-white text-slate-800'
                  }`}
                >
                  <p className="text-xs font-bold truncate">
                    {cand.name} {isCurrent ? '(actif)' : ''}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                    {cand.missionsCount} missions · {cand.tripsCount} trajets
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {showRateSettings && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-slate-900">Barème kilométrique estimatif</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Affiche l&apos;estimation en euros sur vos bilans mensuels et dans l&apos;export CSV (ex : 0,60).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative w-32">
              <input
                type="text"
                inputMode="decimal"
                value={kmRateInput}
                onChange={(e) => handleRateChange(e.target.value)}
                placeholder="0,60"
                className="w-full min-h-[44px] pl-3 pr-11 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono tabular-nums text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500 font-semibold">
                €/km
              </span>
            </div>
            {kmRateInput && (
              <button
                type="button"
                onClick={() => handleRateChange('')}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Effacer
              </button>
            )}
          </div>
        </div>
      )}

      {showAccountGuide && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs text-slate-600 leading-relaxed">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              Compte Google connecté et synchronisation Drive
            </h3>
            <button
              type="button"
              onClick={() => setShowAccountGuide(false)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5">
            <p>
              <span className="text-slate-500">Compte Google : </span>
              <span className="font-semibold text-slate-900">
                {userEmail || 'Non détecté'}
              </span>
            </p>
            {workspace && (
              <p>
                <span className="text-slate-500">Google Sheet active : </span>
                <a
                  href={workspace.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-blue-700 underline"
                >
                  {workspace.spreadsheetName || 'Suivi Kilométrage - Carnet'}
                </a>
                <span className="text-slate-400 font-mono text-[11px]">
                  {' '}
                  (ID: {workspace.spreadsheetId.slice(0, 8)}…)
                </span>
              </p>
            )}
            {lastSyncedAt && (
              <p>
                <span className="text-slate-500">Dernière synchronisation : </span>
                <span className="font-mono text-slate-800">{lastSyncedAt}</span>
              </p>
            )}
          </div>

          <ol className="space-y-2 list-decimal pl-4">
            <li>
              <strong className="text-slate-900">Même compte sur mobile et ordinateur :</strong> Vérifiez que vous êtes connecté avec exactement la même adresse Google (
              <span className="font-semibold text-slate-900">{userEmail || 'votre compte'}</span>) sur votre téléphone et sur cet ordinateur.
            </li>
            <li>
              <strong className="text-slate-900">Trajet en cours vs enregistré :</strong> Un trajet démarré reste sur l&apos;appareil jusqu&apos;à la photo d&apos;arrivée ; il est synchronisé dans Drive et Sheets dès que vous cliquez sur <em>Enregistrer dans Drive &amp; Sheets</em>.
            </li>
            <li>
              <strong className="text-slate-900">Ajouter sur l&apos;écran d&apos;accueil :</strong> Dans Safari iPhone, touchez <em>Partager → Sur l&apos;écran d&apos;accueil</em>. Dans Chrome Android, touchez <em>⋮ → Ajouter à l&apos;écran d&apos;accueil</em>.
            </li>
          </ol>

          {onSwitchSpreadsheet && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="font-semibold text-slate-800">
                Ouvrir une autre Google Sheet (lien ou ID)
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={customSheetInput}
                  onChange={(e) => setCustomSheetInput(e.target.value)}
                  placeholder="Collez l'URL ou l'ID de votre Google Sheet..."
                  className="flex-1 min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                />
                <button
                  type="button"
                  disabled={!customSheetInput.trim() || isLoading}
                  onClick={() => {
                    if (customSheetInput.trim()) {
                      onSwitchSpreadsheet(customSheetInput.trim());
                      setCustomSheetInput('');
                    }
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Connecter cette Sheet
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filters & View Mode Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher une mission, un client, une date, une note..."
              className="w-full min-h-[44px] pl-10 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Effacer la recherche"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <select
            aria-label="Filtrer par mission"
            value={selectedMissionFilter}
            onChange={(e) => setSelectedMissionFilter(e.target.value)}
            className="min-h-[44px] px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 sm:max-w-[220px]"
          >
            <option value="all">Toutes les missions</option>
            {uniqueMissionNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('trips')}
              className={`flex-1 sm:flex-initial min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'trips'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Trajets
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by-mission')}
              className={`flex-1 sm:flex-initial min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'by-mission'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Par mission
            </button>
          </div>
        </div>

        {allYearTabs.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedYear('all')}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedYear === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Toutes les années
            </button>
            {allYearTabs.map((y) => (
              <button
                key={y.yearKey}
                type="button"
                onClick={() => setSelectedYear(y.yearKey)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedYear === y.yearKey
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {y.shortLabel}
              </button>
            ))}
          </div>
        )}

        {allMonthTabs.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedMonth('all')}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedMonth === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Tous les mois
            </button>
            {allMonthTabs.map((m) => (
              <button
                key={m.monthKey}
                type="button"
                onClick={() => setSelectedMonth(m.monthKey)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedMonth === m.monthKey
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {m.shortLabel}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Grouped Monthly Results */}
      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />
        </div>
      ) : groupedMonths.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-700">
            {trips.length === 0
              ? "Aucun trajet enregistré pour l'instant."
              : 'Aucun trajet ne correspond à ces filtres.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setSelectedYear('all');
                setSelectedMonth('all');
                setSelectedMissionFilter('all');
                setSearchQuery('');
              }}
              className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition-colors"
            >
              Réinitialiser les filtres
            </button>
          ) : (
            <p className="text-xs text-slate-500">
              Vos trajets validés apparaîtront ici regroupés par mois avec leurs liens photos Google Drive.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {yearSections.map((ys) => (
            <section key={ys.yearKey} className="space-y-2.5">
              {yearSections.length > 1 && (
                <div className="flex items-baseline justify-between px-1 gap-2 border-b border-slate-200 pb-1.5">
                  <h2 className="text-base font-bold text-slate-900">{ys.label}</h2>
                  <p className="text-xs text-slate-600 font-mono tabular-nums text-right">
                    {ys.tripCount} {ys.tripCount > 1 ? 'trajets' : 'trajet'}
                    <span aria-hidden="true"> · </span>
                    <span className="font-bold text-blue-700">
                      {ys.totalKm.toLocaleString('fr-FR')} km
                    </span>
                    {kmRateEur > 0 && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-semibold text-emerald-700">
                          {formatEur(ys.totalKm)}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              )}
              {ys.months.map((group) => (
                <div key={group.monthKey} className="space-y-2.5">
              <div className="flex items-baseline justify-between px-1 gap-2">
                <h3 className="text-sm font-bold text-slate-900">{group.monthLabel}</h3>
                <p className="text-xs text-slate-600 font-mono tabular-nums text-right">
                  {group.tripCount} {group.tripCount > 1 ? 'trajets' : 'trajet'}
                  <span aria-hidden="true"> · </span>
                  <span className="font-bold text-blue-700">
                    {group.totalKm.toLocaleString('fr-FR')} km
                  </span>
                  {kmRateEur > 0 && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="font-semibold text-emerald-700">
                        {formatEur(group.totalKm)}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {viewMode === 'by-mission'
                  ? group.byMission.map((summary) => (
                      <button
                        key={`${group.monthKey}-${summary.missionName}-${summary.client}`}
                        type="button"
                        onClick={() => {
                          setSelectedMonth(group.monthKey);
                          setSelectedMissionFilter(summary.missionName);
                          setViewMode('trips');
                        }}
                        className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors first:rounded-t-2xl last:rounded-b-2xl"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {summary.missionName}
                          </p>
                          <p className="text-xs text-slate-600 truncate mt-0.5">
                            {summary.client}
                            <span aria-hidden="true"> · </span>
                            {summary.tripCount}{' '}
                            {summary.tripCount > 1 ? 'trajets' : 'trajet'}
                            {summary.address ? ` · ${summary.address}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right font-mono tabular-nums">
                            <p className="text-sm sm:text-base font-bold text-blue-700">
                              {summary.totalKm.toLocaleString('fr-FR')} km
                            </p>
                            {kmRateEur > 0 && (
                              <p className="text-xs font-semibold text-emerald-700">
                                {formatEur(summary.totalKm)}
                              </p>
                            )}
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </div>
                      </button>
                    ))
                  : group.byDay.map((dayGroup) => (
                      <React.Fragment key={dayGroup.dayKey}>
                        <div className="px-4 sm:px-5 py-2 bg-slate-50 flex items-baseline justify-between gap-3 border-b border-slate-100">
                          <p className="text-xs font-semibold text-slate-700">{dayGroup.dayLabel}</p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {dayGroup.tripCount} {dayGroup.tripCount > 1 ? 'trajets' : 'trajet'}
                            <span aria-hidden="true"> · </span>
                            <span className="font-semibold text-blue-700">
                              {dayGroup.totalKm.toLocaleString('fr-FR')} km
                            </span>
                          </p>
                        </div>
                        {dayGroup.trips.map((trip) => (
                      <div
                        key={trip.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-baseline justify-between sm:justify-start gap-3">
                            <h4 className="text-sm font-bold text-slate-900 truncate">
                              {trip.missionName}
                            </h4>
                            <span className="font-mono tabular-nums text-sm font-bold text-blue-700 shrink-0 sm:hidden">
                              +{trip.distanceKm.toLocaleString('fr-FR')} km
                            </span>
                          </div>

                          <p className="text-xs text-slate-600 truncate">
                            {trip.date}
                            <span aria-hidden="true"> · </span>
                            {trip.client}
                            <span aria-hidden="true"> · </span>
                            {trip.address}
                          </p>

                          <p className="font-mono tabular-nums text-xs text-slate-500">
                            Départ {trip.startKm.toLocaleString('fr-FR')} km
                            <span aria-hidden="true"> / </span>
                            Arrivée {trip.endKm.toLocaleString('fr-FR')} km
                            {kmRateEur > 0 && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="text-emerald-700 font-semibold">
                                  {formatEur(trip.distanceKm)}
                                </span>
                              </>
                            )}
                          </p>

                          {trip.notes && (
                            <p className="text-xs text-slate-500 italic">Note : {trip.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                          <span className="hidden sm:inline font-mono tabular-nums text-base font-bold text-blue-700 mr-1">
                            +{trip.distanceKm.toLocaleString('fr-FR')} km
                          </span>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {trip.startPhotoUrl && (
                              <a
                                href={trip.startPhotoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <Camera className="w-3.5 h-3.5 text-slate-500" />
                                <span>Départ</span>
                              </a>
                            )}
                            {trip.endPhotoUrl && (
                              <a
                                href={trip.endPhotoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <Camera className="w-3.5 h-3.5 text-slate-500" />
                                <span>Arrivée</span>
                              </a>
                            )}
                            {onRepeatTrip && (
                              <button
                                type="button"
                                onClick={() => onRepeatTrip(trip)}
                                title="Relancer cette mission"
                                className="min-h-[40px] px-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                              >
                                <RotateCw className="w-3.5 h-3.5" />
                                <span>Refaire</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                        </React.Fragment>
                      ))}
              </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
