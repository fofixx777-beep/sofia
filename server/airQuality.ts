import type { AirQualityReading, PollutantReading } from '../src/types.ts';

function formatUnit(rawUnit: string | undefined): string {
  switch (rawUnit) {
    case 'MICROGRAMS_PER_CUBIC_METER':
      return 'µg/m³';
    case 'PARTS_PER_BILLION':
      return 'ppb';
    case 'PARTS_PER_MILLION':
      return 'ppm';
    default:
      return rawUnit || 'µg/m³';
  }
}

function classifyUsAqi(aqi: number): { category: string; advice: string } {
  if (aqi <= 50) {
    return {
      category: 'Buena',
      advice: 'Calidad del aire satisfactoria. Condiciones ideales para actividades al aire libre.',
    };
  }
  if (aqi <= 100) {
    return {
      category: 'Moderada',
      advice: 'Calidad aceptable. Personas muy sensibles deberían moderar esfuerzos prolongados.',
    };
  }
  if (aqi <= 150) {
    return {
      category: 'Dañina para grupos sensibles',
      advice: 'Niños, adultos mayores y personas con afecciones respiratorias deben reducir esfuerzos intensos.',
    };
  }
  if (aqi <= 200) {
    return {
      category: 'Dañina para la salud',
      advice: 'Se recomienda limitar la actividad física prolongada en espacios abiertos.',
    };
  }
  return {
    category: 'Muy dañina o peligrosa',
    advice: 'Evitar actividades recreativas o deportivas al aire libre hasta que mejoren los niveles.',
  };
}

interface GoogleAqResponse {
  dateTime?: string;
  indexes?: Array<{
    code?: string;
    displayName?: string;
    aqi?: number;
    category?: string;
    dominantPollutant?: string;
  }>;
  pollutants?: Array<{
    code?: string;
    displayName?: string;
    fullName?: string;
    concentration?: { value?: number; units?: string };
    additionalInfo?: { sources?: string; effects?: string };
  }>;
  healthRecommendations?: {
    generalPopulation?: string;
  };
  error?: {
    code?: number;
    status?: string;
    message?: string;
  };
}

interface OpenMeteoAqResponse {
  current?: {
    time?: string;
    us_aqi?: number | null;
    european_aqi?: number | null;
    pm2_5?: number | null;
    pm10?: number | null;
    nitrogen_dioxide?: number | null;
    ozone?: number | null;
    sulphur_dioxide?: number | null;
    carbon_monoxide?: number | null;
  };
  current_units?: Record<string, string>;
  error?: boolean;
  reason?: string;
}

async function queryGoogleAirQuality(
  lat: number,
  lng: number,
  apiKey: string
): Promise<{ reading: AirQualityReading | null; quotaExceeded: boolean }> {
  const url = `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
    },
    body: JSON.stringify({
      universalAqi: true,
      location: { latitude: lat, longitude: lng },
      extraComputations: [
        'HEALTH_RECOMMENDATIONS',
        'DOMINANT_POLLUTANT_CONCENTRATION',
        'POLLUTANT_CONCENTRATION',
        'LOCAL_AQI',
        'POLLUTANT_ADDITIONAL_INFO',
      ],
      languageCode: 'es',
    }),
  });

  const data = (await res.json()) as GoogleAqResponse;

  if (res.status === 429 || data.error?.status === 'RESOURCE_EXHAUSTED') {
    return { reading: null, quotaExceeded: true };
  }

  if (!res.ok || !Array.isArray(data.indexes) || data.indexes.length === 0) {
    return { reading: null, quotaExceeded: false };
  }

  const primaryIndex = data.indexes[0];
  const pollutants: PollutantReading[] = (data.pollutants ?? [])
    .filter((p) => p.concentration && typeof p.concentration.value === 'number')
    .map((p) => ({
      code: p.code ?? 'pollutant',
      name: p.displayName ?? p.fullName ?? p.code ?? 'Contaminante',
      value: Number((p.concentration?.value ?? 0).toFixed(2)),
      unit: formatUnit(p.concentration?.units),
      sources: p.additionalInfo?.sources,
      effects: p.additionalInfo?.effects,
    }));

  return {
    quotaExceeded: false,
    reading: {
      available: true,
      source: 'Google Maps Air Quality API',
      timestamp: data.dateTime ?? new Date().toISOString(),
      aqi: typeof primaryIndex.aqi === 'number' ? primaryIndex.aqi : null,
      aqiScale: primaryIndex.displayName ?? 'Universal AQI',
      category: primaryIndex.category ?? null,
      dominantPollutant: primaryIndex.dominantPollutant ?? null,
      pollutants,
      healthRecommendation: data.healthRecommendations?.generalPopulation ?? null,
    },
  };
}

async function queryOpenMeteoAirQuality(
  lat: number,
  lng: number,
  quotaExceeded: boolean
): Promise<AirQualityReading> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    current: 'us_aqi,european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide',
    timezone: 'auto',
  });

  const res = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Error del servicio ambiental (${res.status}).`);
  }
  const data = (await res.json()) as OpenMeteoAqResponse;
  if (data.error || !data.current) {
    return {
      available: false,
      source: 'Open-Meteo / Copernicus CAMS',
      timestamp: null,
      aqi: null,
      aqiScale: null,
      category: null,
      dominantPollutant: null,
      pollutants: [],
      healthRecommendation: null,
      coverageMessage: 'Sin cobertura ambiental disponible para estas coordenadas.',
      quotaExceeded,
    };
  }

  const c = data.current;
  const units = data.current_units ?? {};
  const pollutants: PollutantReading[] = [];

  if (typeof c.pm2_5 === 'number') {
    pollutants.push({ code: 'pm25', name: 'PM2.5', value: Number(c.pm2_5.toFixed(1)), unit: units.pm2_5 || 'µg/m³' });
  }
  if (typeof c.pm10 === 'number') {
    pollutants.push({ code: 'pm10', name: 'PM10', value: Number(c.pm10.toFixed(1)), unit: units.pm10 || 'µg/m³' });
  }
  if (typeof c.ozone === 'number') {
    pollutants.push({ code: 'o3', name: 'O₃', value: Number(c.ozone.toFixed(1)), unit: units.ozone || 'µg/m³' });
  }
  if (typeof c.nitrogen_dioxide === 'number') {
    pollutants.push({ code: 'no2', name: 'NO₂', value: Number(c.nitrogen_dioxide.toFixed(1)), unit: units.nitrogen_dioxide || 'µg/m³' });
  }
  if (typeof c.sulphur_dioxide === 'number') {
    pollutants.push({ code: 'so2', name: 'SO₂', value: Number(c.sulphur_dioxide.toFixed(1)), unit: units.sulphur_dioxide || 'µg/m³' });
  }
  if (typeof c.carbon_monoxide === 'number') {
    pollutants.push({ code: 'co', name: 'CO', value: Number(c.carbon_monoxide.toFixed(1)), unit: units.carbon_monoxide || 'µg/m³' });
  }

  const aqiValue = typeof c.us_aqi === 'number' ? Math.round(c.us_aqi) : null;
  if (aqiValue === null && pollutants.length === 0) {
    return {
      available: false,
      source: 'Open-Meteo / Copernicus CAMS',
      timestamp: c.time ?? null,
      aqi: null,
      aqiScale: null,
      category: null,
      dominantPollutant: null,
      pollutants: [],
      healthRecommendation: null,
      coverageMessage: 'La estación satelital no reportó lecturas válidas para este punto.',
      quotaExceeded,
    };
  }

  const classified = aqiValue !== null ? classifyUsAqi(aqiValue) : { category: 'Disponible', advice: '' };
  const dominant = pollutants.length > 0
    ? pollutants.reduce((prev, curr) => (curr.value > prev.value ? curr : prev)).name
    : null;

  return {
    available: true,
    source: 'Open-Meteo (Copernicus CAMS)',
    timestamp: c.time ?? null,
    aqi: aqiValue,
    aqiScale: 'US EPA AQI',
    category: classified.category,
    dominantPollutant: dominant,
    pollutants,
    healthRecommendation: classified.advice || null,
    quotaExceeded,
  };
}

export async function fetchAirQualityForCoordinates(lat: number, lng: number): Promise<AirQualityReading> {
  const googleKey = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  let quotaExceeded = false;

  if (googleKey) {
    try {
      const googleResult = await queryGoogleAirQuality(lat, lng, googleKey);
      quotaExceeded = googleResult.quotaExceeded;
      if (googleResult.reading) {
        return googleResult.reading;
      }
    } catch {
      // Continuar con Open-Meteo si Google Air Quality no tiene cobertura o no está habilitada
    }
  }

  return queryOpenMeteoAirQuality(lat, lng, quotaExceeded);
}
