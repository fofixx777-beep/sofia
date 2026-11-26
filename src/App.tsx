import { useCallback, useEffect, useMemo, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Lock,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Unlock,
} from 'lucide-react';
import { AdminAuthModal } from './components/AdminAuthModal.tsx';
import { AirQualityPanel } from './components/AirQualityPanel.tsx';
import { GeminiChatPanel } from './components/GeminiChatPanel.tsx';
import { SpaceFormModal } from './components/SpaceFormModal.tsx';
import { SpaceMap } from './components/SpaceMap.tsx';
import {
  ACCESSIBILITY_OPTIONS,
  ACTIVITY_OPTIONS,
  type AirQualityReading,
  type Space,
  type SpaceInput,
} from './types.ts';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [spaces, setSpaces] = useState<Space[]>([]);
  const [spacesLoaded, setSpacesLoaded] = useState(false);
  const [spacesError, setSpacesError] = useState<string | null>(null);

  const [selectedSpaceId, setSelectedSpaceId] = useState<string | null>(null);

  // Filtros obligatorios por actividad, accesibilidad y búsqueda
  const [searchTerm, setSearchTerm] = useState('');
  const [activityFilter, setActivityFilter] = useState<string>('Todas');
  const [accessibilityFilter, setAccessibilityFilter] = useState<string>('Todas');

  // Panel de calidad del aire
  const [airQuality, setAirQuality] = useState<AirQualityReading | null>(null);
  const [airLoading, setAirLoading] = useState(false);
  const [airError, setAirError] = useState<string | null>(null);

  // Permisos de escritura en servidor (token en memoria)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authNeedsSetup, setAuthNeedsSetup] = useState(false);
  const [authConfiguredViaEnv, setAuthConfiguredViaEnv] = useState(false);

  // Modal CRUD y selector de coordenadas en el mapa
  const [formOpen, setFormOpen] = useState(false);
  const [editingSpace, setEditingSpace] = useState<Space | null>(null);
  const [isPickingLocation, setIsPickingLocation] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  const loadAuthStatus = useCallback(async (token: string | null) => {
    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/auth/status', { headers });
      if (!res.ok) return;
      const data = (await res.json()) as {
        needsSetup: boolean;
        configuredViaEnv: boolean;
        authenticated: boolean;
      };
      setAuthNeedsSetup(data.needsSetup);
      setAuthConfiguredViaEnv(data.configuredViaEnv);
      if (token && !data.authenticated) {
        setAdminToken(null);
      }
    } catch {
      // Estado se consultará al abrir el modal
    }
  }, []);

  const loadSpaces = useCallback(async () => {
    setSpacesError(null);
    try {
      const res = await fetch('/api/spaces');
      const data = (await res.json()) as { spaces?: Space[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo cargar el catálogo de espacios.');
      }
      const list = data.spaces ?? [];
      setSpaces(list);
      setSelectedSpaceId((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setSpacesError(err instanceof Error ? err.message : 'Error al consultar el catálogo.');
    } finally {
      setSpacesLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadSpaces();
    void loadAuthStatus(null);
  }, [loadSpaces, loadAuthStatus]);

  const filteredSpaces = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return spaces.filter((space) => {
      if (activityFilter !== 'Todas' && !space.activities.includes(activityFilter)) {
        return false;
      }
      if (
        accessibilityFilter !== 'Todas' &&
        !space.accessibility.includes(accessibilityFilter)
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        space.name,
        space.category,
        space.address,
        space.services.join(' '),
        space.activities.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [spaces, searchTerm, activityFilter, accessibilityFilter]);

  const selectedSpace = useMemo(
    () => spaces.find((s) => s.id === selectedSpaceId) ?? null,
    [spaces, selectedSpaceId]
  );

  const fetchAirQuality = useCallback(async (space: Space) => {
    setAirLoading(true);
    setAirError(null);
    try {
      const params = new URLSearchParams({
        lat: String(space.latitude),
        lng: String(space.longitude),
      });
      const res = await fetch(`/api/air-quality?${params.toString()}`);
      const data = (await res.json()) as AirQualityReading & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Error al consultar el servicio ambiental.');
      }
      if (data.quotaExceeded) {
        setQuotaExceeded(true);
      }
      setAirQuality(data);
    } catch (err) {
      setAirQuality(null);
      setAirError(err instanceof Error ? err.message : 'No se pudo obtener la calidad del aire.');
    } finally {
      setAirLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSpace) {
      void fetchAirQuality(selectedSpace);
    } else {
      setAirQuality(null);
    }
  }, [selectedSpace, fetchAirQuality]);

  const handleBootstrapSpaces = useCallback(async (inputs: SpaceInput[]) => {
    const res = await fetch('/api/spaces/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaces: inputs }),
    });
    const data = (await res.json()) as { spaces?: Space[]; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Error al inicializar los espacios.');
    }
    const list = data.spaces ?? [];
    setSpaces(list);
    if (list.length > 0) {
      setSelectedSpaceId(list[0].id);
    }
  }, []);

  const handleOpenCreate = () => {
    if (!adminToken) {
      void loadAuthStatus(null);
      setAuthModalOpen(true);
      return;
    }
    setEditingSpace(null);
    setPickedCoords(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (space: Space) => {
    if (!adminToken) {
      void loadAuthStatus(null);
      setAuthModalOpen(true);
      return;
    }
    setEditingSpace(space);
    setPickedCoords(null);
    setFormOpen(true);
  };

  const handleSaveSpace = async (input: SpaceInput) => {
    if (!adminToken) {
      throw new Error('Debes desbloquear los permisos de administrador.');
    }

    const isEdit = Boolean(editingSpace);
    const url = isEdit ? `/api/spaces/${editingSpace!.id}` : '/api/spaces';
    const method = isEdit ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(input),
    });
    const data = (await res.json()) as { space?: Space; error?: string };
    if (!res.ok || !data.space) {
      if (res.status === 401 || res.status === 403) {
        setAdminToken(null);
      }
      throw new Error(data.error || 'No se pudo guardar el espacio.');
    }

    const saved = data.space;
    setSpaces((prev) =>
      isEdit ? prev.map((item) => (item.id === saved.id ? saved : item)) : [...prev, saved]
    );
    setSelectedSpaceId(saved.id);
    setActionFeedback(isEdit ? 'Espacio actualizado correctamente.' : 'Nuevo espacio registrado.');
    setTimeout(() => setActionFeedback(null), 3500);
  };

  const handleDeleteSpace = async (id: string) => {
    if (!adminToken) {
      void loadAuthStatus(null);
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await fetch(`/api/spaces/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          setAdminToken(null);
        }
        throw new Error(data.error || 'No se pudo eliminar el espacio.');
      }
      setSpaces((prev) => {
        const next = prev.filter((item) => item.id !== id);
        if (selectedSpaceId === id) {
          setSelectedSpaceId(next[0]?.id ?? null);
        }
        return next;
      });
      setConfirmDeleteId(null);
      setActionFeedback('Espacio eliminado del catálogo.');
      setTimeout(() => setActionFeedback(null), 3500);
    } catch (err) {
      setSpacesError(err instanceof Error ? err.message : 'Error al eliminar el espacio.');
    }
  };

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['places', 'marker']}
      language="es"
      region="PY"
    >
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Top Bar Contract: 3 zonas exactas */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-8">
            <a
              href="#mapa-espacios"
              className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
            >
              GreenAir AI
            </a>

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <a
                href="#mapa-espacios"
                className="hover:text-emerald-700 transition-colors whitespace-nowrap shrink-0"
              >
                Explorar mapa
              </a>
              <a
                href="#catalogo-espacios"
                className="hover:text-emerald-700 transition-colors whitespace-nowrap shrink-0"
              >
                Catálogo
              </a>
              <a
                href="#air-quality-panel"
                className="hover:text-emerald-700 transition-colors whitespace-nowrap shrink-0"
              >
                Calidad del aire
              </a>
              <a
                href="#gemini-assistant"
                className="hover:text-emerald-700 transition-colors whitespace-nowrap shrink-0"
              >
                Asistente IA
              </a>
            </nav>

            <div className="flex items-center shrink-0">
              {adminToken ? (
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nuevo espacio
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void loadAuthStatus(null);
                    setAuthModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                  Modo administrador
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-8">
          {/* Encabezado principal */}
          <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-2 border-b border-slate-200">
            <div className="max-w-2xl">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                Parques urbanos, plazas y calidad del aire en tiempo real
              </h1>
              <p className="text-sm text-slate-600 mt-1.5">
                Explora espacios verdes en el mapa interactivo, filtra por actividad o accesibilidad, consulta mediciones ambientales reales y pregunta al asistente Gemini.
              </p>
            </div>

            {adminToken && (
              <div className="flex items-center gap-2 text-xs text-emerald-800">
                <Unlock className="w-3.5 h-3.5" />
                <span className="font-medium">Edición habilitada</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setAdminToken(null)}
                  className="underline hover:text-emerald-950"
                >
                  Bloquear
                </button>
              </div>
            )}
          </section>

          {actionFeedback && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
              {actionFeedback}
            </div>
          )}

          {/* Bloque principal: Mapa + Calidad del Aire + Asistente Gemini */}
          <section id="mapa-espacios" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">
              <SpaceMap
                spaces={filteredSpaces}
                selectedSpace={selectedSpace}
                onSelectSpace={(space) => setSelectedSpaceId(space.id)}
                spacesLoaded={spacesLoaded}
                onBootstrapSpaces={handleBootstrapSpaces}
                isPickingLocation={isPickingLocation}
                onPickLocation={(coords) => {
                  setPickedCoords(coords);
                  setIsPickingLocation(false);
                  setFormOpen(true);
                }}
                onQuotaExceeded={() => setQuotaExceeded(true)}
              />

              <AirQualityPanel
                selectedSpace={selectedSpace}
                reading={airQuality}
                loading={airLoading}
                error={airError}
                onRefresh={() => {
                  if (selectedSpace) void fetchAirQuality(selectedSpace);
                }}
              />
            </div>

            <div className="lg:col-span-5 lg:sticky lg:top-20">
              <GeminiChatPanel
                selectedSpace={selectedSpace}
                currentAirQuality={airQuality}
              />
            </div>
          </section>

          {/* Catálogo administrable con filtros obligatorios */}
          <section id="catalogo-espacios" className="space-y-4 pt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Catálogo de espacios al aire libre
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Mostrando {filteredSpaces.length} de {spaces.length} espacios registrados
                </p>
              </div>

              <div className="flex items-center gap-2">
                {adminToken && (
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar espacio
                  </button>
                )}
              </div>
            </div>

            {/* Barra de búsqueda y filtros por actividad y accesibilidad */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar por nombre, dirección o servicio..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="filter-activity" className="sr-only">
                  Filtrar por actividad
                </label>
                <select
                  id="filter-activity"
                  value={activityFilter}
                  onChange={(e) => setActivityFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="Todas">Actividad: Todas</option>
                  {ACTIVITY_OPTIONS.map((act) => (
                    <option key={act} value={act}>
                      Actividad: {act}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="filter-accessibility" className="sr-only">
                  Filtrar por accesibilidad
                </label>
                <select
                  id="filter-accessibility"
                  value={accessibilityFilter}
                  onChange={(e) => setAccessibilityFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="Todas">Accesibilidad: Todas</option>
                  {ACCESSIBILITY_OPTIONS.map((acc) => (
                    <option key={acc} value={acc}>
                      Accesibilidad: {acc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {spacesError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {spacesError}
              </div>
            )}

            {!spacesLoaded ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-44 rounded-xl border border-slate-200 bg-white animate-pulse p-5"
                  />
                ))}
              </div>
            ) : filteredSpaces.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">
                  No hay espacios que coincidan con los filtros seleccionados
                </p>
                <p className="text-xs text-slate-500">
                  Prueba limpiando el texto de búsqueda o cambiando los filtros de actividad y accesibilidad.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setActivityFilter('Todas');
                    setAccessibilityFilter('Todas');
                  }}
                  className="mt-2 px-3.5 py-1.5 text-xs font-medium text-emerald-800 border border-emerald-300 rounded-lg hover:bg-emerald-50"
                >
                  Restablecer filtros
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredSpaces.map((space) => {
                  const isSelected = selectedSpaceId === space.id;
                  return (
                    <article
                      key={space.id}
                      className={`bg-white rounded-xl border p-5 flex flex-col justify-between transition-colors ${
                        isSelected
                          ? 'border-emerald-700 ring-1 ring-emerald-700'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div>
                          <p className="text-xs text-slate-500">
                            {space.category} · {space.hours}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSpaceId(space.id);
                              document
                                .getElementById('mapa-espacios')
                                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className="text-left text-base font-bold text-slate-900 hover:text-emerald-700 transition-colors mt-0.5"
                          >
                            {space.name}
                          </button>
                        </div>

                        <p className="text-xs text-slate-600 flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                          <span>{space.address}</span>
                        </p>

                        <dl className="pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-700">
                          <div>
                            <dt className="inline font-semibold text-slate-800">Actividades: </dt>
                            <dd className="inline">
                              {space.activities.length > 0
                                ? space.activities.join(' · ')
                                : 'Uso recreativo general'}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold text-slate-800">Accesibilidad: </dt>
                            <dd className="inline">
                              {space.accessibility.length > 0
                                ? space.accessibility.join(' · ')
                                : 'Sin especificaciones registradas'}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold text-slate-800">Servicios: </dt>
                            <dd className="inline">
                              {space.services.length > 0
                                ? space.services.join(' · ')
                                : 'No especificados'}
                            </dd>
                          </div>
                          <div>
                            <dt className="inline font-semibold text-slate-800">Contacto: </dt>
                            <dd className="inline">{space.contact}</dd>
                          </div>
                        </dl>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-xs font-mono tabular-nums text-slate-500">
                          {space.latitude.toFixed(4)}, {space.longitude.toFixed(4)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedSpaceId(space.id)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-emerald-700 text-white'
                                : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                            }`}
                          >
                            {isSelected ? 'Seleccionado' : 'Ver aire'}
                          </button>

                          {adminToken && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(space)}
                                aria-label={`Editar ${space.name}`}
                                className="p-1.5 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-md transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>

                              {confirmDeleteId === space.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteSpace(space.id)}
                                    className="px-2 py-1 text-xs font-semibold bg-red-600 text-white rounded-md hover:bg-red-700"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(space.id)}
                                  aria-label={`Eliminar ${space.name}`}
                                  className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </main>

        <footer className="border-t border-slate-200 bg-white mt-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <p>GreenAir AI · Sistema web de parques urbanos, plazas y monitoreo ambiental</p>
            <p>Datos cartográficos vía Google Maps Platform · Asistencia vía Gemini API</p>
          </div>
        </footer>

        <SpaceFormModal
          open={formOpen}
          editingSpace={editingSpace}
          pickedCoords={pickedCoords}
          onRequestMapPick={() => {
            setFormOpen(false);
            setIsPickingLocation(true);
            document
              .getElementById('mapa-espacios')
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }}
          onClose={() => {
            setFormOpen(false);
            setIsPickingLocation(false);
          }}
          onSubmit={handleSaveSpace}
          onQuotaExceeded={() => setQuotaExceeded(true)}
        />

        <AdminAuthModal
          open={authModalOpen}
          needsSetup={authNeedsSetup}
          configuredViaEnv={authConfiguredViaEnv}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={(token) => {
            setAdminToken(token);
            setAuthNeedsSetup(false);
          }}
        />
      </div>
    </APIProvider>
  );
}
