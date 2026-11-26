import { useState, type FormEvent } from 'react';
import { Bot, Send, User } from 'lucide-react';
import type { AirQualityReading, ChatMessage, Space } from '../types.ts';

interface GeminiChatPanelProps {
  selectedSpace: Space | null;
  currentAirQuality: AirQualityReading | null;
}

const SAMPLE_PROMPTS = [
  '¿Qué parques registrados tienen senderos accesibles?',
  '¿Qué significa el indicador de calidad del aire mostrado?',
  '¿Qué actividades y servicios ofrece el espacio seleccionado?',
];

export function GeminiChatPanel({
  selectedSpace,
  currentAirQuality,
}: GeminiChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;

    const nextUserMessage: ChatMessage = { role: 'user', content: clean };
    const updatedHistory = [...messages, nextUserMessage];
    setMessages(updatedHistory);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: messages,
          selectedSpaceId: selectedSpace?.id ?? null,
          currentAirQuality,
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'No se pudo obtener respuesta de Gemini.');
      }
      setMessages([...updatedHistory, { role: 'assistant', content: data.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al consultar el asistente.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <section
      id="gemini-assistant"
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col h-full min-h-[420px]"
    >
      <div className="pb-3 border-b border-slate-200">
        <h3 className="text-base font-bold text-slate-900">Asistente inteligente GreenAir</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Impulsado por Gemini API · Consulta en vivo el catálogo registrado y los datos ambientales mostrados.
        </p>
      </div>

      {/* Consultas de prueba rápidas */}
      <div className="py-3 flex flex-wrap gap-1.5 border-b border-slate-100">
        {SAMPLE_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => void sendMessage(prompt)}
            className="text-left text-xs px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 text-slate-700 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-900 transition-colors disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Historial de mensajes */}
      <div className="flex-1 overflow-y-auto py-4 space-y-3 max-h-[340px]">
        {messages.length === 0 && (
          <div className="text-xs text-slate-500 py-8 text-center space-y-1">
            <p>Haz cualquier pregunta abierta sobre los parques registrados, accesibilidad o calidad del aire.</p>
          </div>
        )}

        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex items-start gap-2.5 ${
              msg.role === 'user' ? 'justify-end' : 'justify-start'
            }`}
          >
            {msg.role === 'assistant' && (
              <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-4 h-4" />
              </div>
            )}
            <div
              className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-800 border border-slate-200'
              }`}
            >
              {msg.content}
            </div>
            {msg.role === 'user' && (
              <div className="w-7 h-7 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                <User className="w-4 h-4" />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <span>Consultando datos y redactando respuesta con Gemini...</span>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="pt-3 border-t border-slate-200 flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Escribe tu pregunta sobre los parques o la calidad del aire..."
          className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Send className="w-4 h-4" />
          Enviar
        </button>
      </form>
    </section>
  );
}
