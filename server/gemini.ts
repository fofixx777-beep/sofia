import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { AirQualityReading, ChatMessage, Space } from '../src/types.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY no está configurada en las variables de entorno del servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateAssistantReply(params: {
  message: string;
  history: ChatMessage[];
  spaces: Space[];
  selectedSpace: Space | null;
  airQuality: AirQualityReading | null;
}): Promise<string> {
  const ai = getGeminiClient();

  const catalogSummary = params.spaces.length === 0
    ? 'Actualmente no hay espacios registrados en el catálogo.'
    : params.spaces
        .map(
          (s, idx) =>
            `${idx + 1}. ${s.name} (${s.category}) | Dirección: ${s.address} | Coordenadas: ${s.latitude}, ${s.longitude} | Horario: ${s.hours} | Contacto: ${s.contact} | Actividades: ${s.activities.join(', ') || 'No especificadas'} | Accesibilidad: ${s.accessibility.join(', ') || 'Sin datos de accesibilidad'} | Servicios: ${s.services.join(', ') || 'No especificados'}`
        )
        .join('\n');

  const selectedSummary = params.selectedSpace
    ? `Espacio seleccionado actualmente: ${params.selectedSpace.name} (${params.selectedSpace.address}, lat ${params.selectedSpace.latitude}, lng ${params.selectedSpace.longitude}).`
    : 'No hay ningún espacio seleccionado actualmente en el mapa.';

  let airQualitySummary = 'No hay una lectura de calidad del aire cargada en este momento.';
  if (params.airQuality) {
    if (!params.airQuality.available) {
      airQualitySummary = `Panel de calidad del aire: Sin cobertura disponible (${params.airQuality.coverageMessage ?? 'sin datos'}). Fuente consultada: ${params.airQuality.source}.`;
    } else {
      const pollutantsText = params.airQuality.pollutants
        .map((p) => `${p.name}: ${p.value} ${p.unit}`)
        .join(', ');
      airQualitySummary = `Panel de calidad del aire activo:
- Índice: ${params.airQuality.aqi ?? 'N/D'} (${params.airQuality.aqiScale ?? 'AQI'})
- Categoría: ${params.airQuality.category ?? 'N/D'}
- Contaminante dominante: ${params.airQuality.dominantPollutant ?? 'N/D'}
- Concentraciones medidas: ${pollutantsText || 'Sin detalle de partículas'}
- Fecha/hora de lectura: ${params.airQuality.timestamp ?? 'N/D'}
- Fuente: ${params.airQuality.source}
- Recomendación sanitaria: ${params.airQuality.healthRecommendation ?? 'N/D'}`;
    }
  }

  const systemInstruction = `Eres el asistente inteligente de GreenAir AI, una plataforma sobre parques urbanos, plazas y espacios recreativos al aire libre.
Responde siempre en español claro, preciso y útil.
Reglas estrictas:
1. Basa tus respuestas sobre parques, horarios, actividades, accesibilidad y servicios ÚNICAMENTE en los datos reales del catálogo proporcionado abajo. Si ningún parque cumple un criterio (por ejemplo, senderos accesibles), dilo explícitamente sin inventar parques.
2. Cuando el usuario pregunte sobre el indicador de calidad del aire mostrado, explica qué significa el valor, escala, categoría y contaminantes reales que figuran en el panel actual, junto con sus implicaciones prácticas para actividades al aire libre.
3. No devuelvas respuestas genéricas ni inventes mediciones ambientales.

DATOS DEL CATÁLOGO REGISTRADO (${params.spaces.length} espacios):
${catalogSummary}

CONTEXTO ACTUAL DE LA INTERFAZ:
${selectedSummary}
${airQualitySummary}`;

  const safeHistory = params.history.slice(-8).map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content.slice(0, 2000) }],
  }));

  const contents = [
    ...safeHistory,
    {
      role: 'user',
      parts: [{ text: params.message.trim().slice(0, 2000) }],
    },
  ];

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return response.text?.trim() || 'No pude generar una respuesta en este momento.';
}
