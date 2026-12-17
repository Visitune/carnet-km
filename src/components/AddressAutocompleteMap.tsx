import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2, MapPin, Search } from 'lucide-react';

export interface SelectedAddressResult {
  address: string;
  placeId: string;
  location?: { lat: number; lng: number };
}

interface AddressAutocompleteMapProps {
  initialAddress?: string;
  initialPlaceId?: string;
  onSelectAddress: (result: SelectedAddressResult) => void;
  onAddressTextChange?: (text: string) => void;
  readOnlyMap?: boolean;
}

interface PhotonFeature {
  properties: {
    osm_type?: string;
    osm_id?: number;
    name?: string;
    housenumber?: string;
    street?: string;
    postcode?: string;
    city?: string;
    country?: string;
  };
  geometry: { coordinates: [number, number] }; // [lon, lat]
}

interface SuggestionItem {
  id: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  location: { lat: number; lng: number };
}

const DEFAULT_CENTER = { lat: 48.8566, lng: 2.3522 }; // Paris

function formatPhotonAddress(props: PhotonFeature['properties']): string {
  const streetLine = [props.street ? `${props.housenumber || ''} ${props.street}`.trim() : undefined, props.name && !props.street ? props.name : undefined]
    .filter(Boolean)
    .join(', ');
  const cityLine = [props.postcode, props.city, props.country].filter(Boolean).join(' ');
  return [streetLine, cityLine].filter(Boolean).join(', ');
}

async function geocodeQuery(query: string, bias?: { lat: number; lng: number }): Promise<SuggestionItem[]> {
  // Fusion de 2 sources gratuites et sans clé :
  // 1) Base Adresse Nationale (api-adresse.data.gouv.fr) : adresses françaises
  //    exactes au numéro de rue.
  // 2) Photon/OpenStreetMap : lieux-dits, hameaux, entreprises, international.
  const [banRes, photonRes] = await Promise.allSettled([
    geocodeBan(query),
    geocodePhoton(query, bias),
  ]);
  const items = [
    ...(banRes.status === 'fulfilled' ? banRes.value : []),
    ...(photonRes.status === 'fulfilled' ? photonRes.value : []),
  ];
  const seen = new Set<string>();
  const merged = items.filter((item) => {
    if (seen.has(item.fullText)) return false;
    seen.add(item.fullText);
    return true;
  });
  if (merged.length === 0 && banRes.status === 'rejected' && photonRes.status === 'rejected') {
    throw new Error('Service d’adresses momentanément indisponible.');
  }
  return merged;
}

interface BanFeature {
  properties: {
    label: string;
    name?: string;
    housenumber?: string;
    street?: string;
    postcode?: string;
    city?: string;
    context?: string;
    type?: string;
  };
  geometry: { coordinates: [number, number] }; // [lon, lat]
}

async function geocodeBan(query: string): Promise<SuggestionItem[]> {
  const params = new URLSearchParams({ q: query, limit: '6', autocomplete: '1' });
  const res = await fetch(`https://api-adresse.data.gouv.fr/search/?${params.toString()}`);
  if (!res.ok) {
    throw new Error('BAN indisponible.');
  }
  const data = (await res.json()) as { features?: BanFeature[] };
  const items: SuggestionItem[] = [];
  for (const feature of data.features || []) {
    const label = feature.properties.label;
    if (!label) continue;
    const [lon, lat] = feature.geometry.coordinates;
    items.push({
      id: `ban-${label}`,
      mainText:
        feature.properties.type === 'housenumber' || feature.properties.type === 'street'
          ? [feature.properties.housenumber, feature.properties.street || feature.properties.name]
              .filter(Boolean)
              .join(' ')
          : feature.properties.name || label,
      secondaryText: [feature.properties.postcode, feature.properties.city, feature.properties.context
        ? feature.properties.context.split(', ').slice(-1)[0]
        : undefined]
        .filter(Boolean)
        .join(' '),
      fullText: label,
      location: { lat, lng: lon },
    });
  }
  return items;
}

async function geocodePhoton(query: string, bias?: { lat: number; lng: number }): Promise<SuggestionItem[]> {
  const params = new URLSearchParams({ q: query, limit: '6', lang: 'fr' });
  if (bias) {
    params.set('lat', String(bias.lat));
    params.set('lon', String(bias.lng));
  }
  const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`);
  if (!res.ok) {
    throw new Error('Service d’adresses momentanément indisponible.');
  }
  const data = (await res.json()) as { features?: PhotonFeature[] };
  const seen = new Set<string>();
  const items: SuggestionItem[] = [];
  for (const feature of data.features || []) {
    const fullText = formatPhotonAddress(feature.properties);
    if (!fullText || seen.has(fullText)) continue;
    seen.add(fullText);
    const [lon, lat] = feature.geometry.coordinates;
    items.push({
      id: `${feature.properties.osm_type || 'x'}${feature.properties.osm_id || fullText}`,
      mainText: [feature.properties.housenumber, feature.properties.street, feature.properties.name]
        .filter(Boolean)
        .join(' '),
      secondaryText: [feature.properties.postcode, feature.properties.city, feature.properties.country]
        .filter(Boolean)
        .join(' '),
      fullText,
      location: { lat, lng: lon },
    });
  }
  return items;
}

export const AddressAutocompleteMap: React.FC<AddressAutocompleteMapProps> = ({
  initialAddress = '',
  initialPlaceId = '',
  onSelectAddress,
  onAddressTextChange,
  readOnlyMap = false,
}) => {
  const [query, setQuery] = useState(initialAddress);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [markerLocation, setMarkerLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const lastFetchedQueryRef = useRef<string>('');
  const lastAddressGeocodedRef = useRef<string>('');
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onSelectRef = useRef(onSelectAddress);
  onSelectRef.current = onSelectAddress;

  useEffect(() => {
    setQuery(initialAddress);
  }, [initialAddress]);

  // Init de la carte Leaflet (une seule fois)
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng],
      zoom: 6,
      zoomControl: true,
      attributionControl: true,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Déplace la carte et pose le marqueur quand une position est connue
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!markerLocation) return;
    map.setView([markerLocation.lat, markerLocation.lng], 15, { animate: true });
    if (markerRef.current) {
      markerRef.current.setLatLng([markerLocation.lat, markerLocation.lng]);
    } else {
      markerRef.current = L.marker([markerLocation.lat, markerLocation.lng]).addTo(map);
    }
  }, [markerLocation]);

  // Carte en lecture seule (fiche mission) : géocode l'adresse enregistrée pour placer le marqueur
  useEffect(() => {
    if (!readOnlyMap) return;
    const trimmed = initialAddress.trim();
    if (!trimmed || markerLocation) return;
    if (lastAddressGeocodedRef.current === trimmed) return;
    lastAddressGeocodedRef.current = trimmed;
    let cancelled = false;
    geocodeQuery(trimmed)
      .then((items) => {
        if (!cancelled && items.length > 0) {
          setMarkerLocation(items[0].location);
        }
      })
      .catch(() => {
        // Sans résultat, la carte reste centrée sur la France
      });
    return () => {
      cancelled = true;
    };
  }, [readOnlyMap, initialAddress, markerLocation]);

  // Autocomplétion Photon (OpenStreetMap) avec anti-rebond
  useEffect(() => {
    if (readOnlyMap) return;
    const trimmed = query.trim();

    if (trimmed.length < 3 || !showDropdown) {
      setSuggestions([]);
      return;
    }
    if (lastFetchedQueryRef.current === trimmed) {
      return;
    }

    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const items = await geocodeQuery(trimmed, markerLocation || undefined);
        lastFetchedQueryRef.current = trimmed;
        setSuggestions(items);
      } catch {
        lastFetchedQueryRef.current = trimmed;
        setSearchError('Impossible de charger les suggestions d’adresse.');
        setSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [query, showDropdown, readOnlyMap, markerLocation]);

  const handleChooseSuggestion = (item: SuggestionItem) => {
    setShowDropdown(false);
    setSuggestions([]);
    setSearchError(null);
    setQuery(item.fullText);
    lastFetchedQueryRef.current = item.fullText;
    setMarkerLocation(item.location);
    onSelectRef.current({
      address: item.fullText,
      placeId: item.id,
      location: item.location,
    });
  };

  return (
    <div className="space-y-3">
      {!readOnlyMap && (
        <div className="relative">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Adresse de la mission
          </label>
          <p className="text-[11px] text-slate-500 mb-1.5">
            Tape l'adresse exacte (n° + rue + ville). Pour un site précis non proposé (usine,
            mairie…), saisis simplement son adresse complète puis valide.
          </p>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                const next = e.target.value;
                setQuery(next);
                setShowDropdown(true);
                if (onAddressTextChange) {
                  onAddressTextChange(next);
                }
              }}
              onFocus={() => {
                if (query.trim().length >= 3) setShowDropdown(true);
              }}
              placeholder="Ex : 10 Rue de la Paix, Paris..."
              className="w-full min-h-[48px] pl-10 pr-10 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
            {isSearching && (
              <Loader2 className="w-4 h-4 text-blue-700 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
            )}
          </div>

          {searchError && <p className="text-xs text-amber-800 mt-1.5">{searchError}</p>}

          {showDropdown && suggestions.length > 0 && (
            <ul
              role="listbox"
              className="mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100 max-h-60 overflow-y-auto z-30"
            >
              {suggestions.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleChooseSuggestion(item)}
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-left flex items-start gap-2.5 hover:bg-blue-50 active:bg-blue-100 transition-colors"
                  >
                    <MapPin className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.mainText}</p>
                      {item.secondaryText && (
                        <p className="text-xs text-slate-500 truncate">{item.secondaryText}</p>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="w-full h-44 sm:h-52 rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 relative">
        <div ref={mapContainerRef} className="absolute inset-0 z-10" />
      </div>
    </div>
  );
};
