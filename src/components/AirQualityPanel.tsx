import { useMemo, useState } from 'react';
import { Activity, AlertTriangle, Clock, RefreshCw, ShieldCheck, Wind } from 'lucide-react';
import type { AirQualityReading, Space } from '../types.ts';

interface AirQualityPanelProps {
  selectedSpace: Space | null;
  reading: AirQualityReading | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

type ActivityProfile = 'suave' | 'moderado' | 'intenso';

function getAqiVisualState(aqi: number | null): {
  label: string;
  textClass: string;
  surfaceClass: string;
} {
  if (aqi === null) {
    return {
      label: 'Sin índice',
      textClass: 'text-slate-700',
      surfaceClass: 'bg-slate-50 border-slate-200',
    };
  }
  if (aqi <= 50) {
    return {
      label: 'Óptima / Buena',
      textClass: 'text-emerald-800',
      surfaceClass: 'bg-emerald-50 border-emerald-200',
    };
  }
  if (aqi <= 100) {
    return {
      label: 'Moderada',
      textClass: 'text-amber-800',
      surfaceClass: 'bg-amber-50 border-amber-200',
    };
  }
  return {
    label: 'Precaución / Elevada',
    textClass: 'text-red-800',
    surfaceClass: 'bg-red-50 border-red-200',
  };
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Sin fecha reportada';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-PY', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function AirQualityPanel({
  selectedSpace,
  reading,
  loading,
  error,
  onRefresh,
}: AirQualityPanelProps) {
  const [activityProfile, setActivityProfile] = useState<ActivityProfile>('suave');

  // Módulo adicional de cálculo dinámico: Índice de Aptitud Recreativa al Aire Libre
  const dynamicAptitude = useMemo(() => {
    if (!selectedSpace || !reading || !reading.available || reading.aqi === null) {
      return null;
    }

    const aqi = reading.aqi;
    const baseAirScore = Math.max(0, Math.min(100, 100 - aqi * 0.65));
    const accessibilityBonus = Math.min(12, selectedSpace.accessibility.length * 4);
    const serviceBonus = Math.min(8, selectedSpace.services.length * 2);

    const intensityPenalty =
      activityProfile === 'intenso' && aqi > 75
        ? 18
        : activityProfile === 'moderado' && aqi > 100
        ? 12
        : 0;

    const finalScore = Math.round(
      Math.max(5, Math.min(100, baseAirScore * 0.8 + accessibilityBonus + serviceBonus - intensityPenalty))
    );

    const windowMinutes =
      aqi <= 50
        ? activityProfile === 'intenso'
          ? '90–120 min'
          : 'Sin restricción horaria'
        : aqi <= 100
        ? activityProfile === 'intenso'
          ? '45–60 min'
          : '60–90 min'
        : activityProfile === 'intenso'
        ? '15–20 min (baja intensidad)'
        : '30–40 min con pausas';

    const verdict =
      finalScore >= 75
        ? 'Condición altamente favorable'
        : finalScore >= 50
        ? 'Condición aceptable con moderación'
        : 'Condición limitada — reducir exposición';

    return { finalScore, windowMinutes, verdict };
  }, [selectedSpace, reading, activityProfile]);

  const visual = getAqiVisualState(reading?.aqi ?? null);

  return (
    <section
      id="air-quality-panel"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Panel de calidad del aire</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {selectedSpace
              ? `Lectura ambiental en tiempo real para ${selectedSpace.name}`
              : 'Selecciona un espacio en el mapa o catálogo para consultar su aire.'}
          </p>
        </div>

        {selectedSpace && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        )}
      </div>

      {!selectedSpace && (
        <div className="p-6 rounded-lg border border-dashed border-slate-200 text-center text-xs text-slate-500">
          Haz clic en cualquier marcador del mapa o tarjeta del catálogo para consultar la API ambiental.
        </div>
      )}

      {selectedSpace && loading && (
        <div className="p-6 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center gap-2.5 text-xs text-slate-700">
          <RefreshCw className="w-4 h-4 animate-spin text-emerald-700" />
          <span>Consultando estación y modelo ambiental para las coordenadas seleccionadas...</span>
        </div>
      )}

      {selectedSpace && !loading && error && (
        <div className="p-4 rounded-lg border border-red-200 bg-red-50 flex items-start gap-2.5 text-xs text-red-900">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Error al consultar la API ambiental</p>
            <p className="mt-0.5 text-red-800">{error}</p>
          </div>
        </div>
      )}

      {selectedSpace && !loading && !error && reading && !reading.available && (
        <div className="p-4 rounded-lg border border-amber-200 bg-amber-50 flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Sin cobertura de calidad del aire</p>
            <p className="mt-0.5">{reading.coverageMessage}</p>
            <p className="mt-1 text-amber-800">Fuente consultada: {reading.source}</p>
          </div>
        </div>
      )}

      {selectedSpace && !loading && !error && reading && reading.available && (
        <div className="space-y-4">
          <div className={`p-4 rounded-lg border ${visual.surfaceClass} flex flex-wrap items-center justify-between gap-4`}>
            <div>
              <p className="text-xs font-medium text-slate-600">
                {reading.aqiScale ?? 'Índice de Calidad del Aire'}
              </p>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className={`text-3xl font-bold font-mono tabular-nums ${visual.textClass}`}>
                  {reading.aqi !== null ? reading.aqi : 'N/D'}
                </span>
                <span className={`text-sm font-semibold ${visual.textClass}`}>
                  {reading.category ?? visual.label}
                </span>
              </div>
              {reading.dominantPollutant && (
                <p className="text-xs text-slate-700 mt-1">
                  Contaminante principal: <span className="font-semibold">{reading.dominantPollutant}</span>
                </p>
              )}
            </div>

            <div className="text-xs text-slate-600 space-y-1 text-left sm:text-right">
              <p className="flex items-center sm:justify-end gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>{formatDateTime(reading.timestamp)}</span>
              </p>
              <p className="font-medium text-slate-700">Fuente: {reading.source}</p>
            </div>
          </div>

          {reading.pollutants.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Concentración de partículas y gases medidos
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {reading.pollutants.map((p) => (
                  <div
                    key={p.code}
                    className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70"
                  >
                    <p className="text-xs font-medium text-slate-600">{p.name}</p>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                      {p.value}{' '}
                      <span className="text-xs font-normal text-slate-500">{p.unit}</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {reading.healthRecommendation && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <p>{reading.healthRecommendation}</p>
            </div>
          )}

          {/* Módulo adicional de cálculo dinámico */}
          {dynamicAptitude && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-emerald-700" />
                  <h4 className="text-xs font-bold text-slate-900">
                    Cálculo dinámico: Aptitud recreativa al aire libre
                  </h4>
                </div>
                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'suave', label: 'Paseo / Familia' },
                      { id: 'moderado', label: 'Caminata' },
                      { id: 'intenso', label: 'Running / Bici' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setActivityProfile(opt.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        activityProfile === opt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                  <p className="text-slate-500">Aptitud calculada</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-emerald-800 mt-0.5">
                    {dynamicAptitude.finalScore} / 100
                  </p>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                  <p className="text-slate-500">Ventana recomendada</p>
                  <p className="text-sm font-semibold text-slate-900 mt-1">
                    {dynamicAptitude.windowMinutes}
                  </p>
                </div>
                <div className="p-3 rounded-lg border border-slate-200 bg-white">
                  <p className="text-slate-500">Evaluación</p>
                  <p className="text-sm font-semibold text-slate-900 mt-1">
                    {dynamicAptitude.verdict}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
