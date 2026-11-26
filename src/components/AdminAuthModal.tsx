import { useState, type FormEvent } from 'react';
import { KeyRound, Lock, X } from 'lucide-react';

interface AdminAuthModalProps {
  open: boolean;
  needsSetup: boolean;
  configuredViaEnv: boolean;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

export function AdminAuthModal({
  open,
  needsSetup,
  configuredViaEnv,
  onClose,
  onAuthenticated,
}: AdminAuthModalProps) {
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'No se pudo validar la clave.');
      }
      setPasscode('');
      onAuthenticated(data.token);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
              {needsSetup ? <KeyRound className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {needsSetup
                  ? 'Configurar clave de administrador'
                  : 'Habilitar permisos de escritura'}
              </h2>
              <p className="text-xs text-slate-500">
                {needsSetup
                  ? 'Define una clave inicial (mín. 6 caracteres) para proteger altas, bajas y modificaciones.'
                  : configuredViaEnv
                  ? 'Ingresa la clave definida en el servidor para editar el catálogo.'
                  : 'Ingresa la clave de administrador configurada en el servidor.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {needsSetup ? 'Nueva clave de administrador' : 'Clave de administrador'}
            </label>
            <input
              type="password"
              required
              minLength={needsSetup ? 6 : 1}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="••••••"
              autoFocus
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60"
            >
              {loading
                ? 'Validando...'
                : needsSetup
                ? 'Guardar clave y desbloquear'
                : 'Desbloquear edición'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
