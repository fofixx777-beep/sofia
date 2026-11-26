export interface Space {
  id: string;
  name: string;
  category: string;
  address: string;
  contact: string;
  latitude: number;
  longitude: number;
  hours: string;
  activities: string[];
  accessibility: string[];
  services: string[];
  description: string;
  placeId?: string;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface SpaceInput {
  name: string;
  category: string;
  address: string;
  contact: string;
  latitude: number;
  longitude: number;
  hours: string;
  activities: string[];
  accessibility: string[];
  services: string[];
  description: string;
  placeId?: string;
  source?: string;
}

export interface PollutantReading {
  code: string;
  name: string;
  value: number;
  unit: string;
  sources?: string;
  effects?: string;
}

export interface AirQualityReading {
  available: boolean;
  source: string;
  timestamp: string | null;
  aqi: number | null;
  aqiScale: string | null;
  category: string | null;
  dominantPollutant: string | null;
  pollutants: PollutantReading[];
  healthRecommendation: string | null;
  coverageMessage?: string;
  quotaExceeded?: boolean;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export const SPACE_CATEGORIES = [
  'Parque urbano',
  'Plaza',
  'Reserva ecológica',
  'Espacio deportivo',
  'Costanera',
] as const;

export const ACTIVITY_OPTIONS = [
  'Caminata',
  'Ciclismo',
  'Running',
  'Yoga y descanso',
  'Juegos infantiles',
  'Deportes',
  'Observación de aves',
  'Picnic',
] as const;

export const ACCESSIBILITY_OPTIONS = [
  'Senderos accesibles',
  'Rampas de acceso',
  'Baños adaptados',
  'Estacionamiento accesible',
  'Señalética braille',
] as const;

export const SERVICE_OPTIONS = [
  'Bebederos',
  'Baños públicos',
  'Iluminación nocturna',
  'Seguridad',
  'Wi-Fi',
  'Estacionamiento',
  'Bancos y sombra',
] as const;
