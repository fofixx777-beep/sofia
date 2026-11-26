import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { fetchAirQualityForCoordinates } from './server/airQuality.ts';
import {
  getAuthStatus,
  requireAdminAuth,
  setupInitialAdminPasscode,
  verifyAdminLogin,
  verifyAdminToken,
} from './server/auth.ts';
import { generateAssistantReply } from './server/gemini.ts';
import {
  bootstrapSpacesIfEmpty,
  createSpace,
  deleteSpace,
  getStorageMode,
  listSpaces,
  updateSpace,
  validateSpaceInput,
} from './server/storage.ts';
import type { AirQualityReading, ChatMessage } from './src/types.ts';

const PORT = Number(process.env.PORT || 3000);

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Estado de autenticación de permisos de escritura
  app.get('/api/auth/status', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const authenticated = token ? verifyAdminToken(token) : false;
    res.json({
      ...getAuthStatus(),
      authenticated,
      storageMode: getStorageMode(),
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    try {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      const result = setupInitialAdminPasscode(passcode);
      res.status(201).json(result);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'No se pudo configurar la clave de administrador.',
      });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const result = verifyAdminLogin(passcode);
    if (!result) {
      res.status(401).json({ error: 'Clave de administrador incorrecta.' });
      return;
    }
    res.json(result);
  });

  // Catálogo CRUD (lecturas públicas, escrituras protegidas en el servidor)
  app.get('/api/spaces', async (_req, res) => {
    try {
      const spaces = await listSpaces();
      res.json({ spaces, storageMode: getStorageMode() });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Error al consultar el catálogo de espacios.',
      });
    }
  });

  // Inicialización idempotente desde Google Maps Places API cuando la base está vacía
  app.post('/api/spaces/bootstrap', async (req, res) => {
    try {
      const existing = await listSpaces();
      if (existing.length > 0) {
        res.json({ spaces: existing, seeded: false });
        return;
      }
      const rawItems = Array.isArray(req.body?.spaces) ? req.body.spaces : [];
      if (rawItems.length === 0 || rawItems.length > 20) {
        res.status(400).json({ error: 'Se requiere una lista válida de espacios obtenidos de Google Maps.' });
        return;
      }
      const validated = rawItems.map((item: unknown) => validateSpaceInput(item));
      const spaces = await bootstrapSpacesIfEmpty(validated);
      res.status(201).json({ spaces, seeded: true });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'No se pudo inicializar el catálogo.',
      });
    }
  });

  app.post('/api/spaces', requireAdminAuth, async (req, res) => {
    try {
      const input = validateSpaceInput(req.body);
      const created = await createSpace(input);
      res.status(201).json({ space: created });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Error al crear el espacio.',
      });
    }
  });

  app.put('/api/spaces/:id', requireAdminAuth, async (req, res) => {
    try {
      const input = validateSpaceInput(req.body);
      const updated = await updateSpace(req.params.id, input);
      if (!updated) {
        res.status(404).json({ error: 'Espacio no encontrado.' });
        return;
      }
      res.json({ space: updated });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Error al actualizar el espacio.',
      });
    }
  });

  app.delete('/api/spaces/:id', requireAdminAuth, async (req, res) => {
    try {
      const deleted = await deleteSpace(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Espacio no encontrado.' });
        return;
      }
      res.json({ ok: true });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Error al eliminar el espacio.',
      });
    }
  });

  // Panel de calidad del aire (API ambiental real)
  app.get('/api/air-quality', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'Coordenadas inválidas para consultar calidad del aire.' });
      return;
    }

    try {
      const reading = await fetchAirQualityForCoordinates(lat, lng);
      res.json(reading);
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'No se pudo consultar la API ambiental.',
      });
    }
  });

  // Asistente inteligente con Gemini
  app.post('/api/chat', async (req, res) => {
    try {
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!message) {
        res.status(400).json({ error: 'Escribe una consulta para el asistente.' });
        return;
      }

      const history: ChatMessage[] = Array.isArray(req.body?.history)
        ? req.body.history.filter(
            (m: unknown): m is ChatMessage =>
              Boolean(m) &&
              typeof m === 'object' &&
              ((m as ChatMessage).role === 'user' || (m as ChatMessage).role === 'assistant') &&
              typeof (m as ChatMessage).content === 'string'
          )
        : [];

      const selectedSpaceId = typeof req.body?.selectedSpaceId === 'string' ? req.body.selectedSpaceId : null;
      const airQuality = (req.body?.currentAirQuality ?? null) as AirQualityReading | null;

      const spaces = await listSpaces();
      const selectedSpace = selectedSpaceId
        ? spaces.find((s) => s.id === selectedSpaceId) ?? null
        : null;

      const reply = await generateAssistantReply({
        message,
        history,
        spaces,
        selectedSpace,
        airQuality,
      });

      res.json({ reply });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Error al consultar la API de Gemini.';
      const status = msg.includes('PERMISSION_DENIED') || msg.includes('403')
        ? 403
        : msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')
        ? 429
        : msg.includes('API_KEY')
        ? 400
        : 500;
      res.status(status).json({ error: msg });
    }
  });

  // Vite en desarrollo / archivos estáticos en producción (Render)
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build no encontrado. Ejecuta npm run build primero.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GreenAir AI escuchando en http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error al iniciar GreenAir AI:', err);
  process.exit(1);
});
