export type Lang = 'nl' | 'en' | 'de' | 'pl' | 'ro' | 'bg' | 'fr' | 'es' | 'tr' | 'uk' | 'it' | 'ar';

export type InvoiceStatus = 'open' | 'verstuurd' | 'betaald';

export interface Session {
  role: 'werkgever' | 'chauffeur' | 'klant';
  name: string;
  phone: string;
  token: string;
}

export interface Stop {
  id: string;
  place: string;
  note: string;
  authorName: string;
  createdAt: string;
}

export interface TripComment {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface Fine {
  id: string;
  description: string;
  amountCents: number;
  fineDate: string;
  createdAt: string;
}

export interface Invoice {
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
}

export interface TripDocument {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  dataUrl: string;
  authorName: string;
  createdAt: string;
}

export interface CustomerSignature {
  id: string;
  customerName: string;
  note: string;
  placeName: string;
  street: string;
  houseNumber: string;
  postcode: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  imageDataUrl: string;
  signedAt: string;
  authorName: string;
}

export interface Trip {
  id: string;
  tripNumber: number;
  tripCode: string;
  tripDate: string;
  driver: string;
  driverNameNorm: string;
  assignedDriver: string;
  assignedDriverNorm: string;
  createdByUid: string;
  plate: string;
  plateConfirmed: boolean;
  plateConfirmedBy: string;
  plateConfirmedAt: string;
  client: string;
  contactName: string;
  contactPhone: string;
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
  loadedAt: string;
  loadedBy: string;
  startedAt: string;
  pausedAt: string;
  pausedBy: string;
  pausedTotalMs: number;
  completedAt: string;
  completedBy: string;
  locationLat: number | null;
  locationLng: number | null;
  locationAt: string;
  stops: Stop[];
  comments: TripComment[];
  fines: Fine[];
  invoice: Invoice | null;
  documents: TripDocument[];
  signatures: CustomerSignature[];
}

export interface TripLiveTracking {
  tripId: string;
  driverName: string;
  driverLat: number | null;
  driverLng: number | null;
  driverAccuracyMeters: number | null;
  driverSpeedKmh: number | null;
  driverUpdatedAt: string | null;
  loadingAddress: string;
  loadingLat: number | null;
  loadingLng: number | null;
  unloadingAddress: string;
  unloadingLat: number | null;
  unloadingLng: number | null;
  etaMinutes: number | null;
  etaArrivalIso: string | null;
  remainingKm: number | null;
  etaSource: 'routes_api' | 'estimate' | 'none';
}

export interface DriverHint {
  id: string;
  name: string;
  phone: string;
  plate: string;
}

export interface ClientHint {
  name: string;
  email: string;
  hasAccessCode: boolean;
}

export interface FleetHints {
  drivers: DriverHint[];
  plates: string[];
  clients: string[];
  clientDetails?: ClientHint[];
}

export interface DriverOverview {
  driverKey: string;
  driverName: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  speedKmh: number | null;
  updatedAt: string | null;
}

export interface RoutePoint {
  id: string;
  driverName: string;
  tripDate: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  speedKmh: number | null;
  recordedAt: string;
}
