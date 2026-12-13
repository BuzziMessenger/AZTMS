import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import * as webpush from 'web-push';

type Role = 'werkgever' | 'chauffeur' | 'klant';
type InvoiceStatus = 'open' | 'verstuurd' | 'betaald';

interface AuthSession {
  role: Role;
  name: string;
  driverNameNorm: string;
  clientNameNorm?: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authSession?: AuthSession;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'azexpress.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS drivers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE,
    plate TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS plates (
    id TEXT PRIMARY KEY,
    plate TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL DEFAULT '',
    access_code_hash TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS trips (
    id TEXT PRIMARY KEY,
    trip_number INTEGER NOT NULL,
    trip_code TEXT NOT NULL DEFAULT '',
    trip_date TEXT NOT NULL,
    driver TEXT NOT NULL DEFAULT '',
    driver_name_norm TEXT NOT NULL DEFAULT '',
    assigned_driver TEXT NOT NULL DEFAULT '',
    assigned_driver_norm TEXT NOT NULL DEFAULT '',
    plate TEXT NOT NULL DEFAULT '',
    plate_confirmed INTEGER NOT NULL DEFAULT 0,
    plate_confirmed_by TEXT NOT NULL DEFAULT '',
    plate_confirmed_at TEXT NOT NULL DEFAULT '',
    client TEXT NOT NULL DEFAULT '',
    contact_name TEXT NOT NULL DEFAULT '',
    contact_phone TEXT NOT NULL DEFAULT '',
    cargo_description TEXT NOT NULL DEFAULT '',
    loading_address TEXT NOT NULL DEFAULT '',
    loading_date TEXT NOT NULL DEFAULT '',
    loading_time TEXT NOT NULL DEFAULT '',
    loading_lat REAL,
    loading_lng REAL,
    unloading_address TEXT NOT NULL DEFAULT '',
    unloading_date TEXT NOT NULL DEFAULT '',
    unloading_time TEXT NOT NULL DEFAULT '',
    unloading_lat REAL,
    unloading_lng REAL,
    loaded_at TEXT NOT NULL DEFAULT '',
    loaded_by TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL DEFAULT '',
    paused_at TEXT NOT NULL DEFAULT '',
    paused_by TEXT NOT NULL DEFAULT '',
    paused_total_ms INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT NOT NULL DEFAULT '',
    completed_by TEXT NOT NULL DEFAULT '',
    location_lat REAL,
    location_lng REAL,
    location_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS trip_stops (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    place TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS trip_comments (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS trip_fines (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    fine_date TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS trip_invoices (
    trip_id TEXT PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
    amount_cents INTEGER NOT NULL,
    vat_percent INTEGER NOT NULL DEFAULT 21,
    status TEXT NOT NULL,
    reference TEXT NOT NULL DEFAULT '',
    customer_email TEXT NOT NULL DEFAULT '',
    invoice_note TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    sent_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS trip_documents (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    data_url TEXT NOT NULL,
    author_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS trip_signatures (
    id TEXT PRIMARY KEY,
    trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    customer_name TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    place_name TEXT NOT NULL DEFAULT '',
    street TEXT NOT NULL DEFAULT '',
    house_number TEXT NOT NULL DEFAULT '',
    postcode TEXT NOT NULL DEFAULT '',
    latitude REAL,
    longitude REAL,
    accuracy_meters REAL,
    image_data_url TEXT NOT NULL,
    signed_at TEXT NOT NULL,
    author_name TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS driver_locations (
    driver_key TEXT PRIMARY KEY,
    driver_name TEXT NOT NULL,
    driver_name_norm TEXT NOT NULL UNIQUE,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    accuracy_meters REAL,
    speed_kmh REAL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS route_points (
    id TEXT PRIMARY KEY,
    driver_name TEXT NOT NULL,
    driver_name_norm TEXT NOT NULL,
    trip_date TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    accuracy_meters REAL,
    speed_kmh REAL,
    recorded_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    driver_name TEXT NOT NULL,
    driver_name_norm TEXT NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_trips_date_num ON trips(trip_date DESC, trip_number DESC);
  CREATE INDEX IF NOT EXISTS idx_route_points_driver_date ON route_points(driver_name_norm, trip_date, recorded_at);
  CREATE INDEX IF NOT EXISTS idx_push_subs_driver ON push_subscriptions(driver_name_norm);
`);

// Migreer bestaande tabellen veilig
const clientColumns = new Set(
  (db.prepare('PRAGMA table_info(clients)').all() as { name: string }[]).map((c) => c.name)
);
if (!clientColumns.has('email')) {
  db.exec("ALTER TABLE clients ADD COLUMN email TEXT NOT NULL DEFAULT ''");
}
if (!clientColumns.has('access_code_hash')) {
  db.exec("ALTER TABLE clients ADD COLUMN access_code_hash TEXT NOT NULL DEFAULT ''");
}
if (!clientColumns.has('updated_at')) {
  db.exec("ALTER TABLE clients ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''");
}

const invoiceColumns = new Set(
  (db.prepare('PRAGMA table_info(trip_invoices)').all() as { name: string }[]).map((c) => c.name)
);
if (!invoiceColumns.has('vat_percent')) {
  db.exec('ALTER TABLE trip_invoices ADD COLUMN vat_percent INTEGER NOT NULL DEFAULT 21');
}
if (!invoiceColumns.has('customer_email')) {
  db.exec("ALTER TABLE trip_invoices ADD COLUMN customer_email TEXT NOT NULL DEFAULT ''");
}
if (!invoiceColumns.has('invoice_note')) {
  db.exec("ALTER TABLE trip_invoices ADD COLUMN invoice_note TEXT NOT NULL DEFAULT ''");
}
if (!invoiceColumns.has('due_date')) {
  db.exec("ALTER TABLE trip_invoices ADD COLUMN due_date TEXT NOT NULL DEFAULT ''");
}
if (!invoiceColumns.has('sent_at')) {
  db.exec("ALTER TABLE trip_invoices ADD COLUMN sent_at TEXT NOT NULL DEFAULT ''");
}

const tripColumns = new Set(
  (db.prepare('PRAGMA table_info(trips)').all() as { name: string }[]).map((c) => c.name)
);
if (!tripColumns.has('paused_at')) {
  db.exec("ALTER TABLE trips ADD COLUMN paused_at TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('paused_by')) {
  db.exec("ALTER TABLE trips ADD COLUMN paused_by TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('paused_total_ms')) {
  db.exec('ALTER TABLE trips ADD COLUMN paused_total_ms INTEGER NOT NULL DEFAULT 0');
}
if (!tripColumns.has('trip_code')) {
  db.exec("ALTER TABLE trips ADD COLUMN trip_code TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('cargo_description')) {
  db.exec("ALTER TABLE trips ADD COLUMN cargo_description TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('loading_address')) {
  db.exec("ALTER TABLE trips ADD COLUMN loading_address TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('loading_date')) {
  db.exec("ALTER TABLE trips ADD COLUMN loading_date TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('loading_time')) {
  db.exec("ALTER TABLE trips ADD COLUMN loading_time TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('loading_lat')) {
  db.exec('ALTER TABLE trips ADD COLUMN loading_lat REAL');
}
if (!tripColumns.has('loading_lng')) {
  db.exec('ALTER TABLE trips ADD COLUMN loading_lng REAL');
}
if (!tripColumns.has('unloading_address')) {
  db.exec("ALTER TABLE trips ADD COLUMN unloading_address TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('unloading_date')) {
  db.exec("ALTER TABLE trips ADD COLUMN unloading_date TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('unloading_time')) {
  db.exec("ALTER TABLE trips ADD COLUMN unloading_time TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('unloading_lat')) {
  db.exec('ALTER TABLE trips ADD COLUMN unloading_lat REAL');
}
if (!tripColumns.has('unloading_lng')) {
  db.exec('ALTER TABLE trips ADD COLUMN unloading_lng REAL');
}
if (!tripColumns.has('loaded_at')) {
  db.exec("ALTER TABLE trips ADD COLUMN loaded_at TEXT NOT NULL DEFAULT ''");
}
if (!tripColumns.has('loaded_by')) {
  db.exec("ALTER TABLE trips ADD COLUMN loaded_by TEXT NOT NULL DEFAULT ''");
}

function normName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildTripCode(client: string, tripDate: string, driver: string, tripNumber: number): string {
  const cleanClient = client
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  const clientPart = (cleanClient.slice(0, 4) || 'RIT').padEnd(3, 'X');
  const datePart = /^\d{4}-\d{2}-\d{2}$/.test(tripDate)
    ? `${tripDate.slice(8, 10)}${tripDate.slice(5, 7)}${tripDate.slice(2, 4)}`
    : '000000';
  const driverWords = driver
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const driverPart =
    driverWords.length > 0
      ? driverWords
          .slice(0, 3)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('')
          .replace(/[^A-Z0-9]/g, '') || 'CH'
      : 'OPEN';
  const seqPart = String(Math.max(1, tripNumber)).padStart(4, '0');
  return `${clientPart}-${datePart}-${driverPart}-${seqPart}`;
}

// Zorg dat bestaande ritten ook een unieke ritcode hebben en voorkom dubbele ritnummers
(() => {
  const existing = db
    .prepare('SELECT id, trip_number, trip_code, trip_date, client, driver, assigned_driver FROM trips ORDER BY created_at ASC')
    .all() as {
    id: string;
    trip_number: number;
    trip_code: string;
    trip_date: string;
    client: string;
    driver: string;
    assigned_driver: string;
  }[];
  const seenNumbers = new Set<number>();
  let maxNumber = existing.reduce((m, r) => Math.max(m, Number(r.trip_number) || 0), 944);
  for (const row of existing) {
    let num = Number(row.trip_number) || 0;
    if (num < 1 || seenNumbers.has(num)) {
      maxNumber += 1;
      num = maxNumber;
      db.prepare('UPDATE trips SET trip_number = ? WHERE id = ?').run(num, row.id);
    }
    seenNumbers.add(num);
    if (!row.trip_code) {
      const code = buildTripCode(row.client, row.trip_date, row.assigned_driver || row.driver, num);
      db.prepare('UPDATE trips SET trip_code = ? WHERE id = ?').run(code, row.id);
    }
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_trips_unique_number ON trips(trip_number)');
})();

function slugId(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 100) || `id_${Date.now()}`
  );
}

// Seed default non-PII driver name suggestions on empty database
const existingDriverCount = db.prepare('SELECT COUNT(*) AS cnt FROM drivers').get() as { cnt: number };
if (existingDriverCount.cnt === 0) {
  const now = new Date().toISOString();
  const insertDriver = db.prepare(
    'INSERT OR IGNORE INTO drivers (id, name, normalized_name, plate, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const name of ['Jeffrey Raatjes', 'Klaas Van Der Wiel', 'Robbin Prins', 'Sven Visser']) {
    const cleanNorm = normName(name);
    insertDriver.run(slugId(cleanNorm), name, cleanNorm, '', '', now, now);
  }
}

function getOrCreateConfigValue(key: string, generator: () => string): string {
  const existing = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as { value: string } | undefined;
  if (existing?.value) return existing.value;
  const val = generator();
  db.prepare('INSERT OR IGNORE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
    key,
    val,
    new Date().toISOString()
  );
  const after = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as { value: string } | undefined;
  return after?.value || val;
}

// Persistent session signing secret (survives restarts so driver logins remain active)
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() ||
  getOrCreateConfigValue('session_secret', () => crypto.randomBytes(32).toString('hex'));

// Persistent VAPID keys for real mobile Web Push notifications
const { publicKey: effectiveVapidPublicKey, privateKey: VAPID_PRIVATE_KEY } = (() => {
  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPub && envPriv) {
    return { publicKey: envPub, privateKey: envPriv };
  }
  const existingPub = db.prepare('SELECT value FROM app_config WHERE key = ?').get('vapid_public_key') as
    | { value: string }
    | undefined;
  const existingPriv = db.prepare('SELECT value FROM app_config WHERE key = ?').get('vapid_private_key') as
    | { value: string }
    | undefined;
  if (existingPub?.value && existingPriv?.value) {
    return { publicKey: existingPub.value, privateKey: existingPriv.value };
  }
  const pair = webpush.generateVAPIDKeys();
  const now = new Date().toISOString();
  db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
    'vapid_public_key',
    pair.publicKey,
    now
  );
  db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
    'vapid_private_key',
    pair.privateKey,
    now
  );
  return pair;
})();

try {
  webpush.setVapidDetails('mailto:meldingen@azexpress-tms.local', effectiveVapidPublicKey, VAPID_PRIVATE_KEY);
} catch {
  // Negeer als custom keys in env ongeldig zijn
}

const sseClients = new Map<string, Set<Response>>();

function registerSseClient(channel: string, res: Response) {
  let set = sseClients.get(channel);
  if (!set) {
    set = new Set();
    sseClients.set(channel, set);
  }
  set.add(res);
}

function unregisterSseClient(channel: string, res: Response) {
  const set = sseClients.get(channel);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) sseClients.delete(channel);
}

function emitSseEvent(channels: string[], event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const sent = new Set<Response>();
  for (const ch of channels) {
    if (!ch) continue;
    const clients = sseClients.get(ch);
    if (!clients) continue;
    for (const client of clients) {
      if (sent.has(client)) continue;
      sent.add(client);
      try {
        client.write(payload);
      } catch {
        // client gesloten
      }
    }
  }
}

function signSession(session: Omit<AuthSession, 'exp'>): string {
  const ttlMs =
    session.role === 'chauffeur'
      ? 30 * 24 * 60 * 60 * 1000
      : session.role === 'klant'
        ? 7 * 24 * 60 * 60 * 1000
        : 24 * 60 * 60 * 1000;
  const payload: AuthSession = {
    ...session,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): AuthSession | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(sig, 'base64url');
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthSession;
    if (!parsed || (parsed.role !== 'werkgever' && parsed.role !== 'chauffeur' && parsed.role !== 'klant')) {
      return null;
    }
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyScryptHash(password: string, stored: string): boolean {
  const [salt, hexHash] = stored.split(':');
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function verifyEnvPassword(candidate: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const b = crypto.createHash('sha256').update(configured, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function getClaimedEmployerHash(): string | null {
  const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get('employer_password_hash') as
    | { value: string }
    | undefined;
  return row?.value || null;
}

function isEmployerConfigured(): boolean {
  return Boolean(process.env.EMPLOYER_PASSWORD?.trim()) || Boolean(getClaimedEmployerHash());
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const session = token ? verifyToken(token) : null;
  if (!session) {
    res.status(401).json({ error: 'Niet aangemeld.' });
    return;
  }
  req.authSession = session;
  next();
}

function requireEmployer(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.authSession?.role !== 'werkgever') {
      res.status(403).json({ error: 'Alleen de werkgever heeft toegang tot deze actie.' });
      return;
    }
    next();
  });
}

function requireEmployerOrDriver(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.authSession?.role !== 'werkgever' && req.authSession?.role !== 'chauffeur') {
      res.status(403).json({ error: 'Alleen werkgever of chauffeur kan deze actie uitvoeren.' });
      return;
    }
    next();
  });
}

function isValidDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function cleanStr(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function isAllowedDocumentDataUrl(dataUrl: string): boolean {
  const allowedPrefixes = [
    'data:image/png;base64,',
    'data:image/jpeg;base64,',
    'data:image/jpg;base64,',
    'data:image/webp;base64,',
    'data:image/gif;base64,',
    'data:application/pdf;base64,',
    'data:text/plain;base64,',
  ];
  const lower = dataUrl.slice(0, 48).toLowerCase();
  return allowedPrefixes.some((p) => lower.startsWith(p));
}

function isAllowedSignatureDataUrl(dataUrl: string): boolean {
  const lower = dataUrl.slice(0, 48).toLowerCase();
  return lower.startsWith('data:image/png;base64,') || lower.startsWith('data:image/jpeg;base64,');
}

interface ResolvedAddress {
  street: string;
  houseNumber: string;
  postcode: string;
  placeName: string;
}

const reverseGeocodeCache = new Map<string, ResolvedAddress>();

function parseGoogleAddressComponents(
  components: Array<{ longText?: string; shortText?: string; types?: string[] }> | undefined
): ResolvedAddress {
  let street = '';
  let houseNumber = '';
  let postcode = '';
  let locality = '';
  let postalTown = '';
  let sublocality = '';
  let admin2 = '';

  for (const comp of components ?? []) {
    const types = comp.types ?? [];
    const text = (comp.longText || comp.shortText || '').trim();
    if (!text) continue;
    if (types.includes('route') && !street) street = text;
    if (types.includes('street_number') && !houseNumber) houseNumber = text;
    if (types.includes('postal_code') && !postcode) postcode = text;
    if (types.includes('locality') && !locality) locality = text;
    if (types.includes('postal_town') && !postalTown) postalTown = text;
    if ((types.includes('sublocality') || types.includes('sublocality_level_1')) && !sublocality) sublocality = text;
    if (types.includes('administrative_area_level_2') && !admin2) admin2 = text;
  }

  return {
    street: street.slice(0, 120),
    houseNumber: houseNumber.slice(0, 24),
    postcode: postcode.slice(0, 24),
    placeName: (locality || postalTown || sublocality || admin2).slice(0, 100),
  };
}

async function reverseGeocodeCoords(lat: number, lng: number): Promise<ResolvedAddress> {
  const empty: ResolvedAddress = { street: '', houseNumber: '', postcode: '', placeName: '' };
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return empty;
  }
  const cacheKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = reverseGeocodeCache.get(cacheKey);
  if (cached) return cached;

  const mapsKey = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  if (mapsKey) {
    try {
      const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      url.searchParams.set('location.latitude', String(lat));
      url.searchParams.set('location.longitude', String(lng));
      url.searchParams.set('languageCode', 'nl');
      url.searchParams.set('regionCode', 'NL');
      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
        signal: AbortSignal.timeout(3500),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ addressComponents?: Array<{ longText?: string; shortText?: string; types?: string[] }> }>;
        };
        const parsed = parseGoogleAddressComponents(data.results?.[0]?.addressComponents);
        if (parsed.street || parsed.placeName) {
          if (reverseGeocodeCache.size >= 500) reverseGeocodeCache.clear();
          reverseGeocodeCache.set(cacheKey, parsed);
          return parsed;
        }
      }
    } catch {
      // val terug op OpenStreetMap Nominatim
    }
  }

  try {
    const nomUrl = new URL('https://nominatim.openstreetmap.org/reverse');
    nomUrl.searchParams.set('format', 'jsonv2');
    nomUrl.searchParams.set('lat', String(lat));
    nomUrl.searchParams.set('lon', String(lng));
    nomUrl.searchParams.set('accept-language', 'nl');
    nomUrl.searchParams.set('addressdetails', '1');
    const res = await fetch(nomUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'AZexpressTMS/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = (await res.json()) as { address?: Record<string, string | undefined> };
      const addr = data.address ?? {};
      const parsed: ResolvedAddress = {
        street: cleanStr(
          addr.road || addr.pedestrian || addr.footway || addr.street || addr.residential || addr.path || addr.cycleway || '',
          120
        ),
        houseNumber: cleanStr(addr.house_number || '', 24),
        postcode: cleanStr(addr.postcode || '', 24),
        placeName: cleanStr(
          addr.city || addr.town || addr.village || addr.hamlet || addr.municipality || addr.suburb || '',
          100
        ),
      };
      if (parsed.street || parsed.placeName) {
        if (reverseGeocodeCache.size >= 500) reverseGeocodeCache.clear();
        reverseGeocodeCache.set(cacheKey, parsed);
        return parsed;
      }
    }
  } catch {
    // negeer netwerkfout bij geocoding zodat handtekening altijd bewaard blijft
  }

  return empty;
}

const forwardGeocodeCache = new Map<string, { lat: number; lng: number }>();
const etaCache = new Map<
  string,
  { expiresAt: number; etaMinutes: number; remainingKm: number; etaSource: 'routes_api' | 'estimate' }
>();
let routesApiBlockedUntil = 0;

function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function forwardGeocodeAddress(address: string): Promise<{ lat: number; lng: number } | null> {
  const query = address.trim();
  if (!query || query.length < 3) return null;
  const cacheKey = normName(query);
  const cached = forwardGeocodeCache.get(cacheKey);
  if (cached) return cached;

  const mapsKey = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  if (mapsKey) {
    try {
      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('address', query);
      url.searchParams.set('region', 'nl');
      url.searchParams.set('language', 'nl');
      url.searchParams.set('key', mapsKey);
      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: { 'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio' },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          status?: string;
          results?: Array<{ geometry?: { location?: { lat?: number; lng?: number } } }>;
        };
        const loc = data.results?.[0]?.geometry?.location;
        if (typeof loc?.lat === 'number' && typeof loc?.lng === 'number') {
          const coords = { lat: loc.lat, lng: loc.lng };
          if (forwardGeocodeCache.size >= 400) forwardGeocodeCache.clear();
          forwardGeocodeCache.set(cacheKey, coords);
          return coords;
        }
      }
    } catch {
      // val terug op OpenStreetMap Nominatim
    }
  }

  try {
    const nomUrl = new URL('https://nominatim.openstreetmap.org/search');
    nomUrl.searchParams.set('format', 'jsonv2');
    nomUrl.searchParams.set('q', query);
    nomUrl.searchParams.set('limit', '1');
    nomUrl.searchParams.set('countrycodes', 'nl,be,de');
    const res = await fetch(nomUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'AZexpressTMS/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const list = (await res.json()) as Array<{ lat?: string; lon?: string }>;
      const lat = Number(list?.[0]?.lat);
      const lng = Number(list?.[0]?.lon);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const coords = { lat, lng };
        if (forwardGeocodeCache.size >= 400) forwardGeocodeCache.clear();
        forwardGeocodeCache.set(cacheKey, coords);
        return coords;
      }
    }
  } catch {
    // negeer
  }

  return null;
}

async function computeLiveEta(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  currentSpeedKmh: number | null
): Promise<{ etaMinutes: number; etaArrivalIso: string; remainingKm: number; etaSource: 'routes_api' | 'estimate' }> {
  const key = `${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}->${destination.lat.toFixed(3)},${destination.lng.toFixed(3)}`;
  const now = Date.now();
  const cached = etaCache.get(key);
  if (cached && cached.expiresAt > now) {
    return {
      etaMinutes: cached.etaMinutes,
      etaArrivalIso: new Date(now + cached.etaMinutes * 60000).toISOString(),
      remainingKm: cached.remainingKm,
      etaSource: cached.etaSource,
    };
  }

  const mapsKey = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  if (mapsKey && now > routesApiBlockedUntil) {
    try {
      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': mapsKey,
          'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
          destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE',
        }),
        signal: AbortSignal.timeout(4500),
      });

      if (res.status === 429 || res.status === 403 || res.status === 400) {
        routesApiBlockedUntil = now + 5 * 60 * 1000;
      } else if (res.ok) {
        const data = (await res.json()) as {
          routes?: Array<{ duration?: string; distanceMeters?: number }>;
        };
        const route = data.routes?.[0];
        if (route?.duration && typeof route.distanceMeters === 'number') {
          const seconds = parseInt(route.duration.replace(/s$/i, ''), 10);
          if (Number.isFinite(seconds)) {
            const etaMinutes = Math.max(1, Math.round(seconds / 60));
            const remainingKm = Math.round((route.distanceMeters / 1000) * 10) / 10;
            if (etaCache.size >= 300) etaCache.clear();
            etaCache.set(key, {
              expiresAt: now + 60000,
              etaMinutes,
              remainingKm,
              etaSource: 'routes_api',
            });
            return {
              etaMinutes,
              etaArrivalIso: new Date(now + etaMinutes * 60000).toISOString(),
              remainingKm,
              etaSource: 'routes_api',
            };
          }
        }
      }
    } catch {
      // val terug op afstandsschatting
    }
  }

  const straightKm = haversineDistanceKm(origin.lat, origin.lng, destination.lat, destination.lng);
  const roadKm = Math.round(straightKm * 1.25 * 10) / 10;
  const speed = currentSpeedKmh && currentSpeedKmh >= 20 ? Math.min(85, currentSpeedKmh) : 65;
  const etaMinutes = Math.max(1, Math.round((roadKm / speed) * 60));
  if (etaCache.size >= 300) etaCache.clear();
  etaCache.set(key, {
    expiresAt: now + 30000,
    etaMinutes,
    remainingKm: roadKm,
    etaSource: 'estimate',
  });
  return {
    etaMinutes,
    etaArrivalIso: new Date(now + etaMinutes * 60000).toISOString(),
    remainingKm: roadKm,
    etaSource: 'estimate',
  };
}

interface TripRow {
  id: string;
  trip_number: number;
  trip_code: string;
  trip_date: string;
  driver: string;
  driver_name_norm: string;
  assigned_driver: string;
  assigned_driver_norm: string;
  plate: string;
  plate_confirmed: number;
  plate_confirmed_by: string;
  plate_confirmed_at: string;
  client: string;
  contact_name: string;
  contact_phone: string;
  cargo_description: string;
  loading_address: string;
  loading_date: string;
  loading_time: string;
  loading_lat: number | null;
  loading_lng: number | null;
  unloading_address: string;
  unloading_date: string;
  unloading_time: string;
  unloading_lat: number | null;
  unloading_lng: number | null;
  loaded_at: string;
  loaded_by: string;
  started_at: string;
  paused_at: string;
  paused_by: string;
  paused_total_ms: number;
  completed_at: string;
  completed_by: string;
  location_lat: number | null;
  location_lng: number | null;
  location_at: string;
}

async function notifyDriverNewTrip(trip: TripRow) {
  const driverNorm = trip.assigned_driver_norm || trip.driver_name_norm;
  if (!driverNorm) return;

  const summary = {
    tripId: trip.id,
    tripNumber: trip.trip_number,
    tripCode: trip.trip_code,
    tripDate: trip.trip_date,
    client: trip.client,
    plate: trip.plate,
    driver: trip.assigned_driver || trip.driver,
  };

  emitSseEvent([driverNorm], 'trip:assigned', summary);

  const subs = db
    .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE driver_name_norm = ? ORDER BY updated_at DESC')
    .all(driverNorm) as { id: string; endpoint: string; p256dh: string; auth: string }[];

  if (subs.length === 0) return;

  const details = [
    trip.client ? `Opdrachtgever: ${trip.client}` : '',
    trip.loading_address ? `Laden: ${trip.loading_address}` : '',
    trip.unloading_address ? `Lossen: ${trip.unloading_address}` : '',
    trip.plate ? `Kenteken: ${trip.plate}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const pushPayload = JSON.stringify({
    title: `Nieuwe rit klaargemaakt · ${trip.trip_code || `Rit ${trip.trip_number}`}`,
    body: details || 'Er staat een nieuwe rit voor je klaar.',
    tripId: trip.id,
    tripNumber: trip.trip_number,
    url: `/?trip=${encodeURIComponent(trip.id)}`,
  });

  // Stuur naar het laatst actieve apparaat onder deze chauffeursnaam (val alleen terug bij verlopen 404/410)
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        pushPayload,
        { TTL: 86400 }
      );
      break;
    } catch (err) {
      const statusCode = (err as { statusCode?: number } | undefined)?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
        continue;
      }
      break;
    }
  }
}

function broadcastTripUpdate(trip: TripRow) {
  const channels = ['werkgever'];
  if (trip.driver_name_norm) channels.push(trip.driver_name_norm);
  if (trip.assigned_driver_norm && trip.assigned_driver_norm !== trip.driver_name_norm) {
    channels.push(trip.assigned_driver_norm);
  }
  const cNorm = normName(trip.client || '');
  if (cNorm) {
    channels.push(`client:${cNorm}`);
  }
  emitSseEvent(channels, 'trip:updated', { tripId: trip.id, tripNumber: trip.trip_number });
}

function checkTripAccess(tripId: string, session: AuthSession): { trip: TripRow | null; allowed: boolean } {
  const trip = db.prepare('SELECT * FROM trips WHERE id = ?').get(tripId) as TripRow | undefined;
  if (!trip) return { trip: null, allowed: false };
  if (session.role === 'werkgever') return { trip, allowed: true };
  if (session.role === 'klant') {
    const allowed = Boolean(session.clientNameNorm) && normName(trip.client || '') === session.clientNameNorm;
    return { trip, allowed };
  }
  const allowed =
    trip.driver_name_norm === session.driverNameNorm || trip.assigned_driver_norm === session.driverNameNorm;
  return { trip, allowed };
}

function ensurePlateRow(plate: string) {
  const clean = plate.trim().toUpperCase().slice(0, 24);
  if (!clean) return;
  db.prepare('INSERT OR IGNORE INTO plates (id, plate, created_at) VALUES (?, ?, ?)').run(
    slugId(clean),
    clean,
    new Date().toISOString()
  );
}

function ensureClientRow(clientName: string) {
  const clean = clientName.trim().slice(0, 100);
  if (!clean) return;
  db.prepare('INSERT OR IGNORE INTO clients (id, name, created_at) VALUES (?, ?, ?)').run(
    slugId(clean),
    clean,
    new Date().toISOString()
  );
}

function hydrateTripRow(row: TripRow, includeFinancials: boolean) {
  const stops = (
    db
      .prepare('SELECT id, place, note, author_name, created_at FROM trip_stops WHERE trip_id = ? ORDER BY created_at ASC')
      .all(row.id) as { id: string; place: string; note: string; author_name: string; created_at: string }[]
  ).map((s) => ({
    id: s.id,
    place: s.place,
    note: s.note,
    authorName: s.author_name,
    createdAt: s.created_at,
  }));

  const comments = (
    db
      .prepare('SELECT id, author_name, text, created_at FROM trip_comments WHERE trip_id = ? ORDER BY created_at ASC')
      .all(row.id) as { id: string; author_name: string; text: string; created_at: string }[]
  ).map((c) => ({
    id: c.id,
    authorName: c.author_name,
    text: c.text,
    createdAt: c.created_at,
  }));

  const documents = (
    db
      .prepare(
        'SELECT id, file_name, content_type, size_bytes, data_url, author_name, created_at FROM trip_documents WHERE trip_id = ? ORDER BY created_at ASC'
      )
      .all(row.id) as {
      id: string;
      file_name: string;
      content_type: string;
      size_bytes: number;
      data_url: string;
      author_name: string;
      created_at: string;
    }[]
  ).map((d) => ({
    id: d.id,
    fileName: d.file_name,
    contentType: d.content_type,
    sizeBytes: d.size_bytes,
    dataUrl: d.data_url,
    authorName: d.author_name,
    createdAt: d.created_at,
  }));

  const signatures = (
    db
      .prepare(
        'SELECT id, customer_name, note, place_name, street, house_number, postcode, latitude, longitude, accuracy_meters, image_data_url, signed_at, author_name FROM trip_signatures WHERE trip_id = ? ORDER BY signed_at ASC'
      )
      .all(row.id) as {
      id: string;
      customer_name: string;
      note: string;
      place_name: string;
      street: string;
      house_number: string;
      postcode: string;
      latitude: number | null;
      longitude: number | null;
      accuracy_meters: number | null;
      image_data_url: string;
      signed_at: string;
      author_name: string;
    }[]
  ).map((s) => ({
    id: s.id,
    customerName: s.customer_name,
    note: s.note,
    placeName: s.place_name,
    street: s.street,
    houseNumber: s.house_number,
    postcode: s.postcode,
    latitude: s.latitude,
    longitude: s.longitude,
    accuracyMeters: s.accuracy_meters,
    imageDataUrl: s.image_data_url,
    signedAt: s.signed_at,
    authorName: s.author_name,
  }));

  let fines: { id: string; description: string; amountCents: number; fineDate: string; createdAt: string }[] = [];
  let invoice: {
    id: string;
    amountCents: number;
    vatPercent: number;
    status: InvoiceStatus;
    reference: string;
    customerEmail: string;
    invoiceNote: string;
    dueDate: string;
    sentAt: string;
    updatedAt: string;
  } | null = null;

  if (includeFinancials) {
    fines = (
      db
        .prepare('SELECT id, description, amount_cents, fine_date, created_at FROM trip_fines WHERE trip_id = ? ORDER BY created_at ASC')
        .all(row.id) as {
        id: string;
        description: string;
        amount_cents: number;
        fine_date: string;
        created_at: string;
      }[]
    ).map((f) => ({
      id: f.id,
      description: f.description,
      amountCents: f.amount_cents,
      fineDate: f.fine_date,
      createdAt: f.created_at,
    }));

    const inv = db
      .prepare(
        'SELECT amount_cents, vat_percent, status, reference, customer_email, invoice_note, due_date, sent_at, updated_at FROM trip_invoices WHERE trip_id = ?'
      )
      .get(row.id) as
      | {
          amount_cents: number;
          vat_percent: number;
          status: InvoiceStatus;
          reference: string;
          customer_email: string;
          invoice_note: string;
          due_date: string;
          sent_at: string;
          updated_at: string;
        }
      | undefined;
    if (inv) {
      invoice = {
        id: 'main',
        amountCents: inv.amount_cents,
        vatPercent: Number.isFinite(inv.vat_percent) ? inv.vat_percent : 21,
        status: inv.status,
        reference: inv.reference,
        customerEmail: inv.customer_email || '',
        invoiceNote: inv.invoice_note || '',
        dueDate: inv.due_date || '',
        sentAt: inv.sent_at || '',
        updatedAt: inv.updated_at,
      };
    }
  }

  return {
    id: row.id,
    tripNumber: row.trip_number,
    tripCode: row.trip_code || buildTripCode(row.client, row.trip_date, row.assigned_driver || row.driver, row.trip_number),
    tripDate: row.trip_date,
    driver: row.driver,
    driverNameNorm: row.driver_name_norm,
    assignedDriver: row.assigned_driver,
    assignedDriverNorm: row.assigned_driver_norm,
    createdByUid: '',
    plate: row.plate,
    plateConfirmed: Boolean(row.plate_confirmed),
    plateConfirmedBy: row.plate_confirmed_by,
    plateConfirmedAt: row.plate_confirmed_at,
    client: row.client,
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    cargoDescription: row.cargo_description || '',
    loadingAddress: row.loading_address || '',
    loadingDate: row.loading_date || '',
    loadingTime: row.loading_time || '',
    loadingLat: row.loading_lat ?? null,
    loadingLng: row.loading_lng ?? null,
    unloadingAddress: row.unloading_address || '',
    unloadingDate: row.unloading_date || '',
    unloadingTime: row.unloading_time || '',
    unloadingLat: row.unloading_lat ?? null,
    unloadingLng: row.unloading_lng ?? null,
    loadedAt: row.loaded_at || '',
    loadedBy: row.loaded_by || '',
    startedAt: row.started_at,
    pausedAt: row.paused_at || '',
    pausedBy: row.paused_by || '',
    pausedTotalMs: Number(row.paused_total_ms || 0),
    completedAt: row.completed_at,
    completedBy: row.completed_by,
    locationLat: row.location_lat,
    locationLng: row.location_lng,
    locationAt: row.location_at,
    stops,
    comments,
    fines,
    invoice,
    documents,
    signatures,
  };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public auth status & non-PII driver name suggestions
  app.get('/api/auth/employer-status', (_req, res) => {
    res.json({ configured: isEmployerConfigured() });
  });

  app.post('/api/auth/employer/setup', (req, res) => {
    if (isEmployerConfigured()) {
      res.status(409).json({ error: 'Werkgeverswachtwoord is al ingesteld.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Kies een wachtwoord van minimaal 6 tekens.' });
      return;
    }
    const now = new Date().toISOString();
    const hashed = hashPassword(password);
    const result = db
      .prepare('INSERT OR IGNORE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)')
      .run('employer_password_hash', hashed, now);
    if (result.changes === 0) {
      res.status(409).json({ error: 'Werkgeverswachtwoord is al ingesteld.' });
      return;
    }
    const token = signSession({ role: 'werkgever', name: 'Werkgever', driverNameNorm: '' });
    res.json({ token, role: 'werkgever', name: 'Werkgever' });
  });

  app.post('/api/auth/employer', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Vul het wachtwoord in.' });
      return;
    }
    const envPassword = process.env.EMPLOYER_PASSWORD?.trim();
    if (envPassword) {
      if (!verifyEnvPassword(password, envPassword)) {
        res.status(401).json({ error: 'Onjuist wachtwoord.' });
        return;
      }
    } else {
      const storedHash = getClaimedEmployerHash();
      if (!storedHash) {
        res.status(400).json({ error: 'Stel eerst het werkgeverswachtwoord in.' });
        return;
      }
      if (!verifyScryptHash(password, storedHash)) {
        res.status(401).json({ error: 'Onjuist wachtwoord.' });
        return;
      }
    }
    const token = signSession({ role: 'werkgever', name: 'Werkgever', driverNameNorm: '' });
    res.json({ token, role: 'werkgever', name: 'Werkgever' });
  });

  app.post('/api/auth/driver', (req, res) => {
    const name = cleanStr(req.body?.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Vul je naam in.' });
      return;
    }
    const cleanNorm = normName(name);
    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT id, name FROM drivers WHERE normalized_name = ?')
      .get(cleanNorm) as { id: string; name: string } | undefined;

    let canonicalName = name;
    if (existing) {
      canonicalName = existing.name || name;
      db.prepare('UPDATE drivers SET updated_at = ? WHERE id = ?').run(now, existing.id);
    } else {
      let driverId = slugId(cleanNorm);
      const idClash = db.prepare('SELECT id FROM drivers WHERE id = ?').get(driverId) as { id: string } | undefined;
      if (idClash) {
        driverId = `${driverId}_${crypto.randomBytes(3).toString('hex')}`;
      }
      db.prepare(
        'INSERT INTO drivers (id, name, normalized_name, plate, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(driverId, name, cleanNorm, '', '', now, now);
      emitSseEvent(['werkgever'], 'trip:updated', { reason: 'driver_added', driverName: name });
    }

    const token = signSession({ role: 'chauffeur', name: canonicalName, driverNameNorm: cleanNorm });
    res.json({ token, role: 'chauffeur', name: canonicalName });
  });

  app.post('/api/auth/customer', (req, res) => {
    const clientName = cleanStr(req.body?.clientName, 100);
    const accessCode = typeof req.body?.accessCode === 'string' ? req.body.accessCode.trim() : '';
    if (!clientName || !accessCode) {
      res.status(400).json({ error: 'Vul zowel de opdrachtgevernaam als de toegangscode in.' });
      return;
    }
    const clientNorm = normName(clientName);
    const row = db
      .prepare('SELECT id, name, access_code_hash FROM clients WHERE LOWER(TRIM(name)) = ?')
      .get(clientNorm) as { id: string; name: string; access_code_hash: string } | undefined;
    if (!row || !row.access_code_hash || !verifyScryptHash(accessCode, row.access_code_hash)) {
      res.status(401).json({ error: 'Ongeldige opdrachtgever of toegangscode.' });
      return;
    }
    const token = signSession({
      role: 'klant',
      name: row.name,
      driverNameNorm: '',
      clientNameNorm: normName(row.name),
    });
    res.json({ token, role: 'klant', name: row.name });
  });

  app.get('/api/fleet/driver-names', (_req, res) => {
    const rows = db.prepare('SELECT name FROM drivers ORDER BY name ASC').all() as { name: string }[];
    res.json({ names: rows.map((r) => r.name) });
  });

  app.get('/api/fleet/client-names', (_req, res) => {
    const rows = db
      .prepare("SELECT name FROM clients WHERE access_code_hash != '' ORDER BY name ASC")
      .all() as { name: string }[];
    res.json({ names: rows.map((r) => r.name) });
  });

  // Protected fleet hints
  app.get('/api/fleet/hints', requireAuth, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    if (session.role === 'klant') {
      res.json({
        drivers: [],
        plates: [],
        clients: [session.name],
      });
      return;
    }
    const isAdmin = session.role === 'werkgever';
    const driverRows = db
      .prepare('SELECT id, name, plate, phone FROM drivers ORDER BY name ASC')
      .all() as { id: string; name: string; plate: string; phone: string }[];
    const plateRows = db.prepare('SELECT plate FROM plates ORDER BY plate ASC').all() as { plate: string }[];
    const clientRows = db
      .prepare('SELECT name, email, access_code_hash FROM clients ORDER BY name ASC')
      .all() as { name: string; email: string; access_code_hash: string }[];

    res.json({
      drivers: driverRows.map((d) => ({
        id: d.id,
        name: d.name,
        plate: d.plate,
        phone: isAdmin ? d.phone : '',
      })),
      plates: plateRows.map((p) => p.plate),
      clients: clientRows.map((c) => c.name),
      ...(isAdmin
        ? {
            clientDetails: clientRows.map((c) => ({
              name: c.name,
              email: c.email || '',
              hasAccessCode: Boolean(c.access_code_hash),
            })),
          }
        : {}),
    });
  });

  app.post('/api/fleet/drivers', requireEmployer, (req, res) => {
    const name = cleanStr(req.body?.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Naam is verplicht.' });
      return;
    }
    const cleanNorm = normName(name);
    const plate = cleanStr(req.body?.plate, 24).toUpperCase();
    const phone = cleanStr(req.body?.phone, 40);
    const now = new Date().toISOString();
    const id = slugId(cleanNorm);

    db.prepare(
      `INSERT INTO drivers (id, name, normalized_name, plate, phone, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(normalized_name) DO UPDATE SET name = excluded.name, plate = excluded.plate, phone = excluded.phone, updated_at = excluded.updated_at`
    ).run(id, name, cleanNorm, plate, phone, now, now);
    if (plate) ensurePlateRow(plate);
    res.json({ ok: true });
  });

  app.put('/api/fleet/drivers/rename', requireEmployer, (req, res) => {
    const oldName = cleanStr(req.body?.oldName, 80);
    const newName = cleanStr(req.body?.newName, 80);
    const plate = cleanStr(req.body?.plate, 24).toUpperCase();
    const phone = cleanStr(req.body?.phone, 40);
    if (!oldName || !newName) {
      res.status(400).json({ error: 'Oude en nieuwe naam zijn verplicht.' });
      return;
    }
    const oldNorm = normName(oldName);
    const newNorm = normName(newName);
    const now = new Date().toISOString();
    const newId = slugId(newNorm);

    db.exec('BEGIN');
    try {
      if (oldNorm !== newNorm) {
        db.prepare('DELETE FROM drivers WHERE normalized_name = ?').run(oldNorm);
      }
      db.prepare(
        `INSERT INTO drivers (id, name, normalized_name, plate, phone, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(normalized_name) DO UPDATE SET name = excluded.name, plate = excluded.plate, phone = excluded.phone, updated_at = excluded.updated_at`
      ).run(newId, newName, newNorm, plate, phone, now, now);

      const tripRes = db
        .prepare(
          `UPDATE trips SET driver = ?, driver_name_norm = ?, assigned_driver = ?, assigned_driver_norm = ?, updated_at = ?
           WHERE driver_name_norm = ? OR assigned_driver_norm = ?`
        )
        .run(newName, newNorm, newName, newNorm, now, oldNorm, oldNorm);

      db.prepare('UPDATE driver_locations SET driver_name = ?, driver_name_norm = ? WHERE driver_name_norm = ?').run(
        newName,
        newNorm,
        oldNorm
      );
      db.prepare('UPDATE route_points SET driver_name = ?, driver_name_norm = ? WHERE driver_name_norm = ?').run(
        newName,
        newNorm,
        oldNorm
      );
      if (plate) ensurePlateRow(plate);
      db.exec('COMMIT');
      res.json({ updatedTrips: Number(tripRes.changes || 0) });
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  });

  app.delete('/api/fleet/drivers', requireEmployer, (req, res) => {
    const name = cleanStr(req.query.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Naam ontbreekt.' });
      return;
    }
    db.prepare('DELETE FROM drivers WHERE normalized_name = ?').run(normName(name));
    res.json({ ok: true });
  });

  app.post('/api/fleet/plates', requireEmployerOrDriver, (req, res) => {
    const plate = cleanStr(req.body?.plate, 24).toUpperCase();
    if (!plate) {
      res.status(400).json({ error: 'Kenteken ontbreekt.' });
      return;
    }
    ensurePlateRow(plate);
    res.json({ ok: true });
  });

  app.delete('/api/fleet/plates', requireEmployer, (req, res) => {
    const plate = cleanStr(req.query.plate, 24).toUpperCase();
    if (!plate) {
      res.status(400).json({ error: 'Kenteken ontbreekt.' });
      return;
    }
    db.prepare('DELETE FROM plates WHERE plate = ?').run(plate);
    res.json({ ok: true });
  });

  app.post('/api/fleet/clients', requireEmployerOrDriver, (req, res) => {
    const name = cleanStr(req.body?.name, 100);
    if (!name) {
      res.status(400).json({ error: 'Opdrachtgever ontbreekt.' });
      return;
    }
    ensureClientRow(name);
    res.json({ ok: true });
  });

  app.post('/api/fleet/clients/access-code', requireEmployer, (req, res) => {
    const name = cleanStr(req.body?.name, 100);
    if (!name) {
      res.status(400).json({ error: 'Opdrachtgever ontbreekt.' });
      return;
    }
    const email = cleanStr(req.body?.email, 160);
    const generateCode = Boolean(req.body?.generateCode);
    const providedCode = typeof req.body?.accessCode === 'string' ? req.body.accessCode.trim() : '';
    const plainCode = generateCode
      ? crypto.randomBytes(3).toString('hex').toUpperCase()
      : providedCode;

    if (plainCode && (plainCode.length < 4 || plainCode.length > 64)) {
      res.status(400).json({ error: 'Toegangscode moet tussen 4 en 64 tekens lang zijn.' });
      return;
    }

    ensureClientRow(name);
    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT id, email, access_code_hash FROM clients WHERE LOWER(TRIM(name)) = ?')
      .get(normName(name)) as { id: string; email: string; access_code_hash: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Opdrachtgever niet gevonden.' });
      return;
    }

    const nextHash = plainCode ? hashPassword(plainCode) : existing.access_code_hash;
    const nextEmail = req.body?.email !== undefined ? email : existing.email;
    db.prepare('UPDATE clients SET email = ?, access_code_hash = ?, updated_at = ? WHERE id = ?').run(
      nextEmail,
      nextHash,
      now,
      existing.id
    );

    res.json({
      ok: true,
      name,
      email: nextEmail,
      hasAccessCode: Boolean(nextHash),
      plainAccessCode: plainCode || undefined,
    });
  });

  app.delete('/api/fleet/clients', requireEmployer, (req, res) => {
    const name = cleanStr(req.query.name, 100);
    if (!name) {
      res.status(400).json({ error: 'Opdrachtgever ontbreekt.' });
      return;
    }
    db.prepare('DELETE FROM clients WHERE name = ?').run(name);
    res.json({ ok: true });
  });

  // Trips
  app.get('/api/trips/next-number', requireAuth, (_req, res) => {
    const row = db.prepare('SELECT COALESCE(MAX(trip_number), 944) AS maxNum FROM trips').get() as { maxNum: number };
    res.json({ nextNumber: Math.max(945, Number(row.maxNum || 944) + 1) });
  });

  app.get('/api/trips', requireAuth, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const isAdmin = session.role === 'werkgever';
    let rows: TripRow[];
    if (isAdmin) {
      rows = db.prepare('SELECT * FROM trips ORDER BY trip_date DESC, trip_number DESC LIMIT 1000').all() as unknown as TripRow[];
    } else if (session.role === 'klant') {
      rows = db
        .prepare('SELECT * FROM trips WHERE LOWER(TRIM(client)) = ? ORDER BY trip_date DESC, trip_number DESC LIMIT 1000')
        .all(session.clientNameNorm || '') as unknown as TripRow[];
    } else {
      rows = db
        .prepare(
          'SELECT * FROM trips WHERE driver_name_norm = ? OR assigned_driver_norm = ? ORDER BY trip_date DESC, trip_number DESC LIMIT 1000'
        )
        .all(session.driverNameNorm, session.driverNameNorm) as unknown as TripRow[];
    }
    res.json({ trips: rows.map((r) => hydrateTripRow(r, isAdmin)) });
  });

  app.post('/api/trips', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const isDriver = session.role === 'chauffeur';
    const requestedNumber = Number(req.body?.tripNumber);
    const strictNumber = Boolean(req.body?.strictNumber);
    if (req.body?.tripNumber !== undefined && (!Number.isInteger(requestedNumber) || requestedNumber < 1 || requestedNumber > 9999999)) {
      res.status(400).json({ error: 'Ongeldig ritnummer.' });
      return;
    }
    const tripDateRaw = cleanStr(req.body?.tripDate, 10);
    const tripDate = isDriver ? new Date().toISOString().slice(0, 10) : tripDateRaw;
    if (!isValidDateString(tripDate)) {
      res.status(400).json({ error: 'Ongeldige datum.' });
      return;
    }
    const driver = isDriver ? session.name : cleanStr(req.body?.driver, 80);
    const driverNorm = normName(driver);
    const plate = cleanStr(req.body?.plate, 24).toUpperCase();
    if (isDriver && !plate) {
      res.status(400).json({ error: 'Kenteken is verplicht voor een chauffeur.' });
      return;
    }
    const client = cleanStr(req.body?.client, 100);
    const contactName = cleanStr(req.body?.contactName, 100);
    const contactPhone = cleanStr(req.body?.contactPhone, 40);
    const cargoDescription = cleanStr(req.body?.cargoDescription, 300);
    const loadingAddress = cleanStr(req.body?.loadingAddress, 220);
    const loadingDateRaw = cleanStr(req.body?.loadingDate, 10);
    const loadingDate = loadingDateRaw && isValidDateString(loadingDateRaw) ? loadingDateRaw : '';
    const loadingTime = cleanStr(req.body?.loadingTime, 40);
    const unloadingAddress = cleanStr(req.body?.unloadingAddress, 220);
    const unloadingDateRaw = cleanStr(req.body?.unloadingDate, 10);
    const unloadingDate = unloadingDateRaw && isValidDateString(unloadingDateRaw) ? unloadingDateRaw : '';
    const unloadingTime = cleanStr(req.body?.unloadingTime, 40);

    const now = new Date().toISOString();
    let tripNumber = Number.isInteger(requestedNumber) && requestedNumber >= 1 ? requestedNumber : 0;
    let id = '';
    let tripCode = '';

    db.exec('BEGIN IMMEDIATE');
    try {
      const maxRow = db.prepare('SELECT COALESCE(MAX(trip_number), 944) AS maxNum FROM trips').get() as { maxNum: number };
      const nextAvailable = Math.max(945, Number(maxRow.maxNum || 944) + 1);
      if (tripNumber < 1) {
        tripNumber = nextAvailable;
      } else {
        const dup = db.prepare('SELECT id FROM trips WHERE trip_number = ?').get(tripNumber) as { id: string } | undefined;
        if (dup) {
          if (strictNumber && !isDriver) {
            db.exec('ROLLBACK');
            res.status(409).json({ error: `Ritnummer ${tripNumber} bestaat al. Gebruik een uniek ritnummer.` });
            return;
          }
          tripNumber = nextAvailable;
        }
      }

      tripCode = buildTripCode(client, tripDate, driver, tripNumber);
      id = `trip_${tripNumber}_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;

      db.prepare(
        `INSERT INTO trips (
          id, trip_number, trip_code, trip_date, driver, driver_name_norm, assigned_driver, assigned_driver_norm,
          plate, plate_confirmed, plate_confirmed_by, plate_confirmed_at, client, contact_name, contact_phone,
          cargo_description, loading_address, loading_date, loading_time, unloading_address, unloading_date, unloading_time,
          started_at, completed_at, completed_by, location_lat, location_lng, location_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', NULL, NULL, '', ?, ?)`
      ).run(
        id,
        tripNumber,
        tripCode,
        tripDate,
        driver,
        driverNorm,
        driver,
        driverNorm,
        plate,
        client,
        contactName,
        contactPhone,
        cargoDescription,
        loadingAddress,
        loadingDate,
        loadingTime,
        unloadingAddress,
        unloadingDate,
        unloadingTime,
        now,
        now
      );

      if (plate) ensurePlateRow(plate);
      if (client) ensureClientRow(client);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    const created = db.prepare('SELECT * FROM trips WHERE id = ?').get(id) as unknown as TripRow;
    if (!isDriver && driverNorm) {
      void notifyDriverNewTrip(created);
    }
    broadcastTripUpdate(created);

    if (loadingAddress || unloadingAddress) {
      void (async () => {
        try {
          const [lCoords, uCoords] = await Promise.all([
            loadingAddress ? forwardGeocodeAddress(loadingAddress) : Promise.resolve(null),
            unloadingAddress ? forwardGeocodeAddress(unloadingAddress) : Promise.resolve(null),
          ]);
          if (lCoords || uCoords) {
            db.prepare(
              'UPDATE trips SET loading_lat = COALESCE(?, loading_lat), loading_lng = COALESCE(?, loading_lng), unloading_lat = COALESCE(?, unloading_lat), unloading_lng = COALESCE(?, unloading_lng) WHERE id = ?'
            ).run(lCoords?.lat ?? null, lCoords?.lng ?? null, uCoords?.lat ?? null, uCoords?.lng ?? null, id);
          }
        } catch {
          // achtergrondgeocodering optioneel
        }
      })();
    }

    res.status(201).json({ trip: hydrateTripRow(created, session.role === 'werkgever') });
  });

  app.patch('/api/trips/:tripId/details', requireEmployer, (req, res) => {
    const tripNumber = Number(req.body?.tripNumber);
    if (!Number.isInteger(tripNumber) || tripNumber < 1 || tripNumber > 9999999) {
      res.status(400).json({ error: 'Ongeldig ritnummer.' });
      return;
    }
    const prevTrip = db
      .prepare('SELECT id, trip_date, client, driver_name_norm, assigned_driver_norm FROM trips WHERE id = ?')
      .get(req.params.tripId) as
      | { id: string; trip_date: string; client: string; driver_name_norm: string; assigned_driver_norm: string }
      | undefined;
    if (!prevTrip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    const conflict = db
      .prepare('SELECT id FROM trips WHERE trip_number = ? AND id != ?')
      .get(tripNumber, req.params.tripId) as { id: string } | undefined;
    if (conflict) {
      res.status(409).json({ error: `Ritnummer ${tripNumber} is al in gebruik bij een andere rit.` });
      return;
    }

    const driver = cleanStr(req.body?.driver, 80);
    const driverNorm = normName(driver);
    const plate = cleanStr(req.body?.plate, 24).toUpperCase();
    const tripCode = buildTripCode(prevTrip.client, prevTrip.trip_date, driver, tripNumber);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE trips SET trip_number = ?, trip_code = ?, driver = ?, driver_name_norm = ?, assigned_driver = ?, assigned_driver_norm = ?, plate = ?, updated_at = ? WHERE id = ?`
    ).run(tripNumber, tripCode, driver, driverNorm, driver, driverNorm, plate, now, req.params.tripId);
    if (plate) ensurePlateRow(plate);
    const updated = db.prepare('SELECT * FROM trips WHERE id = ?').get(req.params.tripId) as unknown as TripRow | undefined;
    if (updated) {
      const prevNorm = prevTrip.assigned_driver_norm || prevTrip.driver_name_norm;
      if (driverNorm && driverNorm !== prevNorm) {
        void notifyDriverNewTrip(updated);
      }
      broadcastTripUpdate(updated);
    }
    res.json({ ok: true, tripCode });
  });

  app.patch('/api/trips/:tripId/date', requireEmployer, (req, res) => {
    const tripDate = cleanStr(req.body?.tripDate, 10);
    if (!isValidDateString(tripDate)) {
      res.status(400).json({ error: 'Ongeldige datum.' });
      return;
    }
    const row = db
      .prepare('SELECT trip_number, client, driver, assigned_driver FROM trips WHERE id = ?')
      .get(req.params.tripId) as
      | { trip_number: number; client: string; driver: string; assigned_driver: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    const tripCode = buildTripCode(row.client, tripDate, row.assigned_driver || row.driver, row.trip_number);
    db.prepare('UPDATE trips SET trip_date = ?, trip_code = ?, updated_at = ? WHERE id = ?').run(
      tripDate,
      tripCode,
      new Date().toISOString(),
      req.params.tripId
    );
    const updated = db.prepare('SELECT * FROM trips WHERE id = ?').get(req.params.tripId) as unknown as TripRow | undefined;
    if (updated) broadcastTripUpdate(updated);
    res.json({ ok: true, tripCode });
  });

  app.delete('/api/trips/:tripId', requireEmployer, (req, res) => {
    db.prepare('DELETE FROM trips WHERE id = ?').run(req.params.tripId);
    res.json({ ok: true });
  });

  app.patch('/api/trips/:tripId/client', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const client = cleanStr(req.body?.client, 100);
    const contactName =
      req.body?.contactName !== undefined ? cleanStr(req.body.contactName, 100) : trip.contact_name;
    const contactPhone =
      req.body?.contactPhone !== undefined ? cleanStr(req.body.contactPhone, 40) : trip.contact_phone;
    const tripCode = buildTripCode(client, trip.trip_date, trip.assigned_driver || trip.driver, trip.trip_number);
    db.prepare(
      'UPDATE trips SET client = ?, trip_code = ?, contact_name = ?, contact_phone = ?, updated_at = ? WHERE id = ?'
    ).run(client, tripCode, contactName, contactPhone, new Date().toISOString(), trip.id);
    if (client) ensureClientRow(client);
    const updated = db.prepare('SELECT * FROM trips WHERE id = ?').get(trip.id) as unknown as TripRow | undefined;
    if (updated) broadcastTripUpdate(updated);
    res.json({ ok: true, tripCode });
  });

  app.patch('/api/trips/:tripId/schedule', requireEmployerOrDriver, async (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const cargoDescription =
      req.body?.cargoDescription !== undefined ? cleanStr(req.body.cargoDescription, 300) : trip.cargo_description;
    const loadingAddress =
      req.body?.loadingAddress !== undefined ? cleanStr(req.body.loadingAddress, 220) : trip.loading_address;
    const loadingDateRaw =
      req.body?.loadingDate !== undefined ? cleanStr(req.body.loadingDate, 10) : trip.loading_date;
    const loadingDate = loadingDateRaw && isValidDateString(loadingDateRaw) ? loadingDateRaw : '';
    const loadingTime =
      req.body?.loadingTime !== undefined ? cleanStr(req.body.loadingTime, 40) : trip.loading_time;
    const unloadingAddress =
      req.body?.unloadingAddress !== undefined ? cleanStr(req.body.unloadingAddress, 220) : trip.unloading_address;
    const unloadingDateRaw =
      req.body?.unloadingDate !== undefined ? cleanStr(req.body.unloadingDate, 10) : trip.unloading_date;
    const unloadingDate = unloadingDateRaw && isValidDateString(unloadingDateRaw) ? unloadingDateRaw : '';
    const unloadingTime =
      req.body?.unloadingTime !== undefined ? cleanStr(req.body.unloadingTime, 40) : trip.unloading_time;

    let loadingLat = loadingAddress === trip.loading_address ? trip.loading_lat : null;
    let loadingLng = loadingAddress === trip.loading_address ? trip.loading_lng : null;
    let unloadingLat = unloadingAddress === trip.unloading_address ? trip.unloading_lat : null;
    let unloadingLng = unloadingAddress === trip.unloading_address ? trip.unloading_lng : null;

    if (loadingAddress && loadingLat === null) {
      const coords = await forwardGeocodeAddress(loadingAddress);
      if (coords) {
        loadingLat = coords.lat;
        loadingLng = coords.lng;
      }
    }
    if (unloadingAddress && unloadingLat === null) {
      const coords = await forwardGeocodeAddress(unloadingAddress);
      if (coords) {
        unloadingLat = coords.lat;
        unloadingLng = coords.lng;
      }
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE trips SET cargo_description = ?, loading_address = ?, loading_date = ?, loading_time = ?, loading_lat = ?, loading_lng = ?,
       unloading_address = ?, unloading_date = ?, unloading_time = ?, unloading_lat = ?, unloading_lng = ?, updated_at = ? WHERE id = ?`
    ).run(
      cargoDescription,
      loadingAddress,
      loadingDate,
      loadingTime,
      loadingLat,
      loadingLng,
      unloadingAddress,
      unloadingDate,
      unloadingTime,
      unloadingLat,
      unloadingLng,
      now,
      trip.id
    );
    const updated = db.prepare('SELECT * FROM trips WHERE id = ?').get(trip.id) as unknown as TripRow | undefined;
    if (updated) broadcastTripUpdate(updated);
    res.json({
      cargoDescription,
      loadingAddress,
      loadingDate,
      loadingTime,
      loadingLat,
      loadingLng,
      unloadingAddress,
      unloadingDate,
      unloadingTime,
      unloadingLat,
      unloadingLng,
    });
  });

  app.patch('/api/trips/:tripId/plate-confirm', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const plate = cleanStr(req.body?.plate, 24).toUpperCase();
    if (!plate) {
      res.status(400).json({ error: 'Kenteken ontbreekt.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE trips SET plate = ?, plate_confirmed = 1, plate_confirmed_by = ?, plate_confirmed_at = ?, updated_at = ? WHERE id = ?'
    ).run(plate, session.name, now, now, trip.id);
    ensurePlateRow(plate);
    const updated = db.prepare('SELECT * FROM trips WHERE id = ?').get(trip.id) as unknown as TripRow | undefined;
    if (updated) broadcastTripUpdate(updated);
    res.json({ plateConfirmedAt: now });
  });

  app.patch('/api/trips/:tripId/load', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const loaded = Boolean(req.body?.loaded);
    const now = new Date().toISOString();
    const loadedAt = loaded ? trip.loaded_at || now : '';
    const loadedBy = loaded ? trip.loaded_by || session.name : '';
    db.prepare('UPDATE trips SET loaded_at = ?, loaded_by = ?, updated_at = ? WHERE id = ?').run(
      loadedAt,
      loadedBy,
      now,
      trip.id
    );
    const updated = db.prepare('SELECT * FROM trips WHERE id = ?').get(trip.id) as unknown as TripRow | undefined;
    if (updated) broadcastTripUpdate(updated);
    res.json({ loadedAt, loadedBy });
  });

  app.patch('/api/trips/:tripId/start', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const plate = cleanStr(req.body?.plate, 24).toUpperCase() || trip.plate;
    const client = req.body?.client !== undefined ? cleanStr(req.body.client, 100) : trip.client;
    const contactName = req.body?.contactName !== undefined ? cleanStr(req.body.contactName, 100) : trip.contact_name;
    const contactPhone = req.body?.contactPhone !== undefined ? cleanStr(req.body.contactPhone, 40) : trip.contact_phone;
    const tripCode = buildTripCode(client, trip.trip_date, trip.assigned_driver || trip.driver, trip.trip_number);
    const now = new Date().toISOString();
    const startedAt = trip.started_at || now;
    const plateConfirmedAt = trip.plate_confirmed_at || now;

    let pausedTotalMs = Number(trip.paused_total_ms || 0);
    if (trip.paused_at) {
      const pausedStart = Date.parse(trip.paused_at);
      if (Number.isFinite(pausedStart)) {
        pausedTotalMs += Math.max(0, Date.now() - pausedStart);
      }
    }

    db.prepare(
      `UPDATE trips SET trip_code = ?, plate = ?, plate_confirmed = ?, plate_confirmed_by = ?, plate_confirmed_at = ?,
       client = ?, contact_name = ?, contact_phone = ?, started_at = ?, paused_at = '', paused_by = '', paused_total_ms = ?, updated_at = ? WHERE id = ?`
    ).run(
      tripCode,
      plate,
      plate ? 1 : trip.plate_confirmed,
      plate ? session.name : trip.plate_confirmed_by,
      plate ? plateConfirmedAt : trip.plate_confirmed_at,
      client,
      contactName,
      contactPhone,
      startedAt,
      pausedTotalMs,
      now,
      trip.id
    );
    if (plate) ensurePlateRow(plate);
    if (client) ensureClientRow(client);
    const updated = db.prepare('SELECT * FROM trips WHERE id = ?').get(trip.id) as unknown as TripRow | undefined;
    if (updated) broadcastTripUpdate(updated);
    res.json({ startedAt, plateConfirmedAt: plate ? plateConfirmedAt : '', pausedAt: '', pausedBy: '', pausedTotalMs });
  });

  app.patch('/api/trips/:tripId/pause', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    if (trip.completed_at) {
      res.status(400).json({ error: 'Een afgehandelde rit kan niet op pauze worden gezet.' });
      return;
    }
    const paused = Boolean(req.body?.paused);
    const now = new Date().toISOString();
    const startedAt = trip.started_at || now;
    let pausedAt = trip.paused_at || '';
    let pausedBy = trip.paused_by || '';
    let pausedTotalMs = Number(trip.paused_total_ms || 0);

    if (paused) {
      if (!pausedAt) {
        pausedAt = now;
        pausedBy = session.name;
      }
    } else if (pausedAt) {
      const startMs = Date.parse(pausedAt);
      if (Number.isFinite(startMs)) {
        pausedTotalMs += Math.max(0, Date.now() - startMs);
      }
      pausedAt = '';
      pausedBy = '';
    }

    db.prepare(
      'UPDATE trips SET started_at = ?, paused_at = ?, paused_by = ?, paused_total_ms = ?, updated_at = ? WHERE id = ?'
    ).run(startedAt, pausedAt, pausedBy, pausedTotalMs, now, trip.id);
    const updated = db.prepare('SELECT * FROM trips WHERE id = ?').get(trip.id) as unknown as TripRow | undefined;
    if (updated) broadcastTripUpdate(updated);
    res.json({ startedAt, pausedAt, pausedBy, pausedTotalMs });
  });

  app.patch('/api/trips/:tripId/complete', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const completed = Boolean(req.body?.completed);
    const now = new Date().toISOString();
    const completedAt = completed ? now : '';
    const completedBy = completed ? session.name : '';
    const startedAt = completed && !trip.started_at ? now : trip.started_at;
    let pausedAt = trip.paused_at || '';
    let pausedBy = trip.paused_by || '';
    let pausedTotalMs = Number(trip.paused_total_ms || 0);
    if (completed && pausedAt) {
      const startMs = Date.parse(pausedAt);
      if (Number.isFinite(startMs)) {
        pausedTotalMs += Math.max(0, Date.now() - startMs);
      }
      pausedAt = '';
      pausedBy = '';
    }

    db.prepare(
      'UPDATE trips SET started_at = ?, paused_at = ?, paused_by = ?, paused_total_ms = ?, completed_at = ?, completed_by = ?, updated_at = ? WHERE id = ?'
    ).run(startedAt, pausedAt, pausedBy, pausedTotalMs, completedAt, completedBy, now, trip.id);
    const updated = db.prepare('SELECT * FROM trips WHERE id = ?').get(trip.id) as unknown as TripRow | undefined;
    if (updated) broadcastTripUpdate(updated);
    res.json({ completedAt, completedBy, startedAt, pausedAt, pausedBy, pausedTotalMs });
  });

  app.get('/api/trips/:tripId/live-tracking', requireAuth, async (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }

    let loadingLat = trip.loading_lat ?? null;
    let loadingLng = trip.loading_lng ?? null;
    let unloadingLat = trip.unloading_lat ?? null;
    let unloadingLng = trip.unloading_lng ?? null;

    if (trip.loading_address && loadingLat === null) {
      const coords = await forwardGeocodeAddress(trip.loading_address);
      if (coords) {
        loadingLat = coords.lat;
        loadingLng = coords.lng;
        db.prepare('UPDATE trips SET loading_lat = ?, loading_lng = ? WHERE id = ?').run(
          loadingLat,
          loadingLng,
          trip.id
        );
      }
    }
    if (trip.unloading_address && unloadingLat === null) {
      const coords = await forwardGeocodeAddress(trip.unloading_address);
      if (coords) {
        unloadingLat = coords.lat;
        unloadingLng = coords.lng;
        db.prepare('UPDATE trips SET unloading_lat = ?, unloading_lng = ? WHERE id = ?').run(
          unloadingLat,
          unloadingLng,
          trip.id
        );
      }
    }

    const driverNorm = trip.assigned_driver_norm || trip.driver_name_norm;
    const loc = driverNorm
      ? (db
          .prepare(
            'SELECT latitude, longitude, accuracy_meters, speed_kmh, updated_at FROM driver_locations WHERE driver_name_norm = ?'
          )
          .get(driverNorm) as
          | {
              latitude: number;
              longitude: number;
              accuracy_meters: number | null;
              speed_kmh: number | null;
              updated_at: string;
            }
          | undefined)
      : undefined;

    const driverLat = loc?.latitude ?? trip.location_lat ?? null;
    const driverLng = loc?.longitude ?? trip.location_lng ?? null;
    const driverUpdatedAt = loc?.updated_at || trip.location_at || null;
    const driverAccuracyMeters = loc?.accuracy_meters ?? null;
    const driverSpeedKmh = loc?.speed_kmh ?? null;

    let etaMinutes: number | null = null;
    let etaArrivalIso: string | null = null;
    let remainingKm: number | null = null;
    let etaSource: 'routes_api' | 'estimate' | 'none' = 'none';

    if (!trip.completed_at && driverLat !== null && driverLng !== null && unloadingLat !== null && unloadingLng !== null) {
      const eta = await computeLiveEta(
        { lat: driverLat, lng: driverLng },
        { lat: unloadingLat, lng: unloadingLng },
        driverSpeedKmh
      );
      etaMinutes = eta.etaMinutes;
      etaArrivalIso = eta.etaArrivalIso;
      remainingKm = eta.remainingKm;
      etaSource = eta.etaSource;
    }

    res.json({
      tripId: trip.id,
      driverName: trip.assigned_driver || trip.driver,
      driverLat,
      driverLng,
      driverAccuracyMeters,
      driverSpeedKmh,
      driverUpdatedAt,
      loadingAddress: trip.loading_address || '',
      loadingLat,
      loadingLng,
      unloadingAddress: trip.unloading_address || '',
      unloadingLat,
      unloadingLng,
      etaMinutes,
      etaArrivalIso,
      remainingKm,
      etaSource,
    });
  });

  // Stops
  app.post('/api/trips/:tripId/stops', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const place = cleanStr(req.body?.place, 160);
    if (!place) {
      res.status(400).json({ error: 'Plaats is verplicht.' });
      return;
    }
    const note = cleanStr(req.body?.note, 300);
    const id = `stop_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const createdAt = new Date().toISOString();
    db.prepare('INSERT INTO trip_stops (id, trip_id, place, note, author_name, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      trip.id,
      place,
      note,
      session.name,
      createdAt
    );
    broadcastTripUpdate(trip);
    res.status(201).json({ stop: { id, place, note, authorName: session.name, createdAt } });
  });

  app.delete('/api/trips/:tripId/stops/:stopId', requireEmployer, (req, res) => {
    db.prepare('DELETE FROM trip_stops WHERE id = ? AND trip_id = ?').run(req.params.stopId, req.params.tripId);
    res.json({ ok: true });
  });

  // Comments
  app.post('/api/trips/:tripId/comments', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const text = cleanStr(req.body?.text, 600);
    if (!text) {
      res.status(400).json({ error: 'Opmerking is verplicht.' });
      return;
    }
    const id = `cmt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const createdAt = new Date().toISOString();
    db.prepare('INSERT INTO trip_comments (id, trip_id, author_name, text, created_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      trip.id,
      session.name,
      text,
      createdAt
    );
    res.status(201).json({ comment: { id, authorName: session.name, text, createdAt } });
  });

  app.delete('/api/trips/:tripId/comments/:commentId', requireEmployer, (req, res) => {
    db.prepare('DELETE FROM trip_comments WHERE id = ? AND trip_id = ?').run(req.params.commentId, req.params.tripId);
    res.json({ ok: true });
  });

  // Fines & Invoices (Employer-only)
  app.post('/api/trips/:tripId/fines', requireEmployer, (req, res) => {
    const tripExists = db.prepare('SELECT id FROM trips WHERE id = ?').get(req.params.tripId);
    if (!tripExists) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    const description = cleanStr(req.body?.description, 200);
    const amountCents = Number(req.body?.amountCents);
    const fineDate = cleanStr(req.body?.fineDate, 10);
    if (!description || !Number.isInteger(amountCents) || amountCents < 0) {
      res.status(400).json({ error: 'Ongeldige bekeuring.' });
      return;
    }
    const id = `fine_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const createdAt = new Date().toISOString();
    db.prepare(
      'INSERT INTO trip_fines (id, trip_id, description, amount_cents, fine_date, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, req.params.tripId, description, amountCents, fineDate, createdAt);
    res.status(201).json({ fine: { id, description, amountCents, fineDate, createdAt } });
  });

  app.delete('/api/trips/:tripId/fines/:fineId', requireEmployer, (req, res) => {
    db.prepare('DELETE FROM trip_fines WHERE id = ? AND trip_id = ?').run(req.params.fineId, req.params.tripId);
    res.json({ ok: true });
  });

  app.put('/api/trips/:tripId/invoice', requireEmployer, (req, res) => {
    const tripExists = db.prepare('SELECT id, client FROM trips WHERE id = ?').get(req.params.tripId) as
      | { id: string; client: string }
      | undefined;
    if (!tripExists) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    const amountCents = Number(req.body?.amountCents);
    const vatPercentRaw = Number(req.body?.vatPercent ?? 21);
    const vatPercent = vatPercentRaw === 0 || vatPercentRaw === 9 || vatPercentRaw === 21 ? vatPercentRaw : 21;
    const status = req.body?.status as InvoiceStatus;
    const reference = cleanStr(req.body?.reference, 120);
    const customerEmail = cleanStr(req.body?.customerEmail, 160);
    const invoiceNote = cleanStr(req.body?.invoiceNote, 400);
    const dueDateRaw = cleanStr(req.body?.dueDate, 10);
    const dueDate = dueDateRaw && isValidDateString(dueDateRaw) ? dueDateRaw : '';

    if (
      !Number.isInteger(amountCents) ||
      amountCents < 0 ||
      (status !== 'open' && status !== 'verstuurd' && status !== 'betaald')
    ) {
      res.status(400).json({ error: 'Ongeldige factuurgegevens.' });
      return;
    }

    const existingInv = db
      .prepare('SELECT sent_at FROM trip_invoices WHERE trip_id = ?')
      .get(req.params.tripId) as { sent_at: string } | undefined;
    const updatedAt = new Date().toISOString();
    const sentAt =
      status === 'verstuurd' || status === 'betaald' ? existingInv?.sent_at || updatedAt : '';

    db.prepare(
      `INSERT INTO trip_invoices (trip_id, amount_cents, vat_percent, status, reference, customer_email, invoice_note, due_date, sent_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(trip_id) DO UPDATE SET
         amount_cents = excluded.amount_cents,
         vat_percent = excluded.vat_percent,
         status = excluded.status,
         reference = excluded.reference,
         customer_email = excluded.customer_email,
         invoice_note = excluded.invoice_note,
         due_date = excluded.due_date,
         sent_at = excluded.sent_at,
         updated_at = excluded.updated_at`
    ).run(
      req.params.tripId,
      amountCents,
      vatPercent,
      status,
      reference,
      customerEmail,
      invoiceNote,
      dueDate,
      sentAt,
      updatedAt
    );

    if (customerEmail && tripExists.client) {
      db.prepare("UPDATE clients SET email = ?, updated_at = ? WHERE LOWER(TRIM(name)) = ? AND email = ''").run(
        customerEmail,
        updatedAt,
        normName(tripExists.client)
      );
    }

    res.json({
      invoice: {
        id: 'main',
        amountCents,
        vatPercent,
        status,
        reference,
        customerEmail,
        invoiceNote,
        dueDate,
        sentAt,
        updatedAt,
      },
    });
  });

  // Documents
  app.post('/api/trips/:tripId/documents', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const fileName = cleanStr(req.body?.fileName, 160);
    const contentType = cleanStr(req.body?.contentType, 120) || 'application/octet-stream';
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    if (!fileName || !dataUrl || dataUrl.length > 750000 || !isAllowedDocumentDataUrl(dataUrl)) {
      res.status(400).json({ error: 'Ongeldig of te groot bestand (alleen afbeeldingen, PDF of tekst).' });
      return;
    }
    const id = `doc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const createdAt = new Date().toISOString();
    db.prepare(
      'INSERT INTO trip_documents (id, trip_id, file_name, content_type, size_bytes, data_url, author_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, trip.id, fileName, contentType, dataUrl.length, dataUrl, session.name, createdAt);
    res.status(201).json({
      document: { id, fileName, contentType, sizeBytes: dataUrl.length, dataUrl, authorName: session.name, createdAt },
    });
  });

  app.delete('/api/trips/:tripId/documents/:docId', requireEmployer, (req, res) => {
    db.prepare('DELETE FROM trip_documents WHERE id = ? AND trip_id = ?').run(req.params.docId, req.params.tripId);
    res.json({ ok: true });
  });

  // Signatures
  app.post('/api/trips/:tripId/signatures', requireEmployerOrDriver, async (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const customerName = cleanStr(req.body?.customerName, 100);
    const note = cleanStr(req.body?.note, 300);
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
    const latitude = typeof req.body?.latitude === 'number' && Number.isFinite(req.body.latitude) ? req.body.latitude : null;
    const longitude =
      typeof req.body?.longitude === 'number' && Number.isFinite(req.body.longitude) ? req.body.longitude : null;
    const accuracyMeters =
      typeof req.body?.accuracyMeters === 'number' && Number.isFinite(req.body.accuracyMeters)
        ? req.body.accuracyMeters
        : null;

    if (!customerName || !imageDataUrl || imageDataUrl.length > 120000 || !isAllowedSignatureDataUrl(imageDataUrl)) {
      res.status(400).json({ error: 'Ongeldige handtekening.' });
      return;
    }

    const resolved =
      latitude !== null && longitude !== null
        ? await reverseGeocodeCoords(latitude, longitude)
        : { street: '', houseNumber: '', postcode: '', placeName: '' };

    const id = `sig_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const signedAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO trip_signatures (
        id, trip_id, customer_name, note, place_name, street, house_number, postcode,
        latitude, longitude, accuracy_meters, image_data_url, signed_at, author_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      trip.id,
      customerName,
      note,
      resolved.placeName,
      resolved.street,
      resolved.houseNumber,
      resolved.postcode,
      latitude,
      longitude,
      accuracyMeters,
      imageDataUrl,
      signedAt,
      session.name
    );

    res.status(201).json({
      signature: {
        id,
        customerName,
        note,
        placeName: resolved.placeName,
        street: resolved.street,
        houseNumber: resolved.houseNumber,
        postcode: resolved.postcode,
        latitude,
        longitude,
        accuracyMeters,
        imageDataUrl,
        signedAt,
        authorName: session.name,
      },
    });
  });

  app.post('/api/trips/:tripId/signatures/:sigId/resolve-address', requireEmployerOrDriver, async (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const { trip, allowed } = checkTripAccess(String(req.params.tripId), session);
    if (!trip) {
      res.status(404).json({ error: 'Rit niet gevonden.' });
      return;
    }
    if (!allowed) {
      res.status(403).json({ error: 'Geen toegang tot deze rit.' });
      return;
    }
    const sig = db
      .prepare('SELECT id, latitude, longitude, street, house_number, postcode, place_name FROM trip_signatures WHERE id = ? AND trip_id = ?')
      .get(req.params.sigId, trip.id) as
      | {
          id: string;
          latitude: number | null;
          longitude: number | null;
          street: string;
          house_number: string;
          postcode: string;
          place_name: string;
        }
      | undefined;
    if (!sig) {
      res.status(404).json({ error: 'Handtekening niet gevonden.' });
      return;
    }
    if (sig.latitude === null || sig.longitude === null) {
      res.status(400).json({ error: 'Geen GPS-coördinaten beschikbaar bij deze handtekening.' });
      return;
    }
    const resolved = await reverseGeocodeCoords(sig.latitude, sig.longitude);
    if (resolved.street || resolved.houseNumber || resolved.postcode || resolved.placeName) {
      db.prepare(
        'UPDATE trip_signatures SET street = ?, house_number = ?, postcode = ?, place_name = ? WHERE id = ? AND trip_id = ?'
      ).run(resolved.street, resolved.houseNumber, resolved.postcode, resolved.placeName, sig.id, trip.id);
      res.json(resolved);
      return;
    }
    res.json({
      street: sig.street,
      houseNumber: sig.house_number,
      postcode: sig.postcode,
      placeName: sig.place_name,
    });
  });

  app.patch('/api/trips/:tripId/signatures/:sigId/address', requireEmployer, (req, res) => {
    const street = cleanStr(req.body?.street, 120);
    const houseNumber = cleanStr(req.body?.houseNumber, 24);
    const postcode = cleanStr(req.body?.postcode, 24);
    const placeName = cleanStr(req.body?.placeName, 100);
    db.prepare(
      'UPDATE trip_signatures SET street = ?, house_number = ?, postcode = ?, place_name = ? WHERE id = ? AND trip_id = ?'
    ).run(street, houseNumber, postcode, placeName, req.params.sigId, req.params.tripId);
    res.json({ ok: true });
  });

  app.delete('/api/trips/:tripId/signatures/:sigId', requireEmployer, (req, res) => {
    db.prepare('DELETE FROM trip_signatures WHERE id = ? AND trip_id = ?').run(req.params.sigId, req.params.tripId);
    res.json({ ok: true });
  });

  // Live locations & route history
  app.post('/api/locations', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const driverName = session.role === 'chauffeur' ? session.name : cleanStr(req.body?.driverName, 80);
    const driverNorm = normName(driverName);
    if (!driverNorm) {
      res.status(400).json({ error: 'Chauffeursnaam ontbreekt.' });
      return;
    }
    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      res.status(400).json({ error: 'Ongeldige coördinaten.' });
      return;
    }
    const accuracyMeters =
      typeof req.body?.accuracyMeters === 'number' && Number.isFinite(req.body.accuracyMeters)
        ? req.body.accuracyMeters
        : null;
    const speedKmh =
      typeof req.body?.speedKmh === 'number' && Number.isFinite(req.body.speedKmh) ? req.body.speedKmh : null;
    const activeTripId = cleanStr(req.body?.activeTripId, 128);
    const nowIso = new Date().toISOString();
    const todayDate = nowIso.slice(0, 10);
    const driverKey = slugId(driverNorm);

    db.prepare(
      `INSERT INTO driver_locations (driver_key, driver_name, driver_name_norm, latitude, longitude, accuracy_meters, speed_kmh, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(driver_name_norm) DO UPDATE SET driver_name = excluded.driver_name, latitude = excluded.latitude, longitude = excluded.longitude, accuracy_meters = excluded.accuracy_meters, speed_kmh = excluded.speed_kmh, updated_at = excluded.updated_at`
    ).run(driverKey, driverName, driverNorm, latitude, longitude, accuracyMeters, speedKmh, nowIso);

    db.prepare(
      `INSERT INTO route_points (id, driver_name, driver_name_norm, trip_date, latitude, longitude, accuracy_meters, speed_kmh, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `rp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      driverName,
      driverNorm,
      todayDate,
      latitude,
      longitude,
      accuracyMeters,
      speedKmh,
      nowIso
    );

    if (activeTripId) {
      const { trip, allowed } = checkTripAccess(activeTripId, session);
      if (trip && allowed) {
        db.prepare(
          'UPDATE trips SET location_lat = ?, location_lng = ?, location_at = ?, updated_at = ? WHERE id = ?'
        ).run(latitude, longitude, nowIso, nowIso, trip.id);
      }
    }

    const activeClientRows = db
      .prepare(
        "SELECT DISTINCT LOWER(TRIM(client)) AS cnorm FROM trips WHERE (driver_name_norm = ? OR assigned_driver_norm = ?) AND completed_at = '' AND TRIM(client) != ''"
      )
      .all(driverNorm, driverNorm) as { cnorm: string }[];
    const channels = ['werkgever', ...activeClientRows.map((r) => `client:${r.cnorm}`)];
    emitSseEvent(channels, 'location:updated', { driverName, updatedAt: nowIso });

    res.json({ ok: true });
  });

  app.get('/api/locations', requireEmployer, (_req, res) => {
    const locRows = db.prepare('SELECT * FROM driver_locations').all() as {
      driver_key: string;
      driver_name: string;
      driver_name_norm: string;
      latitude: number;
      longitude: number;
      accuracy_meters: number | null;
      speed_kmh: number | null;
      updated_at: string;
    }[];
    const driverRows = db.prepare('SELECT name, normalized_name FROM drivers').all() as {
      name: string;
      normalized_name: string;
    }[];

    const byNorm = new Map<
      string,
      {
        driverKey: string;
        driverName: string;
        latitude: number | null;
        longitude: number | null;
        accuracyMeters: number | null;
        speedKmh: number | null;
        updatedAt: string | null;
      }
    >();

    for (const row of locRows) {
      byNorm.set(row.driver_name_norm, {
        driverKey: row.driver_key,
        driverName: row.driver_name,
        latitude: row.latitude,
        longitude: row.longitude,
        accuracyMeters: row.accuracy_meters,
        speedKmh: row.speed_kmh,
        updatedAt: row.updated_at,
      });
    }

    for (const drv of driverRows) {
      if (!byNorm.has(drv.normalized_name)) {
        byNorm.set(drv.normalized_name, {
          driverKey: slugId(drv.normalized_name),
          driverName: drv.name,
          latitude: null,
          longitude: null,
          accuracyMeters: null,
          speedKmh: null,
          updatedAt: null,
        });
      }
    }

    const overview = [...byNorm.values()].sort((a, b) => a.driverName.localeCompare(b.driverName, 'nl-NL'));
    res.json({ locations: overview });
  });

  app.get('/api/route-points', requireEmployer, (req, res) => {
    const driver = normName(cleanStr(req.query.driver, 80));
    const date = cleanStr(req.query.date, 10);
    if (!driver || !isValidDateString(date)) {
      res.json({ points: [] });
      return;
    }
    const rows = db
      .prepare(
        'SELECT id, driver_name, trip_date, latitude, longitude, accuracy_meters, speed_kmh, recorded_at FROM route_points WHERE driver_name_norm = ? AND trip_date = ? ORDER BY recorded_at ASC LIMIT 250'
      )
      .all(driver, date) as {
      id: string;
      driver_name: string;
      trip_date: string;
      latitude: number;
      longitude: number;
      accuracy_meters: number | null;
      speed_kmh: number | null;
      recorded_at: string;
    }[];
    res.json({
      points: rows.map((r) => ({
        id: r.id,
        driverName: r.driver_name,
        tripDate: r.trip_date,
        latitude: r.latitude,
        longitude: r.longitude,
        accuracyMeters: r.accuracy_meters,
        speedKmh: r.speed_kmh,
        recordedAt: r.recorded_at,
      })),
    });
  });

  app.post('/api/fleet/seed', requireEmployer, (_req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();

    const sampleDrivers = [
      { name: 'Jeffrey Raatjes', plate: 'BB200P', lat: 53.16567, lng: 6.76706, acc: 11 },
      { name: 'Klaas Van Der Wiel', plate: 'VN912K', lat: 53.16542, lng: 6.76691, acc: 14 },
      { name: 'Robbin Prins', plate: '04BPN8', lat: 53.16518, lng: 6.76715, acc: 9 },
      { name: 'Sven Visser', plate: 'VGH45B', lat: null, lng: null, acc: null },
    ];

    db.exec('BEGIN');
    try {
      for (const d of sampleDrivers) {
        const dNorm = normName(d.name);
        const dId = slugId(dNorm);
        db.prepare(
          `INSERT INTO drivers (id, name, normalized_name, plate, phone, created_at, updated_at)
           VALUES (?, ?, ?, ?, '', ?, ?)
           ON CONFLICT(normalized_name) DO UPDATE SET plate = excluded.plate, updated_at = excluded.updated_at`
        ).run(dId, d.name, dNorm, d.plate, now, now);
        ensurePlateRow(d.plate);
        if (d.lat !== null && d.lng !== null) {
          db.prepare(
            `INSERT INTO driver_locations (driver_key, driver_name, driver_name_norm, latitude, longitude, accuracy_meters, speed_kmh, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, ?)
             ON CONFLICT(driver_name_norm) DO UPDATE SET latitude = excluded.latitude, longitude = excluded.longitude, accuracy_meters = excluded.accuracy_meters, updated_at = excluded.updated_at`
          ).run(dId, d.name, dNorm, d.lat, d.lng, d.acc, now);
        }
      }

      for (const c of ['AZexpress', 'DHL', 'PostNL']) {
        ensureClientRow(c);
      }

      db.prepare(
        `INSERT OR IGNORE INTO trips (
          id, trip_number, trip_code, trip_date, driver, driver_name_norm, assigned_driver, assigned_driver_norm,
          plate, plate_confirmed, plate_confirmed_by, plate_confirmed_at, client, contact_name, contact_phone,
          cargo_description, loading_address, loading_date, loading_time, loading_lat, loading_lng,
          unloading_address, unloading_date, unloading_time, unloading_lat, unloading_lng,
          loaded_at, loaded_by, started_at, completed_at, completed_by, location_lat, location_lng, location_at, created_at, updated_at
        ) VALUES ('trip_944_seed', 944, ?, ?, 'Jeffrey Raatjes', 'jeffrey raatjes', 'Jeffrey Raatjes', 'jeffrey raatjes',
          'BB200P', 1, 'Jeffrey Raatjes', ?, 'AZexpress', 'Marco Bakker', '06-12345678',
          '6 europallets koelverse pakketten (3.200 kg)', 'Industrieweg 14, 9601 LJ Hoogezand', ?, '08:00 - 09:30', 53.16567, 6.76706,
          'Waalhaven Oostzijde 85, 3087 BM Rotterdam', ?, '13:30 - 15:00', 51.8832, 4.4321,
          ?, 'Jeffrey Raatjes', ?, '', '', 53.16567, 6.76706, ?, ?, ?)`
      ).run(
        buildTripCode('AZexpress', today, 'Jeffrey Raatjes', 944),
        today,
        now,
        today,
        today,
        now,
        now,
        now,
        now,
        now
      );

      db.prepare(
        `INSERT OR IGNORE INTO trips (
          id, trip_number, trip_code, trip_date, driver, driver_name_norm, assigned_driver, assigned_driver_norm,
          plate, plate_confirmed, plate_confirmed_by, plate_confirmed_at, client, contact_name, contact_phone,
          cargo_description, loading_address, loading_date, loading_time, loading_lat, loading_lng,
          unloading_address, unloading_date, unloading_time, unloading_lat, unloading_lng,
          loaded_at, loaded_by, started_at, completed_at, completed_by, location_lat, location_lng, location_at, created_at, updated_at
        ) VALUES ('trip_943_seed', 943, ?, ?, 'Klaas Van Der Wiel', 'klaas van der wiel', 'Klaas Van Der Wiel', 'klaas van der wiel',
          'VN912K', 1, 'Klaas Van Der Wiel', ?, 'PostNL', 'Sophie de Vries', '06-87654321',
          '12 rolcontainers sorteercentrum', 'Bornholmstraat 44, 9723 AZ Groningen', ?, '07:00 - 08:00', 53.2102, 6.6054,
          'Laagraven 12, 3439 LG Nieuwegein', ?, '11:00 - 12:30', 52.0462, 5.1255,
          ?, 'Klaas Van Der Wiel', ?, ?, 'Klaas Van Der Wiel', 53.16542, 6.76691, ?, ?, ?)`
      ).run(
        buildTripCode('PostNL', today, 'Klaas Van Der Wiel', 943),
        today,
        now,
        today,
        today,
        now,
        now,
        now,
        now,
        now,
        now
      );

      db.prepare(
        `INSERT OR IGNORE INTO trip_invoices (trip_id, amount_cents, vat_percent, status, reference, customer_email, invoice_note, due_date, sent_at, updated_at)
         VALUES ('trip_943_seed', 42500, 21, 'betaald', 'FAC-2026-0943', 'facturen@postnl.example', 'Transport Groningen - Nieuwegein', ?, ?, ?)`
      ).run(today, now, now);

      db.prepare(
        `INSERT OR IGNORE INTO trips (
          id, trip_number, trip_code, trip_date, driver, driver_name_norm, assigned_driver, assigned_driver_norm,
          plate, plate_confirmed, plate_confirmed_by, plate_confirmed_at, client, contact_name, contact_phone,
          cargo_description, loading_address, loading_date, loading_time, loading_lat, loading_lng,
          unloading_address, unloading_date, unloading_time, unloading_lat, unloading_lng,
          loaded_at, loaded_by, started_at, completed_at, completed_by, location_lat, location_lng, location_at, created_at, updated_at
        ) VALUES ('trip_942_seed', 942, ?, ?, 'Robbin Prins', 'robbin prins', 'Robbin Prins', 'robbin prins',
          '04BPN8', 0, '', '', 'DHL', 'Henk Janssen', '06-55443322',
          '4 pallets machineonderdelen', 'Bedrijvenweg 9, 9405 BL Assen', ?, '09:30 - 10:30', 52.9927, 6.5642,
          'De Hoef 28, 3811 AA Amersfoort', ?, '14:00 - 16:00', 52.1561, 5.3878,
          '', '', '', '', '', 53.16518, 6.76715, ?, ?, ?)`
      ).run(buildTripCode('DHL', today, 'Robbin Prins', 942), today, today, today, now, now, now);

      db.prepare(
        `INSERT OR IGNORE INTO route_points (id, driver_name, driver_name_norm, trip_date, latitude, longitude, accuracy_meters, speed_kmh, recorded_at)
         VALUES
           ('rp_seed_1', 'Jeffrey Raatjes', 'jeffrey raatjes', ?, 53.16567, 6.76706, 11, 48, ?),
           ('rp_seed_2', 'Jeffrey Raatjes', 'jeffrey raatjes', ?, 53.16812, 6.77125, 8, 62, ?),
           ('rp_seed_3', 'Jeffrey Raatjes', 'jeffrey raatjes', ?, 53.17045, 6.7759, 9, 0, ?)`
      ).run(
        today,
        new Date(Date.now() - 10 * 60000).toISOString(),
        today,
        new Date(Date.now() - 5 * 60000).toISOString(),
        today,
        now
      );
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    res.json({ ok: true });
  });

  // Live SSE events & Web Push subscriptions
  app.get('/api/events', (req, res) => {
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : queryToken;
    const session = token ? verifyToken(token) : null;
    if (!session) {
      res.status(401).json({ error: 'Niet aangemeld.' });
      return;
    }
    const channel =
      session.role === 'werkgever'
        ? 'werkgever'
        : session.role === 'klant'
          ? `client:${session.clientNameNorm || normName(session.name)}`
          : session.driverNameNorm;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write('retry: 5000\n: connected\n\n');
    registerSseClient(channel, res);

    const keepalive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        // ignore
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepalive);
      unregisterSseClient(channel, res);
    });
  });

  app.get('/api/push/vapid-public-key', requireAuth, (_req, res) => {
    res.json({ publicKey: effectiveVapidPublicKey });
  });

  app.post('/api/push/subscribe', requireEmployerOrDriver, (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    const p256dh = typeof req.body?.keys?.p256dh === 'string' ? req.body.keys.p256dh.trim() : '';
    const auth = typeof req.body?.keys?.auth === 'string' ? req.body.keys.auth.trim() : '';
    if (!endpoint || !p256dh || !auth || endpoint.length > 2000) {
      res.status(400).json({ error: 'Ongeldige push-abonnementgegevens.' });
      return;
    }
    const driverName = session.name;
    const driverNorm = session.driverNameNorm || normName(session.name);
    const now = new Date().toISOString();
    const id = `push_${crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24)}`;

    db.prepare(
      `INSERT INTO push_subscriptions (id, driver_name, driver_name_norm, endpoint, p256dh, auth, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET driver_name = excluded.driver_name, driver_name_norm = excluded.driver_name_norm, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = excluded.updated_at`
    ).run(id, driverName, driverNorm, endpoint, p256dh, auth, now, now);

    res.json({ ok: true });
  });

  app.post('/api/push/test', requireEmployerOrDriver, async (req: AuthenticatedRequest, res) => {
    const session = req.authSession!;
    const driverNorm = session.driverNameNorm || normName(session.name);
    const sub = db
      .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE driver_name_norm = ? ORDER BY updated_at DESC LIMIT 1')
      .get(driverNorm) as { id: string; endpoint: string; p256dh: string; auth: string } | undefined;

    if (!sub) {
      res.status(404).json({ error: 'Geen actief push-abonnement gevonden voor deze naam.' });
      return;
    }
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({
          title: 'AZexpress · Pushmeldingen actief',
          body: `Pushmeldingen staan aan voor ${session.name}. Je ontvangt meldingen zodra er een nieuwe rit klaarstaat.`,
          url: '/',
        }),
        { TTL: 300 }
      );
      res.json({ ok: true });
    } catch (err) {
      const statusCode = (err as { statusCode?: number } | undefined)?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
      }
      res.status(502).json({ error: 'Testmelding kon niet naar de pushserver worden verstuurd.' });
    }
  });

  app.delete('/api/push/subscribe', requireAuth, (req, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (endpoint) {
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);
    }
    res.json({ ok: true });
  });

  // Unknown API route guard
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API-route niet gevonden.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const allowedHosts = ['.run.app'];
    try {
      if (process.env.APP_URL) {
        allowedHosts.push(new URL(process.env.APP_URL).hostname);
      }
    } catch {
      // negeer ongeldige APP_URL
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
        allowedHosts,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
