import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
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

type PlacesLib = NonNullable<ReturnType<typeof useMapsLibrary<'places'>>>;
type PlacePredictionType = NonNullable<
  Awaited<
    ReturnType<PlacesLib['AutocompleteSuggestion']['fetchAutocompleteSuggestions']>
  >['suggestions'][number]['placePrediction']
>;
type SessionTokenType = InstanceType<PlacesLib['AutocompleteSessionToken']>;

interface PredictionItem {
  id: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  prediction: PlacePredictionType;
}

function isQuotaError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.toLowerCase().includes('quota')
  );
}

const MapViewportController: React.FC<{
  targetLocation: { lat: number; lng: number } | null;
}> = ({ targetLocation }) => {
  const map = useMap();

  useEffect(() => {
    if (!map || !targetLocation) return;
    map.panTo(targetLocation);
    map.setZoom(15);
  }, [map, targetLocation?.lat, targetLocation?.lng]);

  return null;
};

export const AddressAutocompleteMap: React.FC<AddressAutocompleteMapProps> = ({
  initialAddress = '',
  initialPlaceId = '',
  onSelectAddress,
  onAddressTextChange,
  readOnlyMap = false,
}) => {
  const placesLibrary = useMapsLibrary('places');
  const [query, setQuery] = useState(initialAddress);
  const [predictions, setPredictions] = useState<PredictionItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [markerLocation, setMarkerLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const sessionTokenRef = useRef<SessionTokenType | null>(null);
  const lastFetchedQueryRef = useRef<string>('');
  const lastResolvedPlaceIdRef = useRef<string>('');
  const onSelectRef = useRef(onSelectAddress);
  onSelectRef.current = onSelectAddress;

  useEffect(() => {
    setQuery(initialAddress);
  }, [initialAddress]);

  // Resolve initial Place ID location on demand (no persistent lat/lng caching needed)
  useEffect(() => {
    if (!placesLibrary || !initialPlaceId) return;
    if (lastResolvedPlaceIdRef.current === initialPlaceId) return;

    let cancelled = false;
    const place = new placesLibrary.Place({ id: initialPlaceId });
    place
      .fetchFields({ fields: ['location', 'formattedAddress'] })
      .then(() => {
        if (cancelled) return;
        lastResolvedPlaceIdRef.current = initialPlaceId;
        if (place.location) {
          setMarkerLocation({
            lat: place.location.lat(),
            lng: place.location.lng(),
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        lastResolvedPlaceIdRef.current = initialPlaceId;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [placesLibrary, initialPlaceId]);

  // Debounced Places API (New) AutocompleteSuggestion
  useEffect(() => {
    if (readOnlyMap || !placesLibrary) return;
    const trimmed = query.trim();

    if (trimmed.length < 3 || !showDropdown) {
      setPredictions([]);
      return;
    }

    if (lastFetchedQueryRef.current === trimmed) {
      return;
    }

    const timer = window.setTimeout(async () => {
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new placesLibrary.AutocompleteSessionToken();
      }
      setIsSearching(true);
      setSearchError(null);
      try {
        const { suggestions } =
          await placesLibrary.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            sessionToken: sessionTokenRef.current,
          });
        lastFetchedQueryRef.current = trimmed;
        const mapped: PredictionItem[] = [];
        for (const s of suggestions) {
          const pp = s.placePrediction;
          if (!pp) continue;
          mapped.push({
            id: pp.placeId,
            mainText: pp.mainText?.toString() || pp.text.toString(),
            secondaryText: pp.secondaryText?.toString() || '',
            fullText: pp.text.toString(),
            prediction: pp,
          });
        }
        setPredictions(mapped);
      } catch (err: unknown) {
        lastFetchedQueryRef.current = trimmed;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setSearchError('Quota Google Maps temporairement atteint.');
        } else {
          setSearchError("Impossible de charger les suggestions d'adresse.");
        }
        setPredictions([]);
      } finally {
        setIsSearching(false);
      }
    }, 320);

    return () => window.clearTimeout(timer);
  }, [query, placesLibrary, showDropdown, readOnlyMap]);

  const handleChoosePrediction = async (item: PredictionItem) => {
    if (!placesLibrary) return;
    setShowDropdown(false);
    setPredictions([]);
    setIsSearching(true);
    setSearchError(null);

    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location'],
      });
      // Refresh session token after completing a Place Details session
      sessionTokenRef.current = new placesLibrary.AutocompleteSessionToken();

      const formatted = place.formattedAddress || item.fullText;
      const loc = place.location
        ? { lat: place.location.lat(), lng: place.location.lng() }
        : undefined;

      setQuery(formatted);
      lastFetchedQueryRef.current = formatted;
      lastResolvedPlaceIdRef.current = place.id || item.id;

      if (loc) {
        setMarkerLocation(loc);
      }

      onSelectRef.current({
        address: formatted,
        placeId: place.id || item.id,
        location: loc,
      });
    } catch (err: unknown) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError("Impossible de récupérer les détails de cette adresse.");
    } finally {
      setIsSearching(false);
    }
  };

  const defaultCenter = markerLocation || { lat: 48.8566, lng: 2.3522 };

  return (
    <div className="space-y-3">
      {!readOnlyMap && (
        <div className="relative">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Adresse de la mission (Google Maps)
          </label>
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

          {searchError && (
            <p className="text-xs text-amber-800 mt-1.5">{searchError}</p>
          )}

          {showDropdown && predictions.length > 0 && (
            <ul
              role="listbox"
              className="mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100 max-h-60 overflow-y-auto z-30"
            >
              {predictions.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void handleChoosePrediction(item)}
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-left flex items-start gap-2.5 hover:bg-blue-50 active:bg-blue-100 transition-colors"
                  >
                    <MapPin className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {item.mainText}
                      </p>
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
        <GoogleMap
          defaultCenter={defaultCenter}
          defaultZoom={markerLocation ? 15 : 6}
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          gestureHandling="cooperative"
          disableDefaultUI={true}
          zoomControl={true}
        >
          <MapViewportController targetLocation={markerLocation} />
          {markerLocation && <AdvancedMarker position={markerLocation} />}
        </GoogleMap>
      </div>
    </div>
  );
};
