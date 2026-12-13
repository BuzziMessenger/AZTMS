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

const EMPLOYER_PASSWORD = 'AZexpress2027';
const EMPLOYER_TOKEN = 'employer-token';

function safeTrim(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function safeString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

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
  if (safeTrim(password) !== EMPLOYER_PASSWORD) throw new Error('Onjuist wachtwoord');
  await setDoc(
    doc(db, 'settings', 'employer'),
    { employerName: 'AZexpress', configured: true, hasPassword: true, updatedAt: new Date().toISOString() },
    { merge: true }
  );
  return { token: EMPLOYER_TOKEN, role: 'werkgever', name: 'AZexpress' };
}

export async function loginDriverByName(name: string): Promise<{ token: string; role: 'chauffeur'; name: string }> {
  const clean = safeTrim(name);
  if (!clean) throw new Error('Voer een naam in');
  const ref = doc(db, 'drivers', clean);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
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
  const cleanName = safeTrim(clientName);
  const cleanCode = safeTrim(accessCode);
  if (!cleanName) throw new Error('Voer een opdrachtgever in');
  const snap = await getDoc(doc(db, 'clients', cleanName));
  if (!snap.exists()) throw new Error('Opdrachtgever niet gevonden');
  const data = snap.data() as Record<string, unknown>;
  if (!data.accessCode || data.accessCode !== cleanCode) throw new Error('Onjuiste toegangscode');
  return { token: `customer-${cleanName}`, role: 'klant', name: cleanName };
}

export async function listLoginDriverNames(): Promise<string[]> {
  const snap = await getDocs(collection(db, 'drivers'));
  return snap.docs.map((d) => safeString((d.data() as Record<string, unknown>).name) || d.id).sort();
}

export async function listLoginClientNames(): Promise<string[]> {
  const snap = await getDocs(collection(db, 'clients'));
  return snap.docs.map((d) => safeString((d.data() as Record<string, unknown>).name) || d.id).sort();
}

export async function fetchFleetHints(_isAdmin?: boolean): Promise<FleetHints> {
  const [driversSnap, clientsSnap, platesSnap] = await Promise.all([
    getDocs(collection(db, 'drivers')),
    getDocs(collection(db, 'clients')),
    getDocs(collection(db, 'plates')),
  ]);
  const driverNames = driversSnap.docs.map((d) => safeString((d.data() as Record<string, unknown>).name) || d.id);
  const clientNames = clientsSnap.docs.map((d) => safeString((d.data() as Record<string, unknown>).name) || d.id);
  const plates = platesSnap.docs.map((d) => safeString((d.data() as Record<string, unknown>).plate) || d.id);
  return {
    driverNames,
    clientNames,
    plates,
    drivers: driverNames,
    clients: clientNames,
    driverName: '',
    clientName: '',
    plate: '',
    lastDriver: '',
    lastClient: '',
    lastPlate: '',
    defaultDriver: '',
    defaultClient: '',
    defaultPlate: '',
  } as unknown as FleetHints;
}

export async function listTrips(_isAdmin?: boolean, _driverName?: string): Promise<Trip[]> {
  const snap = await getDocs(collection(db, 'trips'));
  let trips = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Trip[];
  if (_driverName) {
    trips = trips.filter((t) => (t as unknown as Record<string, unknown>).driver === _driverName);
  }
  return trips.sort((a, b) => {
    const an = ((a as unknown as Record<string, unknown>).tripNumber as number) || 0;
    const bn = ((b as unknown as Record<string, unknown>).tripNumber as number) || 0;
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
    driver: safeTrim(input.driver),
    plate: safeTrim(input.plate),
    client: safeTrim(input.client),
    contactName: safeString(input.contactName),
    contactPhone: safeString(input.contactPhone),
    tripDate: safeString(input.tripDate),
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
  if (tripData.driver) await setDoc(doc(db, 'drivers', tripData.driver as string), { name: tripData.driver, active: true }, { merge: true });
  if (tripData.client) await setDoc(doc(db, 'clients', tripData.client as string), { name: tripData.client }, { merge: true });
  if (tripData.plate) await setDoc(doc(db, 'plates', tripData.plate as string), { plate: tripData.plate }, { merge: true });
  return { id: ref.id, ...tripData } as unknown as Trip;
}

export async function updateTripDetails(
  tripId: string,
  data: { tripNumber: number; driver: string; plate: string }
): Promise<void> {
  await updateTrip(tripId, { tripNumber: data.tripNumber, driver: safeTrim(data.driver), plate: safeTrim(data.plate) });
}

export async function updateTripClient(
  tripId: string,
  data: { client: string; contactName?: string; contactPhone?: string }
): Promise<void> {
  await updateTrip(tripId, { client: safeTrim(data.client), contactName: safeString(data.contactName), contactPhone: safeString(data.contactPhone) });
  if (safeTrim(data.client)) await setDoc(doc(db, 'clients', safeTrim(data.client)), { name: safeTrim(data.client) }, { merge: true });
}

export async function confirmTripPlate(tripId: string, plate: string, _authorName?: string): Promise<string> {
  const now = new Date().toISOString();
  const cleanPlate = safeTrim(plate);
  await updateTrip(tripId, { plate: cleanPlate, plateConfirmedAt: now });
  if (cleanPlate) await setDoc(doc(db, 'plates', cleanPlate), { plate: cleanPlate }, { merge: true });
  return now;
}

export async function startTrip(
  tripId: string,
  data: { plate?: string; client?: string; contactName?: string; contactPhone?: string; authorName?: string }
): Promise<{ startedAt: string; plateConfirmedAt: string; pausedAt: string; pausedBy: string; pausedTotalMs: number }> {
  const trip = await getTripDoc(tripId);
  const startedAt = new Date().toISOString();
  const plateConfirmedAt = safeString(trip.plateConfirmedAt) || startedAt;
  await updateTrip(tripId, { ...data, plate: safeTrim(data.plate) || safeString(trip.plate), startedAt, plateConfirmedAt, status: 'started' });
  return { startedAt, plateConfirmedAt, pausedAt: '', pausedBy: '', pausedTotalMs: 0 };
}

export async function setTripPaused(
  tripId: string,
  paused: boolean
): Promise<{ startedAt: string; pausedAt: string; pausedBy: string; pausedTotalMs: number }> {
  const trip = await getTripDoc(tripId);
  const now = new Date().toISOString();
  const startedAt = safeString(trip.startedAt) || now;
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
    startedAt: safeString(trip.startedAt),
    pausedAt: safeString(trip.pausedAt),
    pausedBy: safeString(trip.pausedBy),
    pausedTotalMs: (trip.pausedTotalMs as number) || 0,
  };
}

export async function fetchTripLiveTracking(tripId: string): Promise<TripLiveTracking> {
  const trip = await getTripDoc(tripId);
  const driver = safeString(trip.driver);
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
  await updateTrip(tripId, { tripDate: safeString(tripDate) });
}

export async function deleteTrip(tripId: string): Promise<void> {
  await deleteDoc(tripRef(tripId));
}

export async function addStop(tripId: string, place: string, note: string, _authorName?: string): Promise<Stop> {
  const trip = await getTripDoc(tripId);
  const stops = (trip.stops as Stop[]) || [];
  const stop: Stop = { id: newId(), place: safeString(place), note: safeString(note), createdAt: new Date().toISOString() } as Stop;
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
  const comment: TripComment = { id: newId(), text: safeString(text), createdAt: new Date().toISOString() } as TripComment;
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
  const fine: Fine = { id: newId(), description: safeString(description), amountCents, fineDate: safeString(fineDate) } as Fine;
  await updateTrip(tripId, { fines: [...fines, fine] });
  return fine;
}

export async function deleteFine(tripId: string, fineId: string): Promise<void> {
  const trip = await getTripDoc(tripId);
  const fines = ((trip.fines as Fine[]) || []).filter((f) => f.id !== fineId);
  await updateTrip(tripId, { fines });
}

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
    reference: safeString(reference),
    vatPercent: extra?.vatPercent ?? 21,
    customerEmail: extra?.customerEmail ?? '',
    invoiceNote: extra?.invoiceNote ?? '',
    dueDate: extra?.dueDate ?? '',
  } as Invoice;
  await updateTrip(tripId, { invoice });
  return invoice;
}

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
    customerName: safeString(input.customerName),
    note: safeString(input.note),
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
    street: safeString(s?.street),
    houseNumber: safeString(s?.houseNumber),
    postcode: safeString(s?.postcode),
    placeName: safeString(s?.placeName),
  };
}

export async function deleteSignature(tripId: string, sigId: string): Promise<void> {
  const trip = await getTripDoc(tripId);
  const signatures = ((trip.signatures as CustomerSignature[]) || []).filter((s) => s.id !== sigId);
  await updateTrip(tripId, { signatures });
}

export async function shareDriverLocation(input: {
  driverName: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  speedKmh: number | null;
  activeTripId?: string | null;
}): Promise<void> {
  const cleanName = safeTrim(input.driverName);
  if (!cleanName) return;
  await setDoc(doc(db, 'driver_locations', cleanName), {
    driverName: cleanName,
    name: cleanName,
    driver: cleanName,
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
  await addDoc(collection(db, 'route_points'), {
    driverName: cleanName,
    driver: cleanName,
    latitude: input.latitude,
    longitude: input.longitude,
    accuracyMeters: input.accuracyMeters,
    speedKmh: input.speedKmh,
    activeTripId: input.activeTripId ?? null,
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
    const name = safeString(driver.name) || d.id;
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
  const cleanDriver = safeTrim(driverName);
  if (!cleanDriver) return [];
  const q = query(collection(db, 'route_points'), where('driver', '==', cleanDriver));
  const snap = await getDocs(q);
  const points = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as RoutePoint[];
  if (tripDate) {
    return points.filter((p) => {
      const rec = p as unknown as Record<string, unknown>;
      const created = safeString(rec.createdAt);
      return created.startsWith(tripDate) || rec.date === tripDate;
    });
  }
  return points;
}

export async function addManagedDriver(name: string, phone: string, plate: string): Promise<void> {
  const clean = safeTrim(name);
  if (!clean) return;
  await setDoc(doc(db, 'drivers', clean), { name: clean, phone: safeString(phone), plate: safeTrim(plate), active: true }, { merge: true });
  if (safeTrim(plate)) await setDoc(doc(db, 'plates', safeTrim(plate)), { plate: safeTrim(plate) }, { merge: true });
}

export async function renameManagedDriver(
  oldName: string,
  newName: string,
  phone: string,
  plate: string
): Promise<number> {
  const oldClean = safeTrim(oldName);
  const newClean = safeTrim(newName);
  if (!oldClean || !newClean) return 0;
  const oldSnap = await getDoc(doc(db, 'drivers', oldClean));
  if (oldSnap.exists()) {
    await setDoc(doc(db, 'drivers', newClean), { ...oldSnap.data(), name: newClean, phone: safeString(phone), plate: safeTrim(plate) });
    await deleteDoc(doc(db, 'drivers', oldClean));
  } else {
    await setDoc(doc(db, 'drivers', newClean), { name: newClean, phone: safeString(phone), plate: safeTrim(plate), active: true });
  }
  const tripsSnap = await getDocs(collection(db, 'trips'));
  let updated = 0;
  for (const d of tripsSnap.docs) {
    const data = d.data() as Record<string, unknown>;
    if (data.driver === oldClean) {
      await updateDoc(doc(db, 'trips', d.id), { driver: newClean });
      updated++;
    }
  }
  return updated;
}

export async function deleteManagedDriver(name: string): Promise<void> {
  const clean = safeTrim(name);
  if (!clean) return;
  await deleteDoc(doc(db, 'drivers', clean));
}

export async function ensurePlateExists(plate: string): Promise<void> {
  const clean = safeTrim(plate);
  if (!clean) return;
  await setDoc(doc(db, 'plates', clean), { plate: clean }, { merge: true });
}

export async function deletePlate(plate: string): Promise<void> {
  const clean = safeTrim(plate);
  if (!clean) return;
  await deleteDoc(doc(db, 'plates', clean));
}

export async function ensureClientExists(name: string): Promise<void> {
  const clean = safeTrim(name);
  if (!clean) return;
  await setDoc(doc(db, 'clients', clean), { name: clean }, { merge: true });
}

export async function setClientAccessCode(input: {
  name: string;
  email?: string;
  accessCode?: string;
  generateCode?: boolean;
}): Promise<{ ok: boolean; name: string; email: string; hasAccessCode: boolean; plainAccessCode?: string }> {
  const cleanName = safeTrim(input.name);
  const code = safeTrim(input.accessCode) || (input.generateCode ? Math.random().toString(36).slice(2, 8).toUpperCase() : '');
  await setDoc(
    doc(db, 'clients', cleanName),
    { name: cleanName, email: safeString(input.email), accessCode: code, hasAccessCode: !!code },
    { merge: true }
  );
  return { ok: true, name: cleanName, email: safeString(input.email), hasAccessCode: !!code, plainAccessCode: code };
}

export async function deleteClient(name: string): Promise<void> {
  const clean = safeTrim(name);
  if (!clean) return;
  await deleteDoc(doc(db, 'clients', clean));
}

export async function seedSampleData(): Promise<void> {
  return;
}

export async function getVapidPublicKey(): Promise<string> {
  const snap = await getDoc(doc(db, 'settings', 'push'));
  const data = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
  return safeString(data.publicKey);
}

export async function subscribePush(subscription: PushSubscriptionJSON): Promise<void> {
  if (!subscription.endpoint) return;
  const safeKey = btoa(subscription.endpoint).replaceAll('/', '_').replaceAll('+', '-').slice(0, 100);
  await setDoc(doc(db, 'push_subscriptions', safeKey), {
    ...subscription,
    createdAt: new Date().toISOString(),
  });
}

export async function sendTestPush(): Promise<void> {
  return;
}

export async function unsubscribePush(endpoint: string): Promise<void> {
  if (!endpoint) return;
  const snap = await getDocs(collection(db, 'push_subscriptions'));
  for (const d of snap.docs) {
    const data = d.data() as Record<string, unknown>;
    if (data.endpoint === endpoint) await deleteDoc(doc(db, 'push_subscriptions', d.id));
  }
}
