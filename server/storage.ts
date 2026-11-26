import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Space, SpaceInput } from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SPACES_FILE = path.join(DATA_DIR, 'spaces.json');

interface SupabaseSpaceRow {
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
  place_id?: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

function getSupabaseClient(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL ?? '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url || !key) {
    return null;
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function mapRowToSpace(row: SupabaseSpaceRow): Space {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    address: row.address,
    contact: row.contact,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    hours: row.hours,
    activities: Array.isArray(row.activities) ? row.activities : [],
    accessibility: Array.isArray(row.accessibility) ? row.accessibility : [],
    services: Array.isArray(row.services) ? row.services : [],
    description: row.description ?? '',
    placeId: row.place_id ?? undefined,
    source: row.source ?? 'Supabase',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function ensureLocalStore(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(SPACES_FILE)) {
    fs.writeFileSync(SPACES_FILE, '[]', 'utf8');
  }
}

function readLocalSpaces(): Space[] {
  ensureLocalStore();
  try {
    const raw = fs.readFileSync(SPACES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Space[]) : [];
  } catch {
    return [];
  }
}

function writeLocalSpaces(spaces: Space[]): void {
  ensureLocalStore();
  const tmpFile = `${SPACES_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(spaces, null, 2), 'utf8');
  fs.renameSync(tmpFile, SPACES_FILE);
}

function sanitizeStringArray(arr: unknown, maxItems = 15, maxLen = 60): string[] {
  if (!Array.isArray(arr)) return [];
  const cleaned: string[] = [];
  for (const item of arr) {
    if (typeof item === 'string') {
      const trimmed = item.trim().slice(0, maxLen);
      if (trimmed && !cleaned.includes(trimmed)) {
        cleaned.push(trimmed);
      }
    }
    if (cleaned.length >= maxItems) break;
  }
  return cleaned;
}

export function validateSpaceInput(body: unknown): SpaceInput {
  if (!body || typeof body !== 'object') {
    throw new Error('Datos del espacio inválidos.');
  }
  const raw = body as Record<string, unknown>;

  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 140) : '';
  const category = typeof raw.category === 'string' ? raw.category.trim().slice(0, 60) : 'Parque urbano';
  const address = typeof raw.address === 'string' ? raw.address.trim().slice(0, 220) : '';
  const contact = typeof raw.contact === 'string' ? raw.contact.trim().slice(0, 140) : '';
  const hours = typeof raw.hours === 'string' ? raw.hours.trim().slice(0, 120) : '';
  const description = typeof raw.description === 'string' ? raw.description.trim().slice(0, 600) : '';
  const placeId = typeof raw.placeId === 'string' ? raw.placeId.trim().slice(0, 160) : undefined;
  const source = typeof raw.source === 'string' ? raw.source.trim().slice(0, 80) : 'Registro manual';

  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);

  if (name.length < 2) {
    throw new Error('El nombre del espacio debe tener al menos 2 caracteres.');
  }
  if (address.length < 3) {
    throw new Error('La dirección es obligatoria.');
  }
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new Error('La latitud debe ser un número válido entre -90 y 90.');
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error('La longitud debe ser un número válido entre -180 y 180.');
  }

  return {
    name,
    category: category || 'Parque urbano',
    address,
    contact: contact || 'Sin contacto registrado',
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
    hours: hours || 'Consultar horario local',
    activities: sanitizeStringArray(raw.activities),
    accessibility: sanitizeStringArray(raw.accessibility),
    services: sanitizeStringArray(raw.services),
    description,
    placeId,
    source,
  };
}

export function getStorageMode(): 'supabase' | 'local' {
  return getSupabaseClient() ? 'supabase' : 'local';
}

export async function listSpaces(): Promise<Space[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('spaces')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      throw new Error(`Error al consultar Supabase: ${error.message}`);
    }
    return ((data ?? []) as SupabaseSpaceRow[]).map(mapRowToSpace);
  }
  return readLocalSpaces();
}

export async function createSpace(input: SpaceInput): Promise<Space> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('spaces')
      .insert({
        name: input.name,
        category: input.category,
        address: input.address,
        contact: input.contact,
        latitude: input.latitude,
        longitude: input.longitude,
        hours: input.hours,
        activities: input.activities,
        accessibility: input.accessibility,
        services: input.services,
        description: input.description,
        place_id: input.placeId ?? null,
        source: input.source ?? 'Registro manual',
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Error al guardar en Supabase: ${error?.message ?? 'sin respuesta'}`);
    }
    return mapRowToSpace(data as SupabaseSpaceRow);
  }

  const now = new Date().toISOString();
  const space: Space = {
    id: crypto.randomUUID(),
    name: input.name,
    category: input.category,
    address: input.address,
    contact: input.contact,
    latitude: input.latitude,
    longitude: input.longitude,
    hours: input.hours,
    activities: input.activities,
    accessibility: input.accessibility,
    services: input.services,
    description: input.description,
    placeId: input.placeId,
    source: input.source ?? 'Registro manual',
    createdAt: now,
    updatedAt: now,
  };
  const current = readLocalSpaces();
  current.push(space);
  writeLocalSpaces(current);
  return space;
}

export async function updateSpace(id: string, input: SpaceInput): Promise<Space | null> {
  const cleanId = id.trim();
  if (!cleanId) return null;

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('spaces')
      .update({
        name: input.name,
        category: input.category,
        address: input.address,
        contact: input.contact,
        latitude: input.latitude,
        longitude: input.longitude,
        hours: input.hours,
        activities: input.activities,
        accessibility: input.accessibility,
        services: input.services,
        description: input.description,
        place_id: input.placeId ?? null,
        source: input.source ?? 'Registro manual',
      })
      .eq('id', cleanId)
      .select('*')
      .maybeSingle();

    if (error) {
      throw new Error(`Error al actualizar en Supabase: ${error.message}`);
    }
    return data ? mapRowToSpace(data as SupabaseSpaceRow) : null;
  }

  const current = readLocalSpaces();
  const idx = current.findIndex((item) => item.id === cleanId);
  if (idx === -1) return null;

  const existing = current[idx];
  const updated: Space = {
    ...existing,
    name: input.name,
    category: input.category,
    address: input.address,
    contact: input.contact,
    latitude: input.latitude,
    longitude: input.longitude,
    hours: input.hours,
    activities: input.activities,
    accessibility: input.accessibility,
    services: input.services,
    description: input.description,
    placeId: input.placeId ?? existing.placeId,
    source: input.source ?? existing.source,
    updatedAt: new Date().toISOString(),
  };
  current[idx] = updated;
  writeLocalSpaces(current);
  return updated;
}

export async function deleteSpace(id: string): Promise<boolean> {
  const cleanId = id.trim();
  if (!cleanId) return false;

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('spaces')
      .delete()
      .eq('id', cleanId)
      .select('id');

    if (error) {
      throw new Error(`Error al eliminar en Supabase: ${error.message}`);
    }
    return Array.isArray(data) && data.length > 0;
  }

  const current = readLocalSpaces();
  const next = current.filter((item) => item.id !== cleanId);
  if (next.length === current.length) return false;
  writeLocalSpaces(next);
  return true;
}

export async function bootstrapSpacesIfEmpty(inputs: SpaceInput[]): Promise<Space[]> {
  const existing = await listSpaces();
  if (existing.length > 0) {
    return existing;
  }
  const created: Space[] = [];
  for (const input of inputs) {
    const saved = await createSpace(input);
    created.push(saved);
  }
  return created;
}
