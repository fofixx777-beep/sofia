/// <reference types="google.maps" />
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, MapPin, RefreshCw, Wind } from 'lucide-react';
import type { Space, SpaceInput } from '../types.ts';

interface SpaceMapProps {
  spaces: Space[];
  selectedSpace: Space | null;
  onSelectSpace: (space: Space) => void;
  spacesLoaded: boolean;
  onBootstrapSpaces: (inputs: SpaceInput[]) => Promise<void>;
  isPickingLocation: boolean;
  onPickLocation: (coords: { lat: number; lng: number }) => void;
  onQuotaExceeded: () => void;
}

const DEFAULT_CENTER = { lat: -25.2867, lng: -57.6270 };

interface MarkerItemProps {
  space: Space;
  isSelected: boolean;
  onSelect: (space: Space) => void;
  onInspectAirQuality: (space: Space) => void;
}

function SpaceMarkerItem({
  space,
  isSelected,
  onSelect,
  onInspectAirQuality,
}: MarkerItemProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    if (!isSelected) {
      setInfoOpen(false);
    }
  }, [isSelected]);

  const handleClick = useCallback(() => {
    onSelect(space);
    setInfoOpen(true);
  }, [onSelect, space]);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: space.latitude, lng: space.longitude }}
        title={space.name}
        onClick={handleClick}
      >
        <Pin
          background={isSelected ? '#15803d' : '#0f766e'}
          borderColor={isSelected ? '#052e16' : '#134e4a'}
          glyphColor="#ffffff"
          scale={isSelected ? 1.25 : 1}
        />
      </AdvancedMarker>

      {isSelected && infoOpen && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={290}
          onCloseClick={() => setInfoOpen(false)}
        >
          <div className="p-1 text-slate-900 font-sans">
            <p className="text-xs font-medium text-emerald-700">{space.category}</p>
            <h4 className="text-sm font-bold text-slate-900 mt-0.5">{space.name}</h4>
            <p className="text-xs text-slate-600 mt-1">{space.address}</p>
            <div className="mt-2 pt-2 border-t border-slate-200 space-y-1 text-xs text-slate-700">
              <p>
                <span className="font-semibold">Horario:</span> {space.hours}
              </p>
              <p>
                <span className="font-semibold">Contacto:</span> {space.contact}
              </p>
              {space.accessibility.length > 0 && (
                <p>
                  <span className="font-semibold">Accesibilidad:</span>{' '}
                  {space.accessibility.join(' · ')}
                </p>
              )}
              {space.activities.length > 0 && (
                <p>
                  <span className="font-semibold">Actividades:</span>{' '}
                  {space.activities.slice(0, 3).join(' · ')}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onInspectAirQuality(space)}
              className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors"
            >
              <Wind className="w-3.5 h-3.5" />
              Ver calidad del aire
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function mapPlaceToSpaceInput(place: google.maps.places.Place): SpaceInput | null {
  if (!place.location || !place.displayName) return null;

  const name = place.displayName;
  const lower = name.toLowerCase();
  const category = lower.includes('plaza')
    ? 'Plaza'
    : lower.includes('costanera') || lower.includes('bahía')
    ? 'Costanera'
    : lower.includes('botánico') || lower.includes('reserva')
    ? 'Reserva ecológica'
    : 'Parque urbano';

  const hours =
    place.regularOpeningHours?.weekdayDescriptions?.[0] ?? '06:00 - 21:00 (Abierto al público)';

  const accessibility: string[] = [];
  if (place.accessibilityOptions?.hasWheelchairAccessibleEntrance) {
    accessibility.push('Senderos accesibles', 'Rampas de acceso');
  }
  if (place.accessibilityOptions?.hasWheelchairAccessibleParking) {
    accessibility.push('Estacionamiento accesible');
  }
  if (place.accessibilityOptions?.hasWheelchairAccessibleRestroom) {
    accessibility.push('Baños adaptados');
  }

  const activities =
    category === 'Plaza'
      ? ['Caminata', 'Yoga y descanso', 'Juegos infantiles']
      : category === 'Reserva ecológica'
      ? ['Caminata', 'Observación de aves', 'Yoga y descanso']
      : ['Caminata', 'Running', 'Ciclismo', 'Picnic'];

  const services = ['Bancos y sombra', 'Iluminación nocturna'];
  if (category !== 'Plaza') {
    services.push('Bebederos', 'Seguridad');
  }

  return {
    name,
    category,
    address: place.formattedAddress ?? 'Asunción, Paraguay',
    contact: place.nationalPhoneNumber ?? 'Municipalidad / Administración local',
    latitude: Number(place.location.lat().toFixed(6)),
    longitude: Number(place.location.lng().toFixed(6)),
    hours,
    activities,
    accessibility,
    services,
    description: `Espacio al aire libre registrado mediante Google Places API (${category.toLowerCase()}).`,
    placeId: place.id,
    source: 'Google Places API',
  };
}

export function SpaceMap({
  spaces,
  selectedSpace,
  onSelectSpace,
  spacesLoaded,
  onBootstrapSpaces,
  isPickingLocation,
  onPickLocation,
  onQuotaExceeded,
}: SpaceMapProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const loadingStatus = useApiLoadingStatus();

  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const bootstrappedRef = useRef(false);

  const discoverParksFromPlaces = useCallback(async () => {
    if (!placesLib) return;
    setDiscovering(true);
    setDiscoverError(null);
    try {
      const request: google.maps.places.SearchByTextRequest = {
        textQuery: 'parques urbanos y plazas públicas en Asunción Paraguay',
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'regularOpeningHours',
          'nationalPhoneNumber',
          'accessibilityOptions',
          'types',
        ],
        maxResultCount: 8,
        language: 'es',
        region: 'py',
      };

      const { places } = await placesLib.Place.searchByText(request);
      const mapped = places
        .map(mapPlaceToSpaceInput)
        .filter((item): item is SpaceInput => item !== null);

      if (mapped.length === 0) {
        setDiscoverError('No se encontraron espacios mediante Google Places para esta zona.');
      } else {
        await onBootstrapSpaces(mapped);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
        onQuotaExceeded();
      }
      setDiscoverError('No se pudieron obtener parques automáticamente desde Google Places.');
    } finally {
      setDiscovering(false);
    }
  }, [placesLib, onBootstrapSpaces, onQuotaExceeded]);

  // Si el catálogo está vacío al iniciar, descubre automáticamente >= 5 espacios reales vía Places API (New)
  useEffect(() => {
    if (!spacesLoaded || !placesLib || bootstrappedRef.current) return;
    if (spaces.length === 0) {
      bootstrappedRef.current = true;
      void discoverParksFromPlaces();
    }
  }, [spacesLoaded, placesLib, spaces.length, discoverParksFromPlaces]);

  // Centrar cámara cuando cambia el espacio seleccionado
  useEffect(() => {
    if (!map || !selectedSpace) return;
    map.panTo({ lat: selectedSpace.latitude, lng: selectedSpace.longitude });
    const currentZoom = map.getZoom();
    if (typeof currentZoom === 'number' && currentZoom < 14) {
      map.setZoom(14);
    }
  }, [map, selectedSpace]);

  const handleInspectAirQuality = useCallback((space: Space) => {
    onSelectSpace(space);
    const panel = document.getElementById('air-quality-panel');
    panel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [onSelectSpace]);

  const hasApiError =
    loadingStatus === APILoadingStatus.FAILED || loadingStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <div className="relative w-full h-[380px] lg:h-[520px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      {hasApiError ? (
        <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center bg-slate-50">
          <MapPin className="w-8 h-8 text-slate-400 mb-3" />
          <p className="text-sm font-semibold text-slate-900">
            No se pudo cargar Google Maps en este momento
          </p>
          <p className="text-xs text-slate-600 mt-1 max-w-md">
            Verifica la clave de Google Maps Platform o la cuota disponible. El catálogo, los filtros y el panel ambiental siguen operativos.
          </p>
        </div>
      ) : (
        <GoogleMap
          defaultCenter={DEFAULT_CENTER}
          defaultZoom={12}
          mapId="DEMO_MAP_ID"
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
          onClick={(ev) => {
            if (isPickingLocation && ev.detail.latLng) {
              onPickLocation({
                lat: Number(ev.detail.latLng.lat.toFixed(6)),
                lng: Number(ev.detail.latLng.lng.toFixed(6)),
              });
            }
          }}
        >
          {spaces.map((space) => (
            <SpaceMarkerItem
              key={space.id}
              space={space}
              isSelected={selectedSpace?.id === space.id}
              onSelect={onSelectSpace}
              onInspectAirQuality={handleInspectAirQuality}
            />
          ))}
        </GoogleMap>
      )}

      {/* Barra superior discreta sobre el mapa */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm flex items-center gap-2 text-xs text-slate-700">
          <Compass className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span className="font-medium tabular-nums">
            {spaces.length} {spaces.length === 1 ? 'ubicación visible' : 'ubicaciones en el mapa'}
          </span>
          {spaces.length < 5 && (
            <span className="text-amber-700 font-medium">· Mínimo sugerido: 5</span>
          )}
        </div>

        {spaces.length === 0 && !discovering && placesLib && (
          <button
            type="button"
            onClick={() => void discoverParksFromPlaces()}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold shadow-sm hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Cargar parques con Google Places
          </button>
        )}
      </div>

      {isPickingLocation && (
        <div className="absolute bottom-3 left-3 right-3 bg-emerald-900/95 text-white text-xs px-3.5 py-2 rounded-lg shadow-md flex items-center justify-between gap-2">
          <span>Haz clic sobre el mapa para asignar latitud y longitud al espacio.</span>
        </div>
      )}

      {discovering && (
        <div className="absolute bottom-3 left-3 bg-white/95 border border-slate-200 text-slate-800 text-xs px-3 py-2 rounded-lg shadow-sm flex items-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-700" />
          <span>Cargando parques reales desde Google Places API...</span>
        </div>
      )}

      {discoverError && (
        <div className="absolute bottom-3 left-3 right-3 bg-amber-50 border border-amber-200 text-amber-900 text-xs px-3 py-2 rounded-lg shadow-sm">
          {discoverError}
        </div>
      )}
    </div>
  );
}
