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

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }
  if (!res.ok) {
    const msg = typeof data.error === 'string' ? data.error : `Fout (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function getEmployerAuthStatus(): Promise<{ configured: boolean }> {
  return apiFetch<{ configured: boolean }>('/api/auth/employer-status');
}

export async function setupEmployerPassword(password: string): Promise<{ token: string; role: 'werkgever'; name: string }> {
  return apiFetch('/api/auth/employer/setup', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function loginEmployerWithPassword(password: string): Promise<{ token: string; role: 'werkgever'; name: string }> {
  return apiFetch('/api/auth/employer', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function loginDriverByName(name: string): Promise<{ token: string; role: 'chauffeur'; name: string }> {
  return apiFetch('/api/auth/driver', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export async function loginCustomerWithCode(
  clientName: string,
  accessCode: string
): Promise<{ token: string; role: 'klant'; name: string }> {
  return apiFetch('/api/auth/customer', {
    method: 'POST',
    body: JSON.stringify({ clientName, accessCode }),
  });
}

export async function listLoginDriverNames(): Promise<string[]> {
  const res = await apiFetch<{ names: string[] }>('/api/fleet/driver-names');
  return res.names;
}

export async function listLoginClientNames(): Promise<string[]> {
  const res = await apiFetch<{ names: string[] }>('/api/fleet/client-names');
  return res.names;
}

export async function fetchFleetHints(_isAdmin?: boolean): Promise<FleetHints> {
  return apiFetch<FleetHints>('/api/fleet/hints');
}

export async function listTrips(_isAdmin?: boolean, _driverName?: string): Promise<Trip[]> {
  const res = await apiFetch<{ trips: Trip[] }>('/api/trips');
  return res.trips;
}

export async function fetchNextTripNumber(): Promise<number> {
  const res = await apiFetch<{ nextNumber: number }>('/api/trips/next-number');
  return res.nextNumber;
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
  const res = await apiFetch<{ trip: Trip }>('/api/trips', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.trip;
}

export async function updateTripDetails(
  tripId: string,
  data: { tripNumber: number; driver: string; plate: string }
): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}/details`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function updateTripClient(
  tripId: string,
  data: { client: string; contactName?: string; contactPhone?: string }
): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}/client`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function confirmTripPlate(tripId: string, plate: string, _authorName?: string): Promise<string> {
  const res = await apiFetch<{ plateConfirmedAt: string }>(
    `/api/trips/${encodeURIComponent(tripId)}/plate-confirm`,
    {
      method: 'PATCH',
      body: JSON.stringify({ plate }),
    }
  );
  return res.plateConfirmedAt;
}

export async function startTrip(
  tripId: string,
  data: { plate?: string; client?: string; contactName?: string; contactPhone?: string; authorName?: string }
): Promise<{ startedAt: string; plateConfirmedAt: string; pausedAt: string; pausedBy: string; pausedTotalMs: number }> {
  return apiFetch(`/api/trips/${encodeURIComponent(tripId)}/start`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function setTripPaused(
  tripId: string,
  paused: boolean
): Promise<{ startedAt: string; pausedAt: string; pausedBy: string; pausedTotalMs: number }> {
  return apiFetch(`/api/trips/${encodeURIComponent(tripId)}/pause`, {
    method: 'PATCH',
    body: JSON.stringify({ paused }),
  });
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
  return apiFetch(`/api/trips/${encodeURIComponent(tripId)}/schedule`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function setTripLoaded(
  tripId: string,
  loaded: boolean
): Promise<{ loadedAt: string; loadedBy: string }> {
  return apiFetch(`/api/trips/${encodeURIComponent(tripId)}/load`, {
    method: 'PATCH',
    body: JSON.stringify({ loaded }),
  });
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
  return apiFetch(`/api/trips/${encodeURIComponent(tripId)}/complete`, {
    method: 'PATCH',
    body: JSON.stringify({ completed }),
  });
}

export async function fetchTripLiveTracking(tripId: string): Promise<TripLiveTracking> {
  return apiFetch<TripLiveTracking>(`/api/trips/${encodeURIComponent(tripId)}/live-tracking`);
}

export async function updateTripDate(tripId: string, tripDate: string): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}/date`, {
    method: 'PATCH',
    body: JSON.stringify({ tripDate }),
  });
}

export async function deleteTrip(tripId: string): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}`, { method: 'DELETE' });
}

export async function addStop(tripId: string, place: string, note: string, _authorName?: string): Promise<Stop> {
  const res = await apiFetch<{ stop: Stop }>(`/api/trips/${encodeURIComponent(tripId)}/stops`, {
    method: 'POST',
    body: JSON.stringify({ place, note }),
  });
  return res.stop;
}

export async function deleteStop(tripId: string, stopId: string): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}/stops/${encodeURIComponent(stopId)}`, {
    method: 'DELETE',
  });
}

export async function addComment(tripId: string, text: string, _authorName?: string): Promise<TripComment> {
  const res = await apiFetch<{ comment: TripComment }>(`/api/trips/${encodeURIComponent(tripId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
  return res.comment;
}

export async function deleteComment(tripId: string, commentId: string): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
  });
}

export async function addFine(
  tripId: string,
  description: string,
  amountCents: number,
  fineDate: string
): Promise<Fine> {
  const res = await apiFetch<{ fine: Fine }>(`/api/trips/${encodeURIComponent(tripId)}/fines`, {
    method: 'POST',
    body: JSON.stringify({ description, amountCents, fineDate }),
  });
  return res.fine;
}

export async function deleteFine(tripId: string, fineId: string): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}/fines/${encodeURIComponent(fineId)}`, {
    method: 'DELETE',
  });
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
  const res = await apiFetch<{ invoice: Invoice }>(`/api/trips/${encodeURIComponent(tripId)}/invoice`, {
    method: 'PUT',
    body: JSON.stringify({
      amountCents,
      status,
      reference,
      vatPercent: extra?.vatPercent ?? 21,
      customerEmail: extra?.customerEmail ?? '',
      invoiceNote: extra?.invoiceNote ?? '',
      dueDate: extra?.dueDate ?? '',
    }),
  });
  return res.invoice;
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
  const res = await apiFetch<{ document: TripDocument }>(`/api/trips/${encodeURIComponent(tripId)}/documents`, {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      contentType: file.type || 'application/octet-stream',
      dataUrl,
    }),
  });
  return res.document;
}

export async function deleteTripDocument(tripId: string, docId: string): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}/documents/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  });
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
  const res = await apiFetch<{ signature: CustomerSignature }>(
    `/api/trips/${encodeURIComponent(tripId)}/signatures`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  return res.signature;
}

export async function updateSignatureAddress(
  tripId: string,
  sigId: string,
  addr: { street: string; houseNumber: string; postcode: string; placeName: string }
): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}/signatures/${encodeURIComponent(sigId)}/address`, {
    method: 'PATCH',
    body: JSON.stringify(addr),
  });
}

export async function resolveSignatureAddress(
  tripId: string,
  sigId: string
): Promise<{ street: string; houseNumber: string; postcode: string; placeName: string }> {
  return apiFetch(`/api/trips/${encodeURIComponent(tripId)}/signatures/${encodeURIComponent(sigId)}/resolve-address`, {
    method: 'POST',
  });
}

export async function deleteSignature(tripId: string, sigId: string): Promise<void> {
  await apiFetch(`/api/trips/${encodeURIComponent(tripId)}/signatures/${encodeURIComponent(sigId)}`, {
    method: 'DELETE',
  });
}

export async function shareDriverLocation(input: {
  driverName: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  speedKmh: number | null;
  activeTripId?: string | null;
}): Promise<void> {
  await apiFetch('/api/locations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function listDriverOverview(_drivers?: unknown): Promise<DriverOverview[]> {
  const res = await apiFetch<{ locations: DriverOverview[] }>('/api/locations');
  return res.locations;
}

export async function listTripRoute(driverName: string, tripDate: string): Promise<RoutePoint[]> {
  const res = await apiFetch<{ points: RoutePoint[] }>(
    `/api/route-points?driver=${encodeURIComponent(driverName)}&date=${encodeURIComponent(tripDate)}`
  );
  return res.points;
}

export async function addManagedDriver(name: string, phone: string, plate: string): Promise<void> {
  await apiFetch('/api/fleet/drivers', {
    method: 'POST',
    body: JSON.stringify({ name, phone, plate }),
  });
}

export async function renameManagedDriver(
  oldName: string,
  newName: string,
  phone: string,
  plate: string
): Promise<number> {
  const res = await apiFetch<{ updatedTrips: number }>('/api/fleet/drivers/rename', {
    method: 'PUT',
    body: JSON.stringify({ oldName, newName, phone, plate }),
  });
  return res.updatedTrips;
}

export async function deleteManagedDriver(name: string): Promise<void> {
  await apiFetch(`/api/fleet/drivers?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
}

export async function ensurePlateExists(plate: string): Promise<void> {
  await apiFetch('/api/fleet/plates', {
    method: 'POST',
    body: JSON.stringify({ plate }),
  });
}

export async function deletePlate(plate: string): Promise<void> {
  await apiFetch(`/api/fleet/plates?plate=${encodeURIComponent(plate)}`, { method: 'DELETE' });
}

export async function ensureClientExists(name: string): Promise<void> {
  await apiFetch('/api/fleet/clients', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export async function setClientAccessCode(input: {
  name: string;
  email?: string;
  accessCode?: string;
  generateCode?: boolean;
}): Promise<{ ok: boolean; name: string; email: string; hasAccessCode: boolean; plainAccessCode?: string }> {
  return apiFetch('/api/fleet/clients/access-code', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteClient(name: string): Promise<void> {
  await apiFetch(`/api/fleet/clients?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
}

export async function seedSampleData(): Promise<void> {
  await apiFetch('/api/fleet/seed', { method: 'POST' });
}

export async function getVapidPublicKey(): Promise<string> {
  const res = await apiFetch<{ publicKey: string }>('/api/push/vapid-public-key');
  return res.publicKey;
}

export async function subscribePush(subscription: PushSubscriptionJSON): Promise<void> {
  await apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify(subscription),
  });
}

export async function sendTestPush(): Promise<void> {
  await apiFetch('/api/push/test', { method: 'POST' });
}

export async function unsubscribePush(endpoint: string): Promise<void> {
  await apiFetch('/api/push/subscribe', {
    method: 'DELETE',
    body: JSON.stringify({ endpoint }),
  });
}
