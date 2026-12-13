import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
  CustomerSignature,
  DriverOverview,
  Fine,
  FleetHints,
  Invoice,
  InvoiceStatus,
  RoutePoint,
  Stop,
  Trip,
  TripComment,
  TripDocument,
  TripLiveTracking,
} from './types';

let activeToken: string | null = null;

export function setApiToken(token: string | null): void {
  activeToken = token;
}

// Vaste werkgeverswachtwoord zoals jij wilt
const EMPLOYER_PASSWORD = 'AZexpress2027';
const EMPLOYER_TOKEN = 'employer-token';

// Helpers
function tripRef(tripId: string) {
  return doc(db, 'trips', tripId);
}

async function getTripDoc(tripId: string): Promise<Record<string, unknown>> {
  const snap = await getDoc(tripRef(tripId));
  if (!snap.exists()) throw new Error('Rit niet gevonden');
  return { id: snap.id, ...snap.data() } as Record<string, unknown>;
}

async function updateTrip(tripId: string, data: Record<string, unknown>) {
  await updateDoc(tripRef(tripId), { ...data, updatedAt: new Date().toISOString() });
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

// --- AUTH ---

export async function getEmployerAuthStatus(): Promise<{ configured: boolean }> {
  return { configured: true };
}

export async function setupEmployerPassword(_password: string): Promise<{ token: string; role: 'werkgever'; name: string }> {
  await setDoc(doc(db, 'settings', 'employer'), {
    employerName: 'AZexpress',
    configured: true,
    hasPassword: true,
    updatedAt: new Date().toISOString(),
  });
  return { token: EMPLOYER_TOKEN, role: 'werkgever', name: 'AZexpress' };
}

export async function loginEmployerWithPassword(password: string): Promise<{ token: string; role: 'werkgever'; name: string }> {
  if (password !== EMPLOYER_PASSWORD) throw new Error('Onjuist wachtwoord');
  await setDoc(
    doc(db, 'settings', 'employer'),
    { employerName: 'AZexpress', configured: true, hasPassword: true, updatedAt: new Date().toISOString() },
    { merge: true }
  );
  return { token: EMPLOYER_TOKEN, role: 'werkgever', name: 'AZexpress' };
}

export async function loginDriverByName(name: string): Promise<{ token: string; role: 'chauffeur'; name: string }> {
  const clean = name.trim();
  if (!clean) throw new Error('Voer een naam in');
  const ref = doc(db, 'drivers', clean);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    // Chauffeur bestaat nog niet -> automatisch aanmaken
    await setDoc(ref, {
      name: clean,
      active: true,
      createdBySelf: true,
      createdAt: new Date().toISOString(),
    });
  }
  return { token: `driver-${clean}`, role: 'chauffeur', name: clean };
}

export async function loginCustomerWithCode(
  clientName: string,
  accessCode: string
): Promise<{ token: string; role: 'klant'; name: string }> {
  const snap = await getDoc(doc(db, 'clients', clientName.trim()));
  if (!snap.exists()) throw new Error('Opdrachtgever niet gevonden');
  const data = snap.data() as Record<string, unknown>;
  if (!data.accessCode || data.accessCode !== accessCode) throw new Error('Onjuiste toegangscode');
  return { token: `customer-${clientName}`, role: 'klant', name: clientName };
}

export async function listLoginDriverNames(): Promise<string[]> {
  const snap = await getDocs(collection(db, 'drivers'));
  return snap.docs.map((d) => ((d.data() as Record<string, unknown>).name as string) || d.id).sort();
}

export async function listLoginClientNames(): Promise<string[]> {
  const snap = await getDocs(collection(db, 'clients'));
  return snap.docs.map((d) => ((d.data() as Record<string, unknown>).name as string) || d.id).sort();
}

// --- FLEET / HINTS ---

export async function fetchFleetHints(_isAdmin?: boolean): Promise<FleetHints> {
  const [driversSnap, clientsSnap, platesSnap] = await Promise.all([
    getDocs(collection(db, 'drivers')),
    getDocs(collection(db, 'clients')),
    getDocs(collection(db, 'plates')),
  ]);
  const driverNames = driversSnap.docs.map((d) => ((d.data() as Record<string, unknown>).name as string) || d.id);
  const clientNames = clientsSnap.docs.map((d) => ((d.data() as Record<string, unknown>).name as string) || d.id);
  const plates = platesSnap.docs.map((d) => ((d.data() as Record<string, unknown>).plate as string) || d.id);
  return {
    driverNames,
    clientNames,
    plates,
    drivers: driverNames,
    clients: clientNames,
  } as unknown as FleetHints;
}

// --- TRIPS ---

export async function listTrips(_isAdmin?: boolean, _driverName?: string): Promise<Trip[]> {
  const snap = await getDocs(collection(db, 'trips'));
  let trips = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Trip[];
  if (_driverName) {
    trips = trips.filter((t) => (t as unknown as Record<string, unknown>).driver === _driverName);
  }
  return trips.sort((a, b) => {
    const an = (a as unknown as Record<string, unknown>).tripNumber as number || 0;
    const bn = (b as unknown as Record<string, unknown>).tripNumber as number || 0;
    return bn - an;
  });
}

export async function fetchNextTripNumber(): Promise<number> {
  const snap = await getDocs(collection(db, 'trips'));
  let max = 944;
  snap.docs.forEach((d) => {
    const n = (d.data() as Record<string, unknown>).tripNumber as number;
    if (typeof n === 'number' && n > max) max = n;
  });
  return max + 1;
}

export async function createTrip(input: {
  tripNumber?: number;
  strictNumber?: boolean;
  driver: string;
  plate: string;
  client: string;
  contactName: string;
  contactPhone: string;
  tripDate: string;
  isDriver: boolean;
  cargoDescription?: string;
  loadingAddress?: string;
  loadingDate?: string;
  loadingTime?: string;
  unloadingAddress?: string;
  unloadingDate?: string;
  unloadingTime?: string;
}): Promise<Trip> {
  const tripNumber = input.tripNumber ?? (await fetchNextTripNumber());
  const now = new Date().toISOString();
  const tripData: Record<string, unknown> = {
    ...input,
    tripNumber,
    status: 'open',
    stops: [],
    comments: [],
    fines: [],
    documents: [],
    signatures: [],
    startedAt: null,
    pausedAt: null,
    pausedBy: '',
    pausedTotalMs: 0,
    loadedAt: null,
    loadedBy: '',
    completedAt: null,
    completedBy: '',
    plateConfirmedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const ref = await addDoc(collection(db, 'trips'), tripData);
  // Zorg dat chauffeur, opdrachtgever en kenteken ook bestaan voor de hints
  if (input.driver) await setDoc(doc(db, 'drivers', input.driver), { name: input.driver, active: true }, { merge: true });
  if (input.client) await setDoc(doc(db, 'clients', input.client), { name: input.client }, { merge: true });
  if (input.plate) await setDoc(doc(db, 'plates', input.plate), { plate: input.plate }, { merge: true });
  return { id: ref.id, ...tripData } as unknown as Trip;
}

export async function updateTripDetails(
  tripId: string,
  data: { tripNumber: number; driver: string; plate: string }
): Promise<void> {
  await updateTrip(tripId, data);
}

export async function updateTripClient(
  tripId: string,
  data: { client: string; contactName?: string; contactPhone?: string }
): Promise<void> {
  await updateTrip(tripId, data);
  if (data.client) await setDoc(doc(db, 'clients', data.client), { name: data.client }, { merge: true });
}

export async function confirmTripPlate(tripId: string, plate: string, _authorName?: string): Promise<string> {
  const now = new Date().toISOString();
  await updateTrip(tripId, { plate, plateConfirmedAt: now });
  if (plate) await setDoc(doc(db, 'plates', plate), { plate }, { merge: true });
  return now;
}

export async function startTrip(
  tripId: string,
  data: { plate?: string; client?: string; contactName?: string; contactPhone?: string; authorName?: string }
): Promise<{ startedAt: string; plateConfirmedAt: string; pausedAt: string; pausedBy: string; pausedTotalMs: number }> {
  const trip = await getTripDoc(tripId);
  const startedAt = new Date().toISOString();
  const plateConfirmedAt = (trip.plateConfirmedAt as string) || startedAt;
  await updateTrip(tripId, { ...data, startedAt, plateConfirmedAt, status: 'started' });
  return { startedAt, plateConfirmedAt, pausedAt: '', pausedBy: '', pausedTotalMs: 0 };
}

export async function setTripPaused(
  tripId: string,
  paused: boolean
): Promise<{ startedAt: string; pausedAt: string; pausedBy: string; pausedTotalMs: number }> {
  const trip = await getTripDoc(tripId);
  const now = new Date().toISOString();
  const startedAt = (trip.startedAt as string) || now;
  let pausedTotalMs = (trip.pausedTotalMs as number) || 0;
  let pausedAt = '';
  if (paused) {
    pausedAt = now;
  } else if (trip.pausedAt) {
    pausedTotalMs += Date.now() - new Date(trip.pausedAt as string).getTime();
  }
  await updateTrip(tripId, { paused, pausedAt, pausedTotalMs, status: paused ? 'paused' : 'started' });
  return { startedAt, pausedAt, pausedBy: '', pausedTotalMs };
}

export async function updateTripSchedule(
  tripId: string,
  data: {
    cargoDescription: string;
    loadingAddress: string;
    loadingDate: string;
    loadingTime: string;
    unloadingAddress: string;
    unloadingDate: string;
    unloadingTime: string;
  }
): Promise<{
  cargoDescription: string;
  loadingAddress: string;
  loadingDate: string;
  loadingTime: string;
  loadingLat: number | null;
  loadingLng: number | null;
  unloadingAddress: string;
  unloadingDate: string;
  unloadingTime: string;
  unloadingLat: number | null;
  unloadingLng: number | null;
}> {
  await updateTrip(tripId, data);
  return { ...data, loadingLat: null, loadingLng: null, unloadingLat: null, unloadingLng: null };
}

export async function setTripLoaded(
  tripId: string,
  loaded: boolean
): Promise<{ loadedAt: string; loadedBy: string }> {
  const loadedAt = new Date().toISOString();
  await updateTrip(tripId, { loaded, loadedAt, loadedBy: '' });
  return { loadedAt, loadedBy: '' };
}

export async function setTripCompleted(
  tripId: string,
  completed: boolean,
  _authorName?: string
): Promise<{
  completedAt: string;
  completedBy: string;
  startedAt: string;
  pausedAt: string;
  pausedBy: string;
  pausedTotalMs: number;
}> {
  const trip = await getTripDoc(tripId);
  const completedAt = new Date().toISOString();
  await updateTrip(tripId, { completed, completedAt, completedBy: '', status: completed ? 'completed' : 'started' });
  return {
    completedAt,
    completedBy: '',
    startedAt: (trip.startedAt as string) || '',
    pausedAt: (trip.pausedAt as string) || '',
    pausedBy: (trip.pausedBy as string) || '',
    pausedTotalMs: (trip.pausedTotalMs as number) || 0,
  };
}

export async function fetchTripLiveTracking(tripId: string): Promise<TripLiveTracking> {
  const trip = await getTripDoc(tripId);
  const driver = trip.driver as string;
  if (!driver) return { points: [], locations: [] } as unknown as TripLiveTracking;
  const snap = await getDoc(doc(db, 'driver_locations', driver));
  if (!snap.exists()) return { points: [], locations: [] } as unknown as TripLiveTracking;
  const loc = snap.data() as Record<string, unknown>;
  return {
    driverName: driver,
    latitude: loc.latitude ?? loc.lat,
    longitude: loc.longitude ?? loc.lng,
    accuracyMeters: loc.accuracyMeters ?? loc.accuracy ?? null,
    updatedAt: loc.updatedAt,
    points: [{ latitude: loc.latitude ?? loc.lat, longitude: loc.longitude ?? loc.lng, timestamp: loc.updatedAt }],
    locations: [loc],
  } as unknown as TripLiveTracking;
}

export async function updateTripDate(tripId: string, tripDate: string): Promise<void> {
  await updateTrip(tripId, { tripDate });
}

export async function deleteTrip(tripId: string): Promise<void> {
  await deleteDoc(tripRef(tripId));
}

// --- STOPS / COMMENTS / FINES ---

export async function addStop(tripId: string, place: string, note: string, _authorName?: string): Promise<Stop> {
  const trip = await getTripDoc(tripId);
  const stops = (trip.stops as Stop[]) || [];
  const stop: Stop = { id: newId(), place, note, createdAt: new Date().toISOString() } as Stop;
  await updateTrip(tripId, { stops: [...stops, stop] });
  return stop;
}

export async function deleteStop(tripId: string, stopId: string): Promise<void> {
  const trip = await getTripDoc(tripId);
  const stops = ((trip.stops as Stop[]) || []).filter((s) => s.id !== stopId);
  await updateTrip(tripId, { stops });
}

export async function addComment(tripId: string, text: string, _authorName?: string): Promise<TripComment> {
  const trip = await getTripDoc(tripId);
  const comments = (trip.comments as TripComment[]) || [];
  const comment: TripComment = { id: newId(), text, createdAt: new Date().toISOString() } as TripComment;
  await updateTrip(tripId, { comments: [...comments, comment] });
  return comment;
}

export async function deleteComment(tripId: string, commentId: string): Promise<void> {
  const trip = await getTripDoc(tripId);
  const comments = ((trip.comments as TripComment[]) || []).filter((c) => c.id !== commentId);
  await updateTrip(tripId, { comments });
}

export async function addFine(
  tripId: string,
  description: string,
  amountCents: number,
  fineDate: string
): Promise<Fine> {
  const trip = await getTripDoc(tripId);
  const fines = (trip.fines as Fine[]) || [];
  const fine: Fine = { id: newId(), description, amountCents, fineDate } as Fine;
  await updateTrip(tripId, { fines: [...fines, fine] });
  return fine;
}

export async function deleteFine(tripId: string, fineId: string): Promise<void> {
  const trip = await getTripDoc(tripId);
  const fines = ((trip.fines as Fine[]) || []).filter((f) => f.id !== fineId);
  await updateTrip(tripId, { fines });
}

// --- INVOICE ---

export async function setInvoice(
  tripId: string,
  amountCents: number,
  status: InvoiceStatus,
  reference: string,
  extra?: {
    vatPercent?: number;
    customerEmail?: string;
    invoiceNote?: string;
    dueDate?: string;
  }
): Promise<Invoice> {
  const invoice: Invoice = {
    amountCents,
    status,
    reference,
    vatPercent: extra?.vatPercent ?? 21,
    customerEmail: extra?.customerEmail ?? '',
    invoiceNote: extra?.invoiceNote ?? '',
    dueDate: extra?.dueDate ?? '',
  } as Invoice;
  await updateTrip(tripId, { invoice });
  return invoice;
}

// --- DOCUMENTS / SIGNATURES ---

async function fileToSafeDataUrl(file: File): Promise<string> {
  if (file.type === 'image/svg+xml' || file.type === 'text/html') {
    throw new Error('Dit bestandstype is niet toegestaan. Kies een foto (JPG/PNG) of PDF.');
  }
  if (file.type.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Bestand kon niet worden gelezen.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(String(reader.result));
        img.onload = () => {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(String(reader.result));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.78);
          resolve(compressed.length <= 740000 ? compressed : canvas.toDataURL('image/jpeg', 0.55));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Bestand kon niet worden gelezen.'));
    reader.onload = () => {
      const res = String(reader.result || '');
      if (res.length > 740000) {
        reject(new Error('Bestand is te groot (max. ~500 KB voor PDF/documenten of elke foto tot 8 MB).'));
        return;
      }
      resolve(res);
    };
    reader.readAsDataURL(file);
  });
}

export async function addTripDocument(tripId: string, file: File, _authorName?: string): Promise<TripDocument> {
  const dataUrl = await fileToSafeDataUrl(file);
  const trip = await getTripDoc(tripId);
  const documents = (trip.documents as TripDocument[]) || [];
  const document: TripDocument = {
    id: newId(),
    fileName: file.name,
    contentType: file.type || 'application/octet-stream',
    dataUrl,
    createdAt: new Date().toISOString(),
  } as unknown as TripDocument;
  await updateTrip(tripId, { documents: [...documents, document] });
  return document;
}

export async function deleteTripDocument(tripId: string, docId: string): Promise<void> {
  const trip = await getTripDoc(tripId);
  const documents = ((trip.documents as TripDocument[]) || []).filter((d) => d.id !== docId);
  await updateTrip(tripId, { documents });
}

export async function addSignature(
  tripId: string,
  input: {
    customerName: string;
    note: string;
    latitude: number | null;
    longitude: number | null;
    accuracyMeters: number | null;
    imageDataUrl: string;
    authorName?: string;
  }
): Promise<CustomerSignature> {
  const trip = await getTripDoc(tripId);
  const signatures = (trip.signatures as CustomerSignature[]) || [];
  const signature: CustomerSignature = {
    id: newId(),
    ...input,
    createdAt: new Date().toISOString(),
  } as unknown as CustomerSignature;
  await updateTrip(tripId, { signatures: [...signatures, signature] });
  return signature;
}

export async function updateSignatureAddress(
  tripId: string,
  sigId: string,
  addr: { street: string; houseNumber: string; postcode: string; placeName: string }
): Promise<void> {
  const trip = await getTripDoc(tripId);
  const signatures = ((trip.signatures as CustomerSignature[]) || []).map((s) =>
    s.id === sigId ? { ...s, ...addr } : s
  );
  await updateTrip(tripId, { signatures });
}

export async function resolveSignatureAddress(
  tripId: string,
  sigId: string
): Promise<{ street: string; houseNumber: string; postcode: string; placeName: string }> {
  const trip = await getTripDoc(tripId);
  const sig = ((trip.signatures as CustomerSignature[]) || []).find((s) => s.id === sigId);
  const s = sig as unknown as Record<string, unknown> | undefined;
  return {
    street: (s?.street as string) || '',
    houseNumber: (s?.houseNumber as string) || '',
    postcode: (s?.postcode as string) || '',
    placeName: (s?.placeName as string) || '',
  };
}

export async function deleteSignature(tripId: string, sigId: string): Promise<void> {
  const trip = await getTripDoc(tripId);
  const signatures = ((trip.signatures as CustomerSignature[]) || []).filter((s) => s.id !== sigId);
  await updateTrip(tripId, { signatures });
}

// --- LOCATIONS / GPS ---

export async function shareDriverLocation(input: {
  driverName: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  speedKmh: number | null;
  activeTripId?: string | null;
}): Promise<void> {
  await setDoc(doc(db, 'driver_locations', input.driverName), {
    driverName: input.driverName,
    name: input.driverName,
    driver: input.driverName,
    lat: input.latitude,
    lng: input.longitude,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters: input.accuracyMeters,
    accuracy: input.accuracyMeters,
    speedKmh: input.speedKmh,
    speed: input.speedKmh,
    activeTripId: input.activeTripId ?? null,
    timestamp: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  // Ook opslaan als route-punt voor de rit-historie
  await addDoc(collection(db, 'route_points'), {
    ...input,
    driver: input.driverName,
    date: new Date().toISOString().slice(0, 10),
    createdAt: new Date().toISOString(),
  });
}

export async function listDriverOverview(_drivers?: unknown): Promise<DriverOverview[]> {
  const [driversSnap, locSnap] = await Promise.all([
    getDocs(collection(db, 'drivers')),
    getDocs(collection(db, 'driver_locations')),
  ]);
  const locMap = new Map<string, Record<string, unknown>>();
  locSnap.docs.forEach((d) => locMap.set(d.id, d.data() as Record<string, unknown>));
  return driversSnap.docs.map((d) => {
    const driver = d.data() as Record<string, unknown>;
    const name = (driver.name as string) || d.id;
    const loc = locMap.get(name) || {};
    return {
      driverName: name,
      name,
      driver: name,
      latitude: loc.latitude ?? loc.lat ?? null,
      longitude: loc.longitude ?? loc.lng ?? null,
      lat: loc.lat ?? null,
      lng: loc.lng ?? null,
      accuracyMeters: loc.accuracyMeters ?? loc.accuracy ?? null,
      updatedAt: loc.updatedAt ?? null,
      lastLocation: loc,
      location: loc,
      hasLocation: !!loc.latitude,
    } as unknown as DriverOverview;
  });
}

export async function listTripRoute(driverName: string, tripDate: string): Promise<RoutePoint[]> {
  const q = query(
    collection(db, 'route_points'),
    where('driver', '==', driverName)
  );
  const snap = await getDocs(q);
  const points = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as RoutePoint[];
  if (tripDate) {
    return points.filter((p) => {
      const rec = p as unknown as Record<string, unknown>;
      const created = (rec.createdAt as string) || '';
      return created.startsWith(tripDate) || rec.date === tripDate;
    });
  }
  return points;
}

// --- FLEET MANAGEMENT ---

export async function addManagedDriver(name: string, phone: string, plate: string): Promise<void> {
  await setDoc(doc(db, 'drivers', name), { name, phone, plate, active: true }, { merge: true });
  if (plate) await setDoc(doc(db, 'plates', plate), { plate }, { merge: true });
}

export async function renameManagedDriver(
  oldName: string,
  newName: string,
  phone: string,
  plate: string
): Promise<number> {
  const oldSnap = await getDoc(doc(db, 'drivers', oldName));
  if (oldSnap.exists()) {
    await setDoc(doc(db, 'drivers', newName), { ...oldSnap.data(), name: newName, phone, plate });
    await deleteDoc(doc(db, 'drivers', oldName));
  } else {
    await setDoc(doc(db, 'drivers', newName), { name: newName, phone, plate, active: true });
  }
  // Update ook alle ritten met die chauffeur
  const tripsSnap = await getDocs(collection(db, 'trips'));
  let updated = 0;
  for (const d of tripsSnap.docs) {
    const data = d.data() as Record<string, unknown>;
    if (data.driver === oldName) {
      await updateDoc(doc(db, 'trips', d.id), { driver: newName });
      updated++;
    }
  }
  return updated;
}

export async function deleteManagedDriver(name: string): Promise<void> {
  await deleteDoc(doc(db, 'drivers', name));
}

export async function ensurePlateExists(plate: string): Promise<void> {
  if (!plate) return;
  await setDoc(doc(db, 'plates', plate), { plate }, { merge: true });
}

export async function deletePlate(plate: string): Promise<void> {
  await deleteDoc(doc(db, 'plates', plate));
}

export async function ensureClientExists(name: string): Promise<void> {
  if (!name) return;
  await setDoc(doc(db, 'clients', name), { name }, { merge: true });
}

export async function setClientAccessCode(input: {
  name: string;
  email?: string;
  accessCode?: string;
  generateCode?: boolean;
}): Promise<{ ok: boolean; name: string; email: string; hasAccessCode: boolean; plainAccessCode?: string }> {
  const code = input.accessCode || (input.generateCode ? Math.random().toString(36).slice(2, 8).toUpperCase() : '');
  await setDoc(
    doc(db, 'clients', input.name),
    { name: input.name, email: input.email || '', accessCode: code, hasAccessCode: !!code },
    { merge: true }
  );
  return { ok: true, name: input.name, email: input.email || '', hasAccessCode: !!code, plainAccessCode: code };
}

export async function deleteClient(name: string): Promise<void> {
  await deleteDoc(doc(db, 'clients', name));
}

export async function seedSampleData(): Promise<void> {
  // Leeg laten - we willen geen nep-data in je echte administratie
  return;
}

// --- PUSH ---

export async function getVapidPublicKey(): Promise<string> {
  const snap = await getDoc(doc(db, 'settings', 'push'));
  const data = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
  return (data.publicKey as string) || '';
}

export async function subscribePush(subscription: PushSubscriptionJSON): Promise<void> {
  if (!subscription.endpoint) return;
  await setDoc(doc(db, 'push_subscriptions', btoa(subscription.endpoint).slice(0, 100)), {
    ...subscription,
    createdAt: new Date().toISOString(),
  });
}

export async function sendTestPush(): Promise<void> {
  // Push via Firebase zelf is in deze versie uitgeschakeld - geen server nodig
  return;
}

export async function unsubscribePush(endpoint: string): Promise<void> {
  const snap = await getDocs(collection(db, 'push_subscriptions'));
  for (const d of snap.docs) {
    const data = d.data() as Record<string, unknown>;
    if (data.endpoint === endpoint) await deleteDoc(doc(db, 'push_subscriptions', d.id));
  }
}
