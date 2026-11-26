/// <reference types="google.maps" />
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Search, X } from 'lucide-react';
import {
  ACCESSIBILITY_OPTIONS,
  ACTIVITY_OPTIONS,
  SERVICE_OPTIONS,
  SPACE_CATEGORIES,
  type Space,
  type SpaceInput,
} from '../types.ts';

interface SpaceFormModalProps {
  open: boolean;
  editingSpace: Space | null;
  pickedCoords: { lat: number; lng: number } | null;
  onRequestMapPick: () => void;
  onClose: () => void;
  onSubmit: (input: SpaceInput) => Promise<void>;
  onQuotaExceeded: () => void;
}

export function SpaceFormModal({
  open,
  editingSpace,
  pickedCoords,
  onRequestMapPick,
  onClose,
  onSubmit,
  onQuotaExceeded,
}: SpaceFormModalProps) {
  const placesLib = useMapsLibrary('places');

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(SPACE_CATEGORIES[0]);
  const [address, setAddress] = useState('');
  const [contact, setContact] = useState('');
  const [latitude, setLatitude] = useState('-25.2867');
  const [longitude, setLongitude] = useState('-57.6270');
  const [hours, setHours] = useState('06:00 - 21:00');
  const [description, setDescription] = useState('');
  const [activities, setActivities] = useState<string[]>(['Caminata']);
  const [accessibility, setAccessibility] = useState<string[]>([]);
  const [services, setServices] = useState<string[]>(['Bancos y sombra']);
  const [placeId, setPlaceId] = useState<string | undefined>(undefined);
  const [source, setSource] = useState<string>('Registro manual');

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingSpace) {
      setName(editingSpace.name);
      setCategory(editingSpace.category);
      setAddress(editingSpace.address);
      setContact(editingSpace.contact);
      setLatitude(String(editingSpace.latitude));
      setLongitude(String(editingSpace.longitude));
      setHours(editingSpace.hours);
      setDescription(editingSpace.description);
      setActivities(editingSpace.activities);
      setAccessibility(editingSpace.accessibility);
      setServices(editingSpace.services);
      setPlaceId(editingSpace.placeId);
      setSource(editingSpace.source);
    } else {
      setName('');
      setCategory(SPACE_CATEGORIES[0]);
      setAddress('');
      setContact('');
      setLatitude('-25.2867');
      setLongitude('-57.6270');
      setHours('06:00 - 21:00');
      setDescription('');
      setActivities(['Caminata']);
      setAccessibility([]);
      setServices(['Bancos y sombra']);
      setPlaceId(undefined);
      setSource('Registro manual');
    }
    setSearchQuery('');
    setSuggestions([]);
    setError(null);
  }, [open, editingSpace]);

  useEffect(() => {
    if (pickedCoords && open) {
      setLatitude(String(pickedCoords.lat));
      setLongitude(String(pickedCoords.lng));
    }
  }, [pickedCoords, open]);

  // Google Places Autocomplete (New) con AutocompleteSessionToken
  useEffect(() => {
    if (!open || !placesLib) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      return;
    }

    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      void placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current ?? undefined,
        language: 'es',
        region: 'py',
      })
        .then((res) => {
          if (!cancelled) {
            setSuggestions(res.suggestions);
          }
        })
        .catch((err) => {
          const msg = String(err);
          if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
            onQuotaExceeded();
          }
          if (!cancelled) setSuggestions([]);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, placesLib, searchQuery, onQuotaExceeded]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'regularOpeningHours',
            'nationalPhoneNumber',
            'accessibilityOptions',
          ],
        });

        if (place.displayName) setName(place.displayName);
        if (place.formattedAddress) setAddress(place.formattedAddress);
        if (place.location) {
          setLatitude(place.location.lat().toFixed(6));
          setLongitude(place.location.lng().toFixed(6));
        }
        if (place.nationalPhoneNumber) setContact(place.nationalPhoneNumber);
        if (place.regularOpeningHours?.weekdayDescriptions?.[0]) {
          setHours(place.regularOpeningHours.weekdayDescriptions[0]);
        }
        if (place.accessibilityOptions?.hasWheelchairAccessibleEntrance) {
          setAccessibility((prev) =>
            prev.includes('Senderos accesibles')
              ? prev
              : [...prev, 'Senderos accesibles', 'Rampas de acceso']
          );
        }
        setPlaceId(place.id);
        setSource('Google Places API');
        setSearchQuery('');
        setSuggestions([]);
        sessionTokenRef.current = null;
      } catch (err) {
        const msg = String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
          onQuotaExceeded();
        }
        setError('No se pudieron recuperar los detalles del lugar seleccionado.');
      }
    },
    [onQuotaExceeded]
  );

  const toggleItem = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((i) => i !== value) : [...list, value]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    if (!name.trim() || !address.trim()) {
      setError('Nombre y dirección son campos obligatorios.');
      return;
    }
    if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90) {
      setError('Ingresa una latitud válida (-90 a 90).');
      return;
    }
    if (!Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180) {
      setError('Ingresa una longitud válida (-180 a 180).');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        category,
        address: address.trim(),
        contact: contact.trim() || 'Sin contacto registrado',
        latitude: latNum,
        longitude: lngNum,
        hours: hours.trim() || '06:00 - 21:00',
        activities,
        accessibility,
        services,
        description: description.trim(),
        placeId,
        source,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el espacio.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4 z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {editingSpace ? 'Modificar espacio recreativo' : 'Registrar nuevo espacio'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Completa los datos manualmente o busca un lugar real con Google Places.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar formulario"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Buscador Google Places Autocomplete */}
          {placesLib && (
            <div className="relative">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Autocompletar desde Google Maps Places
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ej. Parque Ñu Guasú, Parque Carlos Antonio López..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
              {suggestions.length > 0 && (
                <ul className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-52 overflow-y-auto divide-y divide-slate-100">
                  {suggestions.map((s, idx) => (
                    <li key={s.placePrediction?.placeId ?? idx}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSuggestion(s)}
                        className="w-full text-left px-3 py-2.5 text-xs hover:bg-emerald-50 transition-colors flex items-start gap-2"
                      >
                        <MapPin className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                        <span className="text-slate-800">{s.placePrediction?.text.text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nombre del espacio *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Parque Urbano..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Categoría</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {SPACE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Dirección *</label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Av. Santísima Trinidad..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Contacto</label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Teléfono o dependencia"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Latitud *</label>
              <input
                type="number"
                step="any"
                required
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Longitud *</label>
              <input
                type="number"
                step="any"
                required
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <button
              type="button"
              onClick={onRequestMapPick}
              className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-700" />
              Elegir en mapa
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Horarios</label>
            <input
              type="text"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              placeholder="Ej. Lunes a domingo, 06:00 a 21:00"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Actividades</label>
            <div className="flex flex-wrap gap-2">
              {ACTIVITY_OPTIONS.map((item) => {
                const active = activities.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleItem(activities, item, setActivities)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Accesibilidad</label>
            <div className="flex flex-wrap gap-2">
              {ACCESSIBILITY_OPTIONS.map((item) => {
                const active = accessibility.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleItem(accessibility, item, setAccessibility)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Servicios</label>
            <div className="flex flex-wrap gap-2">
              {SERVICE_OPTIONS.map((item) => {
                const active = services.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleItem(services, item, setServices)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Descripción</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Características del entorno natural, sombra o recomendaciones de visita..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Guardando...' : editingSpace ? 'Guardar cambios' : 'Crear espacio'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
