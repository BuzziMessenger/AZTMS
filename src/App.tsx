import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Download,
  FileText,
  Languages,
  Lock,
  MapPin,
  MessageSquare,
  Navigation,
  Package,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  Search,
  Trash2,
  TriangleAlert,
  Truck,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  D,
  detectLang,
  fmtMoney,
  formatDuration,
  haversineKm,
  LANGS,
  LOCALE,
  normName,
  normPlate,
} from './i18n';
import {
  addComment,
  addFine,
  addManagedDriver,
  addSignature,
  addStop,
  addTripDocument,
  confirmTripPlate,
  createTrip as createTripDoc,
  deleteClient,
  deleteComment,
  deleteFine,
  deleteManagedDriver,
  deletePlate,
  deleteSignature,
  deleteStop,
  deleteTrip,
  deleteTripDocument,
  ensureClientExists,
  ensurePlateExists,
  fetchFleetHints,
  fetchNextTripNumber,
  getEmployerAuthStatus,
  getVapidPublicKey,
  listDriverOverview,
  listLoginClientNames,
  listLoginDriverNames,
  listTripRoute,
  listTrips,
  loginCustomerWithCode,
  loginDriverByName,
  loginEmployerWithPassword,
  renameManagedDriver,
  resolveSignatureAddress,
  seedSampleData,
  sendTestPush,
  setApiToken,
  setClientAccessCode,
  setInvoice,
  setTripCompleted,
  setTripLoaded,
  setTripPaused,
  setupEmployerPassword,
  shareDriverLocation,
  startTrip as startTripDoc,
  subscribePush,
  updateSignatureAddress,
  updateTripClient,
  updateTripDate,
  updateTripDetails,
  updateTripSchedule,
} from './tmsService';
import { CustomerPortal } from './components/CustomerPortal';
import { AzexpressLogo, Dropdown, NameAutocomplete, SignaturePad } from './components/Inputs';
import { LiveLocationsMap, mapsDirectionsUrl, MapsWrapper, RouteMap } from './components/GoogleMapsViews';
import { InvoiceModal } from './components/InvoiceModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { WeeklyStatsSection } from './components/WeeklyStatsSection';
import type {
  CustomerSignature,
  DriverOverview,
  FleetHints,
  InvoiceStatus,
  Lang,
  RoutePoint,
  Session,
  Trip,
  TripDocument,
} from './types';

const DEFAULT_DRIVER_NAMES = ['Jeffrey Raatjes', 'Klaas Van Der Wiel', 'Robbin Prins', 'Sven Visser'];
const CACHE_DRIVER_NAMES_KEY = 'azexpress_driver_names_v1';
const DRIVER_SESSION_STORAGE_KEY = 'azexpress_driver_session_v1';
const EMPLOYER_PANELS_STORAGE_KEY = 'azexpress_employer_panels_v1';

interface EmployerPanelsState {
  locations: boolean;
  summary: boolean;
  activity: boolean;
  perPerson: boolean;
  manage: boolean;
  filters: boolean;
  trips: boolean;
  stats: boolean;
}

const DEFAULT_EMPLOYER_PANELS: EmployerPanelsState = {
  locations: true,
  summary: true,
  activity: true,
  perPerson: false,
  manage: false,
  filters: true,
  trips: true,
  stats: false,
};

function readEmployerPanels(): EmployerPanelsState {
  try {
    const raw = localStorage.getItem(EMPLOYER_PANELS_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_EMPLOYER_PANELS, ...(JSON.parse(raw) as Partial<EmployerPanelsState>) };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_EMPLOYER_PANELS;
}

function readSavedDriverSession(): { name: string; token: string } | null {
  try {
    const raw = localStorage.getItem(DRIVER_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { name?: unknown; token?: unknown; gpsEnabled?: unknown };
    if (typeof parsed?.name === 'string' && parsed.name.trim() && parsed.gpsEnabled === true) {
      return {
        name: parsed.name.trim(),
        token: typeof parsed.token === 'string' ? parsed.token : '',
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeSavedDriverSession(name: string, token: string) {
  try {
    localStorage.setItem(
      DRIVER_SESSION_STORAGE_KEY,
      JSON.stringify({ name, token, gpsEnabled: true })
    );
  } catch {
    // ignore storage errors
  }
}

function clearSavedDriverSession() {
  try {
    localStorage.removeItem(DRIVER_SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getServiceWorkerReg(timeoutMs = 4000): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<ServiceWorkerRegistration | null>((resolve) =>
        window.setTimeout(() => resolve(existing ?? null), timeoutMs)
      ),
    ]);
  } catch {
    return null;
  }
}

function readCachedDriverNames(): string[] {
  try {
    const raw = localStorage.getItem(CACHE_DRIVER_NAMES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return [...new Set([...DEFAULT_DRIVER_NAMES, ...parsed.map(String)])].sort((a, b) =>
          a.localeCompare(b, 'nl-NL')
        );
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_DRIVER_NAMES;
}

function writeCachedDriverNames(names: string[]) {
  try {
    if (names.length > 0) {
      localStorage.setItem(CACHE_DRIVER_NAMES_KEY, JSON.stringify([...new Set(names)]));
    }
  } catch {
    // ignore storage errors
  }
}

function errMessage(e: unknown): string {
  if (e instanceof Error) {
    try {
      const parsed = JSON.parse(e.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.includes('permission-denied') || parsed.error.includes('Missing or insufficient permissions')) {
          return 'Geen rechten voor deze actie. Controleer of je met het juiste account bent aangemeld.';
        }
        return parsed.error;
      }
    } catch {
      // plain error message
    }
    return e.message || 'Er ging iets mis. Probeer het opnieuw.';
  }
  return 'Er ging iets mis. Probeer het opnieuw.';
}

function SignatureAddress({
  tripId,
  sig,
  isEmployer,
  t,
  onSaved,
}: {
  tripId: string;
  sig: CustomerSignature;
  isEmployer: boolean;
  t: (key: string) => string;
  onSaved: (updated: CustomerSignature) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [street, setStreet] = useState(sig.street);
  const [houseNumber, setHouseNumber] = useState(sig.houseNumber);
  const [postcode, setPostcode] = useState(sig.postcode);
  const [placeName, setPlaceName] = useState(sig.placeName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const hasAddress = Boolean(sig.street || sig.houseNumber || sig.postcode || sig.placeName);

  const openEdit = () => {
    setStreet(sig.street);
    setHouseNumber(sig.houseNumber);
    setPostcode(sig.postcode);
    setPlaceName(sig.placeName);
    setError('');
    setEditing(true);
  };

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const addr = {
        street: street.trim(),
        houseNumber: houseNumber.trim(),
        postcode: postcode.trim(),
        placeName: placeName.trim(),
      };
      await updateSignatureAddress(tripId, sig.id, addr);
      onSaved({ ...sig, ...addr });
      setEditing(false);
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <div className="mt-1 space-y-2 rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3">
        <label className="block">
          <span className="label">{t('signatureStreet')}</span>
          <input className="field" value={street} onChange={(e) => setStreet(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">{t('signatureHouse')}</span>
          <input className="field" value={houseNumber} onChange={(e) => setHouseNumber(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">{t('signaturePostcode')}</span>
          <input className="field" value={postcode} onChange={(e) => setPostcode(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">{t('signaturePlace')}</span>
          <input className="field" value={placeName} onChange={(e) => setPlaceName(e.target.value)} />
        </label>
        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={save} disabled={busy}>
            {t('signatureSaveAddress')}
          </button>
          <button className="btn btn-ghost" onClick={() => setEditing(false)} disabled={busy}>
            {t('cancel')}
          </button>
        </div>
      </div>
    );
  }

  const resolveFromGps = async () => {
    setBusy(true);
    setError('');
    try {
      const resolved = await resolveSignatureAddress(tripId, sig.id);
      if (resolved.street || resolved.houseNumber || resolved.postcode || resolved.placeName) {
        onSaved({ ...sig, ...resolved });
      } else {
        setError(t('signatureNoAddress'));
      }
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!hasAddress) {
    if (!isEmployer && sig.latitude === null) return null;
    return (
      <div className="mt-1">
        <p className="text-sm text-[var(--muted)]">
          {sig.latitude !== null && sig.longitude !== null && busy ? t('signatureResolving') : t('signatureNoAddress')}
        </p>
        {error && (
          <p role="alert" className="mt-1 text-sm text-[var(--danger)]">
            {error}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {sig.latitude !== null && sig.longitude !== null && (
            <button className="btn btn-ghost" onClick={resolveFromGps} disabled={busy}>
              {t('signatureFetchAddress')}
            </button>
          )}
          {isEmployer && (
            <button className="btn btn-ghost" onClick={openEdit} disabled={busy}>
              {t('signatureAddAddress')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <dl className="mt-1 space-y-0.5 text-sm">
        {sig.street && (
          <div className="flex flex-wrap gap-x-2">
            <dt className="w-24 shrink-0 text-[var(--muted)]">{t('signatureStreet')}:</dt>
            <dd className="font-bold [overflow-wrap:anywhere]">{sig.street}</dd>
          </div>
        )}
        {sig.houseNumber && (
          <div className="flex flex-wrap gap-x-2">
            <dt className="w-24 shrink-0 text-[var(--muted)]">{t('signatureHouse')}:</dt>
            <dd className="font-bold [overflow-wrap:anywhere]">{sig.houseNumber}</dd>
          </div>
        )}
        {sig.postcode && (
          <div className="flex flex-wrap gap-x-2">
            <dt className="w-24 shrink-0 text-[var(--muted)]">{t('signaturePostcode')}:</dt>
            <dd className="font-bold [overflow-wrap:anywhere]">{sig.postcode}</dd>
          </div>
        )}
        {sig.placeName && (
          <div className="flex flex-wrap gap-x-2">
            <dt className="w-24 shrink-0 text-[var(--muted)]">{t('signaturePlace')}:</dt>
            <dd className="font-bold [overflow-wrap:anywhere]">{sig.placeName}</dd>
          </div>
        )}
      </dl>
      {isEmployer && (
        <button className="btn btn-ghost mt-1" onClick={openEdit}>
          {t('signatureEditAddress')}
        </button>
      )}
    </>
  );
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => detectLang());
  const t = (key: string) => D[key]?.[lang] ?? D[key]?.en ?? D[key]?.nl ?? key;
  const locale = LOCALE[lang];

  const fmtDate = (value: string) => {
    if (!value) return '';
    const [y, m, d] = value.split('-').map(Number);
    if (!y || !m || !d) return value;
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(
      new Date(y, m - 1, d)
    );
  };
  const fmtDateTime = (value: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
      new Date(value)
    );
  const fmtTime = (value: string) =>
    new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(
      new Date(value)
    );
  const timeAgo = (value: string | null) => {
    if (!value) return '';
    const diffMs = Date.now() - new Date(value).getTime();
    if (!Number.isFinite(diffMs) || diffMs < 0) return t('locationsJustNow');
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return t('locationsJustNow');
    if (mins < 60) return `${mins} ${t('locationsMinAgo')}`;
    const hours = Math.floor(mins / 60);
    return `${hours} ${t('locationsHourAgo')}`;
  };

  const invoiceLabel: Record<InvoiceStatus, string> = {
    open: t('statusOpen'),
    verstuurd: t('statusSent'),
    betaald: t('statusPaid'),
  };

  // Google Maps Demo Key quota exceeded global banner listener (Case A)
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const [session, setSession] = useState<Session | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [employerConfigured, setEmployerConfigured] = useState<boolean>(true);
  const [employerPassword, setEmployerPassword] = useState('');
  const [loginName, setLoginName] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [employerDeniedShown, setEmployerDeniedShown] = useState(false);
  const [cachedNames, setCachedNames] = useState<string[]>(() => readCachedDriverNames());
  const [clientLoginNames, setClientLoginNames] = useState<string[]>([]);
  const [customerClientName, setCustomerClientName] = useState('');
  const [customerAccessCode, setCustomerAccessCode] = useState('');
  const [trackingVersion, setTrackingVersion] = useState(0);

  const [trips, setTrips] = useState<Trip[]>([]);
  const [hints, setHints] = useState<FleetHints>({ drivers: [], plates: [], clients: [] });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [qDriver, setQDriver] = useState('');
  const [qClient, setQClient] = useState('');
  const [qDate, setQDate] = useState('');
  const [qPlate, setQPlate] = useState('');
  const [qStatus, setQStatus] = useState('alle');
  const [qTripStatus, setQTripStatus] = useState('alle');
  const [sortBy, setSortBy] = useState('datum');
  const [showNew, setShowNew] = useState(false);
  const [showFilters, setShowFilters] = useState(true);
  const [employerPanels, setEmployerPanels] = useState<EmployerPanelsState>(() => readEmployerPanels());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [formError, setFormError] = useState('');

  const [serverNextTripNumber, setServerNextTripNumber] = useState<number | null>(null);
  const [newDriver, setNewDriver] = useState('');
  const [newPlate, setNewPlate] = useState('');
  const [newClient, setNewClient] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newCargo, setNewCargo] = useState('');
  const [newLoadingAddress, setNewLoadingAddress] = useState('');
  const [newLoadingDate, setNewLoadingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newLoadingTime, setNewLoadingTime] = useState('');
  const [newUnloadingAddress, setNewUnloadingAddress] = useState('');
  const [newUnloadingDate, setNewUnloadingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newUnloadingTime, setNewUnloadingTime] = useState('');

  const [stopPlace, setStopPlace] = useState('');
  const [stopNote, setStopNote] = useState('');
  const [fineDesc, setFineDesc] = useState('');
  const [fineAmount, setFineAmount] = useState('');
  const [fineDate, setFineDate] = useState('');
  const [invAmount, setInvAmount] = useState('');
  const [invVatPercent, setInvVatPercent] = useState<number>(21);
  const [invRef, setInvRef] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invNote, setInvNote] = useState('');
  const [invDueDate, setInvDueDate] = useState('');
  const [invStatus, setInvStatus] = useState<InvoiceStatus>('open');
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [commentText, setCommentText] = useState('');

  const [sigCustomer, setSigCustomer] = useState('');
  const [sigNote, setSigNote] = useState('');
  const [sigSaving, setSigSaving] = useState(false);
  const [sigHasStroke, setSigHasStroke] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsSkipped, setGpsSkipped] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigStrokeRef = useRef(false);

  const [editTripNumber, setEditTripNumber] = useState('');
  const [editDriver, setEditDriver] = useState('');
  const [editPlate, setEditPlate] = useState('');
  const [editClient, setEditClient] = useState('');
  const [editContactName, setEditContactName] = useState('');
  const [editContactPhone, setEditContactPhone] = useState('');
  const [editCargo, setEditCargo] = useState('');
  const [editLoadingAddress, setEditLoadingAddress] = useState('');
  const [editLoadingDate, setEditLoadingDate] = useState('');
  const [editLoadingTime, setEditLoadingTime] = useState('');
  const [editUnloadingAddress, setEditUnloadingAddress] = useState('');
  const [editUnloadingDate, setEditUnloadingDate] = useState('');
  const [editUnloadingTime, setEditUnloadingTime] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<TripDocument | null>(null);

  const [isSharingLocation, setIsSharingLocation] = useState(false);
  const [sharingError, setSharingError] = useState('');
  const [manageName, setManageName] = useState('');
  const [managePhone, setManagePhone] = useState('');
  const [manageDriverPlate, setManageDriverPlate] = useState('');
  const [editingDriver, setEditingDriver] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');
  const [renamePhone, setRenamePhone] = useState('');
  const [renamePlate, setRenamePlate] = useState('');
  const [confirmPlateInput, setConfirmPlateInput] = useState('');

  const [showStartTrip, setShowStartTrip] = useState<string | null>(null);
  const [startPlate, setStartPlate] = useState('');
  const [startClient, setStartClient] = useState('');
  const [startContactName, setStartContactName] = useState('');
  const [startContactPhone, setStartContactPhone] = useState('');
  const [startError, setStartError] = useState('');
  const [driverPlateInput, setDriverPlateInput] = useState('');

  const [employerPerson, setEmployerPerson] = useState('');
  const [fineTripId, setFineTripId] = useState<string | null>(null);
  const [personFineDesc, setPersonFineDesc] = useState('');
  const [personFineAmount, setPersonFineAmount] = useState('');
  const [personFineDate, setPersonFineDate] = useState('');

  const [routePoints, setRoutePoints] = useState<RoutePoint[]>([]);
  const [routeLoading, setRouteLoading] = useState(false);
  const [confirmDeleteDriver, setConfirmDeleteDriver] = useState<string | null>(null);
  const [managePlate, setManagePlate] = useState('');
  const [manageClient, setManageClient] = useState('');
  const [portalClientTarget, setPortalClientTarget] = useState<string | null>(null);
  const [portalClientEmail, setPortalClientEmail] = useState('');
  const [portalClientCode, setPortalClientCode] = useState('');
  const [lastIssuedPortalCode, setLastIssuedPortalCode] = useState<{ client: string; code: string } | null>(null);
  const [confirmDeleteClient, setConfirmDeleteClient] = useState<string | null>(null);
  const [showManage, setShowManage] = useState(false);
  const [showCompletedOverview, setShowCompletedOverview] = useState(false);

  const [liveRefresh, setLiveRefresh] = useState(true);
  const [lastRefreshAt, setLastRefreshAt] = useState<Date | null>(null);
  const [newActivityIds, setNewActivityIds] = useState<string[]>([]);
  const seenActivityRef = useRef<Set<string> | null>(null);
  const [driverLocations, setDriverLocations] = useState<DriverOverview[]>([]);
  const [pushPermission, setPushPermission] = useState<'unsupported' | NotificationPermission>(() => {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      return 'unsupported';
    }
    return Notification.permission;
  });
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastSentRef = useRef(0);
  const sharingNameRef = useRef('');
  const activeTripIdRef = useRef<string | null>(null);
  const resolvedSigAttemptRef = useRef<Set<string>>(new Set());

  const isEmployer = session?.role === 'werkgever';
  const isDriver = session?.role === 'chauffeur';
  const isCustomer = session?.role === 'klant';
  const gpsReady = isSharingLocation && gpsAccuracy !== null && gpsAccuracy <= 100;
  const signatureGated = isDriver && !gpsReady;
  const pushSupported = pushPermission !== 'unsupported';
  const isEmbeddedIframe = typeof window !== 'undefined' && window.self !== window.top;
  const pushMandatoryGate =
    isDriver &&
    isSharingLocation &&
    pushSupported &&
    !isEmbeddedIframe &&
    pushPermission !== 'granted';

  const setEmployerPanel = (key: keyof EmployerPanelsState, value: boolean) => {
    setEmployerPanels((prev) => {
      const next = { ...prev, [key]: value };
      try {
        localStorage.setItem(EMPLOYER_PANELS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const setAllEmployerPanels = (value: boolean) => {
    const next: EmployerPanelsState = {
      locations: value,
      summary: value,
      activity: value,
      perPerson: value,
      manage: value,
      filters: value,
      trips: value,
      stats: value,
    };
    setEmployerPanels(next);
    setShowFilters(value);
    setShowManage(value);
    try {
      localStorage.setItem(EMPLOYER_PANELS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const euroToCents = (value: string) => {
    const n = Number(value.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n * 100);
  };

  const load = async (sess: Session | null = session) => {
    if (!sess) return;
    setLoading(true);
    setLoadError('');
    try {
      const adminMode = sess.role === 'werkgever';
      const [data, h] = await Promise.all([
        listTrips(adminMode, adminMode ? undefined : sess.name),
        fetchFleetHints(adminMode),
      ]);
      setTrips(data);
      setHints(h);
      const driverNames = h.drivers.map((d) => d.name);
      if (driverNames.length > 0) {
        writeCachedDriverNames(driverNames);
        setCachedNames([...new Set([...DEFAULT_DRIVER_NAMES, ...driverNames])].sort((a, b) => a.localeCompare(b, 'nl-NL')));
      }
      if (adminMode) {
        try {
          setDriverLocations(await listDriverOverview(h.drivers));
        } catch {
          // trips remain primary
        }
      }
      setLastRefreshAt(new Date());
      setSelectedId((prev) => {
        if (data.length === 0) return null;
        if (prev && data.some((tt) => tt.id === prev)) return prev;
        return data[0].id;
      });
    } catch (e) {
      setLoadError(errMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const ensureDriverPushSubscription = async (askPermission: boolean) => {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      setPushPermission('unsupported');
      return false;
    }
    let perm = Notification.permission;
    if (perm === 'default' && askPermission) {
      try {
        perm = await Promise.race([
          Notification.requestPermission(),
          new Promise<NotificationPermission>((resolve) =>
            window.setTimeout(() => resolve(Notification.permission), 8000)
          ),
        ]);
      } catch {
        perm = Notification.permission;
      }
    }
    setPushPermission(perm);
    if (perm !== 'granted') {
      setPushSubscribed(false);
      return false;
    }
    try {
      const reg = await getServiceWorkerReg(4000);
      if (!reg?.pushManager) return false;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const publicKey = await getVapidPublicKey();
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
        });
      }
      await subscribePush(sub.toJSON());
      setPushSubscribed(true);
      return true;
    } catch {
      return false;
    }
  };

  const enableDriverPush = async () => {
    setPushBusy(true);
    setFormError('');
    try {
      const ok = await ensureDriverPushSubscription(true);
      if (ok) {
        setNotice(t('pushActiveBadge'));
      } else {
        setFormError(
          isEmbeddedIframe
            ? 'In deze preview kunnen browsermeldingen soms geblokkeerd zijn. Open de app in een apart browsertabblad of via "App installeren" voor automatische pushmeldingen.'
            : t('pushDeniedNote')
        );
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    setFormError('');
    try {
      const ok = await ensureDriverPushSubscription(true);
      if (!ok) {
        setFormError(t('pushDeniedNote'));
        return;
      }
      await sendTestPush();
      setNotice(t('pushTestSent'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setPushBusy(false);
    }
  };

  // Load employer auth status, driver names, and restore persisted driver + GPS session on mount
  useEffect(() => {
    let cancelled = false;
    const requestedTripId = new URLSearchParams(window.location.search).get('trip');
    if (requestedTripId) {
      setSelectedId(requestedTripId);
    }

    const restore = async () => {
      try {
        const [statusRes, namesRes, clientNamesRes] = await Promise.allSettled([
          getEmployerAuthStatus(),
          listLoginDriverNames(),
          listLoginClientNames(),
        ]);
        if (cancelled) return;
        if (statusRes.status === 'fulfilled') {
          setEmployerConfigured(statusRes.value.configured);
        }
        if (namesRes.status === 'fulfilled' && namesRes.value.length > 0) {
          const merged = [...new Set([...DEFAULT_DRIVER_NAMES, ...namesRes.value])].sort((a, b) =>
            a.localeCompare(b, 'nl-NL')
          );
          writeCachedDriverNames(merged);
          setCachedNames(merged);
        }
        if (clientNamesRes.status === 'fulfilled') {
          setClientLoginNames(clientNamesRes.value);
        }

        const savedDriver = readSavedDriverSession();
        if (!savedDriver) return;

        let driverName = savedDriver.name;
        let token = savedDriver.token;
        try {
          const freshAuth = await loginDriverByName(savedDriver.name);
          driverName = freshAuth.name;
          token = freshAuth.token;
          writeSavedDriverSession(driverName, token);
        } catch {
          if (!token) return;
        }
        if (cancelled) return;

        setApiToken(token);
        const sess: Session = { role: 'chauffeur', name: driverName, phone: '', token };

        // Direct GPS opnieuw activeren zodra de chauffeur de website bezoekt
        try {
          const pos = await requestInitialGpsPosition();
          if (cancelled) return;
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accuracy = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null;
          const speedKmh =
            typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6 * 10) / 10
              : undefined;
          lastPosRef.current = { lat, lng };
          setGpsAccuracy(accuracy);
          setGpsSkipped(accuracy !== null && accuracy > 100);
          startLocationSharing(driverName, true);
          if (accuracy === null || accuracy <= 100) {
            lastSentRef.current = Date.now();
            void sendLocation(lat, lng, driverName, speedKmh, accuracy ?? undefined);
          }
        } catch (gpsErr) {
          if (cancelled) return;
          const msg =
            gpsErr instanceof Error && gpsErr.message === 'GPS_UNSUPPORTED'
              ? t('gpsUnsupportedLogin')
              : t('gpsRequiredGateDesc');
          setSharingError(msg);
        }

        setSession(sess);
        await load(sess);
        if (requestedTripId) setSelectedId(requestedTripId);
        void ensureDriverPushSubscription(false);
      } finally {
        if (!cancelled) setRestoringSession(false);
      }
    };

    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for push notification clicks from the service worker
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; tripId?: string } | undefined;
      if (data?.type === 'OPEN_TRIP' && data.tripId) {
        setSelectedId(data.tripId);
        setShowCompletedOverview(false);
        if (session) void load(session);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [session]);

  // Real-time Server-Sent Events for instant trip assignment notifications & live status updates
  useEffect(() => {
    if (!session?.token) return;
    const es = new EventSource(`/api/events?token=${encodeURIComponent(session.token)}`);

    const handleAssigned = (evt: MessageEvent) => {
      try {
        const info = JSON.parse(evt.data) as { tripId?: string; tripNumber?: number; client?: string };
        setNotice(
          `${t('newTripPushNotice')}: Rit ${info.tripNumber ?? ''}${info.client ? ` · ${info.client}` : ''}`
        );
        if (info.tripId) setSelectedId(info.tripId);
      } catch {
        // ignore parse error
      }
      void load(session);
    };

    const handleUpdated = () => {
      setTrackingVersion((v) => v + 1);
      void load(session);
    };

    const handleLocationUpdated = () => {
      setTrackingVersion((v) => v + 1);
      if (session.role === 'werkgever') {
        void listDriverOverview(hints.drivers)
          .then((locs) => setDriverLocations(locs))
          .catch(() => undefined);
      }
    };

    es.addEventListener('trip:assigned', handleAssigned as EventListener);
    es.addEventListener('trip:updated', handleUpdated);
    es.addEventListener('location:updated', handleLocationUpdated);

    return () => {
      es.removeEventListener('trip:assigned', handleAssigned as EventListener);
      es.removeEventListener('trip:updated', handleUpdated);
      es.removeEventListener('location:updated', handleLocationUpdated);
      es.close();
    };
  }, [session]);

  // Employer live refresh every 15 seconds
  useEffect(() => {
    if (!session || session.role !== 'werkgever' || !liveRefresh) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const [data, h] = await Promise.all([listTrips(true), fetchFleetHints(true)]);
        const locs = await listDriverOverview(h.drivers);
        if (cancelled) return;
        setTrips(data);
        setHints(h);
        setDriverLocations(locs);
        setLastRefreshAt(new Date());
      } catch {
        // existing loadError remains authoritative
      }
    };
    const id = window.setInterval(tick, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [session, liveRefresh]);

  const visibleTrips = useMemo(() => {
    if (isDriver && session) {
      const me = normName(session.name);
      return trips.filter((tt) => normName(tt.driver) === me || normName(tt.assignedDriver) === me);
    }
    return trips;
  }, [trips, isDriver, session]);

  const filtered = useMemo(() => {
    const list = visibleTrips.filter((tt) => {
      if (
        isEmployer &&
        qDriver &&
        !tt.driver.toLowerCase().includes(qDriver.toLowerCase()) &&
        !tt.assignedDriver.toLowerCase().includes(qDriver.toLowerCase())
      )
        return false;
      if (qClient && !(tt.client ?? '').toLowerCase().includes(qClient.toLowerCase())) return false;
      if (qDate && tt.tripDate !== qDate) return false;
      if (qPlate && !normPlate(tt.plate).includes(normPlate(qPlate))) return false;
      if (isEmployer && qStatus === 'open' && tt.invoice?.status !== 'open') return false;
      if (isEmployer && qStatus === 'verstuurd' && tt.invoice?.status !== 'verstuurd') return false;
      if (isEmployer && qStatus === 'betaald' && tt.invoice?.status !== 'betaald') return false;
      if (isEmployer && qStatus === 'zonder' && tt.invoice) return false;
      if (qTripStatus === 'open' && tt.completedAt) return false;
      if (qTripStatus === 'afgehandeld' && !tt.completedAt) return false;
      if (qTripStatus === 'te-factureren' && !(tt.completedAt && !tt.invoice)) return false;
      return true;
    });
    const sorted = [...list];
    if (sortBy === 'datum-asc')
      sorted.sort((a, b) => a.tripDate.localeCompare(b.tripDate) || a.tripNumber - b.tripNumber);
    else if (sortBy === 'client-asc')
      sorted.sort(
        (a, b) =>
          (a.client ?? '').localeCompare(b.client ?? '', locale) ||
          b.tripDate.localeCompare(a.tripDate) ||
          b.tripNumber - a.tripNumber
      );
    else if (sortBy === 'client-desc')
      sorted.sort(
        (a, b) =>
          (b.client ?? '').localeCompare(a.client ?? '', locale) ||
          b.tripDate.localeCompare(a.tripDate) ||
          b.tripNumber - a.tripNumber
      );
    else if (sortBy === 'driver')
      sorted.sort(
        (a, b) =>
          a.driver.localeCompare(b.driver, locale) ||
          b.tripDate.localeCompare(a.tripDate) ||
          b.tripNumber - a.tripNumber
      );
    else sorted.sort((a, b) => b.tripDate.localeCompare(a.tripDate) || b.tripNumber - a.tripNumber);
    return sorted;
  }, [visibleTrips, qDriver, qClient, qDate, qPlate, qStatus, qTripStatus, isEmployer, sortBy, locale]);

  const selected = trips.find((tt) => tt.id === selectedId) ?? null;
  const selectedVisible =
    selected &&
    (!isDriver ||
      !session ||
      normName(selected.driver) === normName(session.name) ||
      normName(selected.assignedDriver) === normName(session.name))
      ? selected
      : null;

  useEffect(() => {
    activeTripIdRef.current = selectedVisible?.id ?? null;
  }, [selectedVisible?.id]);

  const openTotal = useMemo(
    () => filtered.reduce((s, tt) => s + (tt.invoice?.status === 'open' ? tt.invoice.amountCents : 0), 0),
    [filtered]
  );
  const fineTotal = useMemo(
    () => (selectedVisible ? selectedVisible.fines.reduce((s, f) => s + f.amountCents, 0) : 0),
    [selectedVisible]
  );
  const nextTripNumber = useMemo(() => {
    const localMax = trips.length ? Math.max(...trips.map((tt) => tt.tripNumber)) + 1 : 945;
    return serverNextTripNumber ? Math.max(serverNextTripNumber, localMax) : localMax;
  }, [trips, serverNextTripNumber]);
  const openToDo = useMemo(() => visibleTrips.filter((tt) => !tt.completedAt).length, [visibleTrips]);
  const openTripForDriver = useMemo(() => {
    if (!isDriver) return null;
    const open = visibleTrips
      .filter((tt) => !tt.completedAt && !tt.startedAt)
      .sort((a, b) => a.tripDate.localeCompare(b.tripDate) || a.tripNumber - b.tripNumber);
    return open[0] ?? null;
  }, [visibleTrips, isDriver]);
  const headerActiveTrip = useMemo(() => {
    const active = visibleTrips.filter(
      (tt) => !tt.completedAt && (tt.startedAt || tt.pausedAt || tt.loadedAt)
    );
    if (active.length === 0) return null;
    return (
      active.find((tt) => tt.startedAt && !tt.pausedAt) ??
      active.find((tt) => tt.pausedAt) ??
      active[0]
    );
  }, [visibleTrips]);
  const activeOngoingTripsCount = useMemo(
    () =>
      visibleTrips.filter(
        (tt) => !tt.completedAt && (tt.startedAt || tt.pausedAt || tt.loadedAt)
      ).length,
    [visibleTrips]
  );

  const employerSummary = useMemo(() => {
    if (!isEmployer) return null;
    const completed = trips.filter((tt) => tt.completedAt);
    return {
      completed: completed.length,
      toInvoice: completed.filter((tt) => !tt.invoice).length,
      open: trips.filter((tt) => tt.invoice?.status === 'open').length,
      sent: trips.filter((tt) => tt.invoice?.status === 'verstuurd').length,
      paid: trips.filter((tt) => tt.invoice?.status === 'betaald').length,
    };
  }, [trips, isEmployer]);

  const personTrips = useMemo(() => {
    if (!employerPerson) return [];
    const me = normName(employerPerson);
    return trips
      .filter((tt) => normName(tt.driver) === me || normName(tt.assignedDriver) === me)
      .sort((a, b) => b.tripDate.localeCompare(a.tripDate) || b.tripNumber - a.tripNumber);
  }, [trips, employerPerson]);

  const personProfile = useMemo(
    () => hints.drivers.find((d) => normName(d.name) === normName(employerPerson)) ?? null,
    [hints, employerPerson]
  );

  const routeStats = useMemo(() => {
    if (routePoints.length === 0) return null;
    let totalKm = 0;
    const cumulative: number[] = [0];
    for (let i = 1; i < routePoints.length; i++) {
      totalKm += haversineKm(
        routePoints[i - 1].latitude,
        routePoints[i - 1].longitude,
        routePoints[i].latitude,
        routePoints[i].longitude
      );
      cumulative.push(totalKm);
    }
    const start = new Date(routePoints[0].recordedAt).getTime();
    const end = new Date(routePoints[routePoints.length - 1].recordedAt).getTime();
    const speeds = routePoints
      .map((p) => p.speedKmh)
      .filter((s): s is number => typeof s === 'number' && Number.isFinite(s));
    const max = speeds.length ? Math.max(...speeds) : 0;
    const avg = speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : 0;
    return { totalKm, cumulative, durationMs: end - start, max, avg, start, end };
  }, [routePoints]);

  const activityItems = useMemo(() => {
    if (!isEmployer) return [];
    type ActivityItem = {
      key: string;
      kind: 'signature' | 'comment';
      tripId: string;
      tripNumber: number;
      driver: string;
      at: string;
      title: string;
      subtitle: string;
      signatureUrl?: string;
    };
    const items: ActivityItem[] = [];
    for (const tt of trips) {
      for (const s of tt.signatures ?? []) {
        const streetHouse = [s.street, s.houseNumber].filter(Boolean).join(' ');
        const postcodePlace = [s.postcode, s.placeName].filter(Boolean).join(' ');
        const address = [streetHouse, postcodePlace].filter(Boolean).join(', ');
        const gpsText =
          s.latitude !== null && s.longitude !== null
            ? `GPS: ${s.latitude.toFixed(5)}, ${s.longitude.toFixed(5)}${
                s.accuracyMeters !== null ? ` (± ${Math.round(s.accuracyMeters)} m)` : ''
              }`
            : '';
        const locationText = address ? `${address}${gpsText ? ` · ${gpsText}` : ''}` : gpsText;
        items.push({
          key: `sig-${s.id}`,
          kind: 'signature',
          tripId: tt.id,
          tripNumber: tt.tripNumber,
          driver: tt.driver,
          at: s.signedAt,
          title: s.customerName,
          subtitle: `${locationText}${s.note ? ` · ${s.note}` : ''}`,
          signatureUrl: s.imageDataUrl,
        });
      }
      for (const c of tt.comments) {
        items.push({
          key: `comment-${c.id}`,
          kind: 'comment',
          tripId: tt.id,
          tripNumber: tt.tripNumber,
          driver: tt.driver,
          at: c.createdAt,
          title: c.authorName,
          subtitle: c.text,
        });
      }
    }
    return items.sort((a, b) => b.at.localeCompare(a.at) || b.tripNumber - a.tripNumber).slice(0, 20);
  }, [trips, isEmployer]);

  useEffect(() => {
    if (!isEmployer) {
      seenActivityRef.current = null;
      setNewActivityIds([]);
      return;
    }
    if (loading) return;
    const keys = activityItems.map((a) => a.key);
    if (seenActivityRef.current === null) {
      seenActivityRef.current = new Set(keys);
      return;
    }
    const fresh = keys.filter((k) => !seenActivityRef.current!.has(k));
    if (fresh.length) {
      fresh.forEach((k) => seenActivityRef.current!.add(k));
      setNewActivityIds((prev) => [...fresh.filter((k) => !prev.includes(k)), ...prev].slice(0, 20));
    }
  }, [activityItems, isEmployer, loading]);

  const driverLocationsWithTrip = useMemo(() => {
    return [...driverLocations]
      .sort((a, b) => a.driverName.localeCompare(b.driverName, locale))
      .map((overview) => {
        const trip =
          trips
            .filter(
              (tt) =>
                normName(tt.driver) === normName(overview.driverName) ||
                normName(tt.assignedDriver) === normName(overview.driverName)
            )
            .sort((a, b) => b.tripDate.localeCompare(a.tripDate) || b.tripNumber - a.tripNumber)[0] ?? null;
        return { overview, trip };
      });
  }, [driverLocations, trips, locale]);

  useEffect(() => {
    if (selectedVisible?.invoice) {
      setInvAmount((selectedVisible.invoice.amountCents / 100).toFixed(2).replace('.', ','));
      setInvVatPercent(selectedVisible.invoice.vatPercent ?? 21);
      setInvRef(selectedVisible.invoice.reference);
      setInvEmail(selectedVisible.invoice.customerEmail || '');
      setInvNote(selectedVisible.invoice.invoiceNote || '');
      setInvDueDate(selectedVisible.invoice.dueDate || '');
      setInvStatus(selectedVisible.invoice.status);
    } else {
      const matchedClientEmail =
        hints.clientDetails?.find((c) => normName(c.name) === normName(selectedVisible?.client || ''))?.email || '';
      setInvAmount('');
      setInvVatPercent(21);
      setInvRef(
        selectedVisible
          ? `FAC-${selectedVisible.tripDate.slice(0, 4)}-${String(selectedVisible.tripNumber).padStart(4, '0')}`
          : ''
      );
      setInvEmail(matchedClientEmail);
      setInvNote(selectedVisible?.cargoDescription || '');
      setInvDueDate('');
      setInvStatus('open');
    }
    setShowInvoiceModal(false);
    setEditTripNumber(selectedVisible ? String(selectedVisible.tripNumber) : '');
    setEditDriver(selectedVisible?.assignedDriver || selectedVisible?.driver || '');
    setEditPlate(selectedVisible?.plate ?? '');
    setEditClient(selectedVisible?.client ?? '');
    setEditContactName(selectedVisible?.contactName ?? '');
    setEditContactPhone(selectedVisible?.contactPhone ?? '');
    setEditCargo(selectedVisible?.cargoDescription ?? '');
    setEditLoadingAddress(selectedVisible?.loadingAddress ?? '');
    setEditLoadingDate(selectedVisible?.loadingDate ?? '');
    setEditLoadingTime(selectedVisible?.loadingTime ?? '');
    setEditUnloadingAddress(selectedVisible?.unloadingAddress ?? '');
    setEditUnloadingDate(selectedVisible?.unloadingDate ?? '');
    setEditUnloadingTime(selectedVisible?.unloadingTime ?? '');
    setConfirmDelete(false);
    setFormError('');
    setSigCustomer('');
    setSigNote('');
    setSigHasStroke(false);
    sigStrokeRef.current = false;
    if (sigCanvasRef.current) {
      const c = sigCanvasRef.current.getContext('2d');
      c?.clearRect(0, 0, sigCanvasRef.current.width, sigCanvasRef.current.height);
    }
    setConfirmPlateInput(selectedVisible?.plate ?? '');
  }, [selectedVisible?.id, selectedVisible?.invoice?.id]);

  useEffect(() => {
    if (!isEmployer || !selectedVisible) {
      setRoutePoints([]);
      return;
    }
    let cancelled = false;
    setRouteLoading(true);
    listTripRoute(selectedVisible.driver || selectedVisible.assignedDriver, selectedVisible.tripDate)
      .then((pts) => {
        if (!cancelled) setRoutePoints(pts);
      })
      .catch(() => {
        if (!cancelled) setRoutePoints([]);
      })
      .finally(() => {
        if (!cancelled) setRouteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isEmployer, selectedVisible?.id, selectedVisible?.driver, selectedVisible?.assignedDriver, selectedVisible?.tripDate]);

  useEffect(() => {
    if (!session || !selectedVisible) return;
    const missing = (selectedVisible.signatures ?? []).filter(
      (s) =>
        s.latitude !== null &&
        s.longitude !== null &&
        !s.street &&
        !s.houseNumber &&
        !s.placeName &&
        !resolvedSigAttemptRef.current.has(s.id)
    );
    if (missing.length === 0) return;

    let cancelled = false;
    for (const sig of missing) {
      resolvedSigAttemptRef.current.add(sig.id);
      resolveSignatureAddress(selectedVisible.id, sig.id)
        .then((resolved) => {
          if (cancelled) return;
          if (resolved.street || resolved.houseNumber || resolved.postcode || resolved.placeName) {
            setTrips((prev) =>
              prev.map((tt) =>
                tt.id === selectedVisible.id
                  ? {
                      ...tt,
                      signatures: (tt.signatures ?? []).map((x) =>
                        x.id === sig.id ? { ...x, ...resolved } : x
                      ),
                    }
                  : tt
              )
            );
          }
        })
        .catch(() => {
          // gebruiker kan alsnog handmatig ophalen of aanvullen
        });
    }
    return () => {
      cancelled = true;
    };
  }, [session, selectedVisible]);

  const loginAsEmployer = async () => {
    if (!employerPassword) {
      setLoginError(t('employerPasswordLabel'));
      return;
    }
    setLoginError('');
    setEmployerDeniedShown(false);
    setLoginBusy(true);
    try {
      const authRes = employerConfigured
        ? await loginEmployerWithPassword(employerPassword)
        : await setupEmployerPassword(employerPassword);
      setEmployerConfigured(true);
      setApiToken(authRes.token);
      setEmployerPassword('');
      const sess: Session = {
        role: 'werkgever',
        name: authRes.name,
        phone: '',
        token: authRes.token,
      };
      setSession(sess);
      await load(sess);
    } catch (e) {
      const msg = errMessage(e);
      if (msg.toLowerCase().includes('onjuist')) {
        setEmployerDeniedShown(true);
      }
      setLoginError(msg);
    } finally {
      setLoginBusy(false);
    }
  };

  const requestInitialGpsPosition = async (): Promise<GeolocationPosition> => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      throw new Error('GPS_UNSUPPORTED');
    }
    const getPos = (highAccuracy: boolean, timeout: number, maxAge: number) =>
      new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: highAccuracy,
          timeout,
          maximumAge: maxAge,
        });
      });
    try {
      return await getPos(true, 12000, 0);
    } catch (err) {
      const code = (err as GeolocationPositionError | undefined)?.code;
      if (code === 1) throw err;
      return await getPos(false, 10000, 15000);
    }
  };

  const loginAsDriver = async () => {
    const name = loginName.trim();
    if (!name) {
      setLoginError(t('name'));
      return;
    }
    setLoginError('');
    setSharingError('');
    setEmployerDeniedShown(false);
    setLoginBusy(true);
    try {
      // Vraag meldingen direct aan binnen de klik-actie (net als GPS) zodat de browser dit automatisch kan activeren
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        'serviceWorker' in navigator &&
        'PushManager' in window
      ) {
        let perm = Notification.permission;
        if (perm === 'default') {
          try {
            perm = await Promise.race([
              Notification.requestPermission(),
              new Promise<NotificationPermission>((resolve) =>
                window.setTimeout(() => resolve(Notification.permission), 8000)
              ),
            ]);
          } catch {
            perm = Notification.permission;
          }
        }
        setPushPermission(perm);
      } else {
        setPushPermission('unsupported');
      }

      let pos: GeolocationPosition;
      try {
        pos = await requestInitialGpsPosition();
      } catch (gpsErr) {
        const msg =
          gpsErr instanceof Error && gpsErr.message === 'GPS_UNSUPPORTED'
            ? t('gpsUnsupportedLogin')
            : t('gpsRequiredLogin');
        setLoginError(msg);
        return;
      }

      const authRes = await loginDriverByName(name);
      setApiToken(authRes.token);
      writeCachedDriverNames([...cachedNames, authRes.name]);
      setCachedNames((prev) =>
        [...new Set([...prev, authRes.name])].sort((a, b) => a.localeCompare(b, 'nl-NL'))
      );

      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null;
      const speedKmh =
        typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
          ? Math.round(pos.coords.speed * 3.6 * 10) / 10
          : undefined;
      lastPosRef.current = { lat, lng };
      setGpsAccuracy(accuracy);
      setGpsSkipped(accuracy !== null && accuracy > 100);

      const gpsStarted = startLocationSharing(authRes.name, true);
      if (!gpsStarted) {
        setApiToken(null);
        setLoginError(t('gpsRequiredLogin'));
        return;
      }

      if (accuracy === null || accuracy <= 100) {
        lastSentRef.current = Date.now();
        void sendLocation(lat, lng, authRes.name, speedKmh, accuracy ?? undefined);
      }

      // Koppel push-abonnement direct vóór het openen van het chauffeursscherm
      await ensureDriverPushSubscription(false);

      const sess: Session = {
        role: 'chauffeur',
        name: authRes.name,
        phone: '',
        token: authRes.token,
      };
      writeSavedDriverSession(authRes.name, authRes.token);
      setSession(sess);
      await load(sess);
      setNotice(`${t('welcome')} ${authRes.name}.`);
    } catch (e) {
      stopLocationSharing();
      clearSavedDriverSession();
      setApiToken(null);
      setSession(null);
      setLoginError(errMessage(e));
    } finally {
      setLoginBusy(false);
    }
  };

  const loginAsCustomer = async () => {
    const cName = customerClientName.trim();
    const code = customerAccessCode.trim();
    if (!cName || !code) {
      setLoginError('Vul zowel de opdrachtgevernaam als de toegangscode in.');
      return;
    }
    setLoginError('');
    setEmployerDeniedShown(false);
    setLoginBusy(true);
    try {
      const authRes = await loginCustomerWithCode(cName, code);
      setApiToken(authRes.token);
      setCustomerAccessCode('');
      const sess: Session = {
        role: 'klant',
        name: authRes.name,
        phone: '',
        token: authRes.token,
      };
      setSession(sess);
      await load(sess);
    } catch (e) {
      setLoginError(errMessage(e));
    } finally {
      setLoginBusy(false);
    }
  };

  const stopLocationSharing = () => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
    setIsSharingLocation(false);
    setGpsAccuracy(null);
    setGpsSkipped(false);
  };

  const logout = () => {
    clearSavedDriverSession();
    stopLocationSharing();
    setPushSubscribed(false);
    setApiToken(null);
    setSession(null);
    setLoginName('');
    setEmployerPassword('');
    setCustomerClientName('');
    setCustomerAccessCode('');
    setEmployerDeniedShown(false);
    setLoginError('');
    setLoginBusy(false);
    setBusy(false);
    setSelectedId(null);
    setNotice('');
    setFormError('');
    setTrips([]);
    setDriverLocations([]);
    setQDriver('');
    setQClient('');
    setQDate('');
    setQPlate('');
    setQStatus('alle');
    setQTripStatus('alle');
    setShowCompletedOverview(false);
    setShowStartTrip(null);
    setShowNew(false);
    setShowInvoiceModal(false);
    setPreviewDoc(null);

    void listLoginDriverNames()
      .then((names) => {
        if (names.length > 0) {
          const merged = [...new Set([...DEFAULT_DRIVER_NAMES, ...names])].sort((a, b) =>
            a.localeCompare(b, 'nl-NL')
          );
          writeCachedDriverNames(merged);
          setCachedNames(merged);
        }
      })
      .catch(() => undefined);

    void listLoginClientNames()
      .then((names) => setClientLoginNames(names))
      .catch(() => undefined);
  };

  const createTrip = async () => {
    if (!session) return;
    setFormError('');
    const plateValue = newPlate.trim().toUpperCase();
    if (isDriver && !plateValue) {
      setFormError(t('plateRequired'));
      return;
    }
    setBusy(true);
    try {
      const driver = isDriver ? session.name : newDriver.trim();
      const tripDate = isDriver ? new Date().toISOString().slice(0, 10) : newDate;
      const created = await createTripDoc({
        tripNumber: nextTripNumber,
        driver,
        plate: plateValue,
        client: newClient.trim(),
        contactName: newContactName.trim(),
        contactPhone: newContactPhone.trim(),
        tripDate,
        isDriver,
        cargoDescription: newCargo.trim(),
        loadingAddress: newLoadingAddress.trim(),
        loadingDate: newLoadingDate,
        loadingTime: newLoadingTime.trim(),
        unloadingAddress: newUnloadingAddress.trim(),
        unloadingDate: newUnloadingDate,
        unloadingTime: newUnloadingTime.trim(),
      });
      await load(session);
      setSelectedId(created.id);
      setShowNew(false);
      setNewDriver('');
      setNewPlate('');
      setNewClient('');
      setNewContactName('');
      setNewContactPhone('');
      setNewCargo('');
      setNewLoadingAddress('');
      setNewLoadingTime('');
      setNewUnloadingAddress('');
      setNewUnloadingTime('');
      setNotice(`Rit ${created.tripNumber}${created.tripCode ? ` (${created.tripCode})` : ''} ${t('addTripB')}.`);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const saveTripDetails = async () => {
    if (!selectedVisible || !session) return;
    const tripNumber = Number(editTripNumber);
    if (!Number.isInteger(tripNumber) || tripNumber < 1) {
      setFormError(t('tripNumber'));
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const driver = editDriver.trim();
      const plate = editPlate.trim().toUpperCase();
      await updateTripDetails(selectedVisible.id, { tripNumber, driver, plate });
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id
            ? {
                ...tt,
                tripNumber,
                driver,
                driverNameNorm: normName(driver),
                assignedDriver: driver,
                assignedDriverNorm: normName(driver),
                plate,
              }
            : tt
        )
      );
      setHints(await fetchFleetHints(isEmployer));
      setNotice(`Rit ${tripNumber} — ${driver || t('unassigned')}.`);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const saveClient = async () => {
    if (!selectedVisible || !session) return;
    setBusy(true);
    setFormError('');
    try {
      const client = editClient.trim();
      await updateTripClient(selectedVisible.id, { client });
      setTrips((p) => p.map((tt) => (tt.id === selectedVisible.id ? { ...tt, client } : tt)));
      setHints(await fetchFleetHints(isEmployer));
      setNotice(`${t('client')}: ${client || t('noClient')}.`);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const saveContact = async () => {
    if (!selectedVisible || !session) return;
    setBusy(true);
    setFormError('');
    try {
      const client = editClient.trim();
      const contactName = editContactName.trim();
      const contactPhone = editContactPhone.trim();
      await updateTripClient(selectedVisible.id, { client, contactName, contactPhone });
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id ? { ...tt, client, contactName, contactPhone } : tt
        )
      );
      setNotice(
        `${t('contactPerson')}: ${contactName || t('noContact')}${contactPhone ? ` · ${contactPhone}` : ''}.`
      );
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleCompleted = async (trip?: Trip, completed?: boolean) => {
    const target = trip ?? selectedVisible;
    if (!target || !session) return;
    setBusy(true);
    setFormError('');
    try {
      const next = completed ?? !target.completedAt;
      const res = await setTripCompleted(target.id, next, session.name);
      setTrips((p) => p.map((tt) => (tt.id === target.id ? { ...tt, ...res } : tt)));
      if (next) setShowCompletedOverview(true);
      setNotice(next ? `Rit ${target.tripNumber} — ${t('done')}.` : `Rit ${target.tripNumber} — ${t('open')}.`);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const addStopHandler = async () => {
    if (!selectedVisible || !session) return;
    setFormError('');
    setBusy(true);
    try {
      const s = await addStop(selectedVisible.id, stopPlace.trim(), stopNote.trim(), session.name);
      setTrips((p) =>
        p.map((tt) => (tt.id === selectedVisible.id ? { ...tt, stops: [...tt.stops, s] } : tt))
      );
      setStopPlace('');
      setStopNote('');
      setNotice(t('addStop'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const addFineHandler = async () => {
    if (!selectedVisible) return;
    const cents = euroToCents(fineAmount);
    if (cents === null) {
      setFormError(t('amount'));
      return;
    }
    setFormError('');
    setBusy(true);
    try {
      const f = await addFine(selectedVisible.id, fineDesc.trim(), cents, fineDate);
      setTrips((p) =>
        p.map((tt) => (tt.id === selectedVisible.id ? { ...tt, fines: [...tt.fines, f] } : tt))
      );
      setFineDesc('');
      setFineAmount('');
      setFineDate('');
      setNotice(t('addFine'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const saveScheduleHandler = async () => {
    if (!selectedVisible || !session) return;
    setBusy(true);
    setFormError('');
    try {
      const res = await updateTripSchedule(selectedVisible.id, {
        cargoDescription: editCargo.trim(),
        loadingAddress: editLoadingAddress.trim(),
        loadingDate: editLoadingDate,
        loadingTime: editLoadingTime.trim(),
        unloadingAddress: editUnloadingAddress.trim(),
        unloadingDate: editUnloadingDate,
        unloadingTime: editUnloadingTime.trim(),
      });
      setTrips((p) => p.map((tt) => (tt.id === selectedVisible.id ? { ...tt, ...res } : tt)));
      setNotice(t('scheduleSaved'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleLoaded = async (trip?: Trip) => {
    const target = trip ?? selectedVisible;
    if (!target || !session) return;
    setBusy(true);
    setFormError('');
    try {
      const nextLoaded = !target.loadedAt;
      const res = await setTripLoaded(target.id, nextLoaded);
      setTrips((p) => p.map((tt) => (tt.id === target.id ? { ...tt, ...res } : tt)));
      setNotice(
        nextLoaded
          ? `Rit ${target.tripNumber} — ${t('tripLoadedBadge')}.`
          : `Rit ${target.tripNumber} — ladingstatus teruggezet.`
      );
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const saveInvoiceHandler = async () => {
    if (!selectedVisible) return;
    const cents = euroToCents(invAmount);
    if (cents === null) {
      setFormError(t('amount'));
      return;
    }
    setFormError('');
    setBusy(true);
    try {
      const inv = await setInvoice(selectedVisible.id, cents, invStatus, invRef.trim(), {
        vatPercent: invVatPercent,
        customerEmail: invEmail.trim(),
        invoiceNote: invNote.trim(),
        dueDate: invDueDate,
      });
      setTrips((p) => p.map((tt) => (tt.id === selectedVisible.id ? { ...tt, invoice: inv } : tt)));
      setNotice(t('saveInv'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const setInvoiceQuick = async (status: InvoiceStatus) => {
    if (!selectedVisible?.invoice) return;
    setBusy(true);
    try {
      const inv = await setInvoice(
        selectedVisible.id,
        selectedVisible.invoice.amountCents,
        status,
        selectedVisible.invoice.reference,
        {
          vatPercent: selectedVisible.invoice.vatPercent ?? 21,
          customerEmail: selectedVisible.invoice.customerEmail || invEmail.trim(),
          invoiceNote: selectedVisible.invoice.invoiceNote || invNote.trim(),
          dueDate: selectedVisible.invoice.dueDate || invDueDate,
        }
      );
      setInvStatus(status);
      setTrips((p) => p.map((tt) => (tt.id === selectedVisible.id ? { ...tt, invoice: inv } : tt)));
      setNotice(invoiceLabel[status]);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const exportAccountingCsv = () => {
    const header = [
      'Ritnummer',
      'Ritcode',
      'Datum',
      'Chauffeur',
      'Kenteken',
      'Opdrachtgever',
      'Factuurnummer',
      'Status',
      'Excl_BTW_EUR',
      'BTW_pct',
      'Incl_BTW_EUR',
      'Klant_Email',
      'Vervaldatum',
    ].join(';');
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((tr) => {
      const excl = tr.invoice ? tr.invoice.amountCents / 100 : 0;
      const vat = tr.invoice ? tr.invoice.vatPercent ?? 21 : 21;
      const incl = excl * (1 + vat / 100);
      return [
        tr.tripNumber,
        esc(tr.tripCode),
        tr.tripDate,
        esc(tr.assignedDriver || tr.driver),
        esc(tr.plate),
        esc(tr.client),
        esc(tr.invoice?.reference || ''),
        esc(tr.invoice?.status || 'geen'),
        tr.invoice ? excl.toFixed(2).replace('.', ',') : '',
        tr.invoice ? vat : '',
        tr.invoice ? incl.toFixed(2).replace('.', ',') : '',
        esc(tr.invoice?.customerEmail || ''),
        tr.invoice?.dueDate || '',
      ].join(';');
    });
    const csv = '\ufeff' + [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `azexpress-facturen-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const addCommentHandler = async () => {
    if (!selectedVisible || !session) return;
    setFormError('');
    setBusy(true);
    try {
      const c = await addComment(selectedVisible.id, commentText.trim(), session.name);
      setTrips((p) =>
        p.map((tt) => (tt.id === selectedVisible.id ? { ...tt, comments: [...tt.comments, c] } : tt))
      );
      setCommentText('');
      setNotice(t('addComment'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const sendLocation = async (
    lat: number,
    lng: number,
    authorName: string,
    speedKmh?: number,
    accuracyMeters?: number
  ) => {
    try {
      await shareDriverLocation({
        driverName: authorName,
        latitude: lat,
        longitude: lng,
        accuracyMeters: accuracyMeters ?? null,
        speedKmh: speedKmh ?? null,
        activeTripId: activeTripIdRef.current,
      });
    } catch (e) {
      setFormError(errMessage(e));
    }
  };

  const saveSignature = async () => {
    if (!selectedVisible || !session) return;
    if (!sigCustomer.trim()) {
      setFormError(t('signatureName'));
      return;
    }
    if (!sigStrokeRef.current) {
      setFormError(t('signatureEmpty'));
      return;
    }
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    setSigSaving(true);
    setFormError('');
    try {
      let gps: { latitude: number | null; longitude: number | null; accuracyMeters: number | null } = {
        latitude: null,
        longitude: null,
        accuracyMeters: null,
      };
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          if (!('geolocation' in navigator)) {
            reject(new Error('no geolocation'));
            return;
          }
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0,
          });
        });
        gps = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
        };
      } catch {
        // Save signature without GPS if unavailable
      }
      let dataUrl = canvas.toDataURL('image/png');
      if (dataUrl.length > 118000) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.75);
      }
      const sig = await addSignature(selectedVisible.id, {
        customerName: sigCustomer.trim(),
        note: sigNote.trim(),
        latitude: gps.latitude,
        longitude: gps.longitude,
        accuracyMeters: gps.accuracyMeters,
        imageDataUrl: dataUrl,
        authorName: session.name,
      });
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id ? { ...tt, signatures: [...(tt.signatures ?? []), sig] } : tt
        )
      );
      setSigCustomer('');
      setSigNote('');
      setSigHasStroke(false);
      sigStrokeRef.current = false;
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      setNotice(t('signatureSaved'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setSigSaving(false);
    }
  };

  const removeSignature = async (id: string) => {
    if (!selectedVisible) return;
    try {
      await deleteSignature(selectedVisible.id, id);
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id
            ? { ...tt, signatures: (tt.signatures ?? []).filter((s) => s.id !== id) }
            : tt
        )
      );
    } catch (e) {
      setFormError(errMessage(e));
    }
  };

  const confirmPlate = async () => {
    if (!selectedVisible || !session) return;
    const plate = (confirmPlateInput.trim() || selectedVisible.plate).toUpperCase();
    if (!plate) return;
    setBusy(true);
    setFormError('');
    try {
      const confirmedAt = await confirmTripPlate(selectedVisible.id, plate, session.name);
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id
            ? {
                ...tt,
                plate,
                plateConfirmed: true,
                plateConfirmedBy: session.name,
                plateConfirmedAt: confirmedAt,
              }
            : tt
        )
      );
      setHints(await fetchFleetHints(isEmployer));
      setNotice(`${t('plateConfirm')}: ${plate}.`);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const openStartTrip = (trip: Trip) => {
    setStartPlate(trip.plate ?? '');
    setStartClient(trip.client ?? '');
    setStartContactName(trip.contactName ?? '');
    setStartContactPhone(trip.contactPhone ?? '');
    setStartError('');
    setShowStartTrip(trip.id);
  };

  const addDriverPlate = async (plateValue?: string) => {
    const value = (plateValue ?? driverPlateInput).trim().toUpperCase();
    if (!value) {
      setStartError(t('plate'));
      return;
    }
    setBusy(true);
    setStartError('');
    try {
      await ensurePlateExists(value);
      setHints(await fetchFleetHints(isEmployer));
      setStartPlate(value);
      setDriverPlateInput('');
      setNotice(`${value} — ${t('addPlateBtn')}.`);
    } catch (e) {
      setStartError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const startLocationSharing = (authorName: string, silent = false) => {
    if (watchIdRef.current !== null) return true;
    if (!('geolocation' in navigator)) {
      setSharingError(t('autoShareDenied'));
      return false;
    }
    setSharingError('');
    setFormError('');
    sharingNameRef.current = authorName;
    lastSentRef.current = 0;
    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        lastPosRef.current = { lat, lng };
        const accuracy = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null;
        setGpsAccuracy(accuracy);
        if (accuracy !== null && accuracy > 100) {
          setGpsSkipped(true);
          return;
        }
        setGpsSkipped(false);
        const speedKmh =
          typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6 * 10) / 10
            : undefined;
        if (Date.now() - lastSentRef.current < 15000 && lastSentRef.current !== 0) return;
        lastSentRef.current = Date.now();
        await sendLocation(lat, lng, sharingNameRef.current, speedKmh, accuracy ?? undefined);
      },
      (err) => {
        if (err && (err as GeolocationPositionError).code === 1) {
          setSharingError(t('gpsRequiredGateDesc'));
          stopLocationSharing();
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
    watchIdRef.current = watchId;
    setIsSharingLocation(true);
    if (!silent) setNotice(t('sharingOn'));
    return true;
  };

  const doStartTrip = async () => {
    if (!showStartTrip || !session) return;
    setBusy(true);
    setStartError('');
    try {
      const plate = startPlate.trim().toUpperCase();
      const client = startClient.trim();
      const contactName = startContactName.trim();
      const contactPhone = startContactPhone.trim();
      const res = await startTripDoc(showStartTrip, {
        plate,
        client,
        contactName,
        contactPhone,
        authorName: session.name,
      });
      setTrips((p) =>
        p.map((tt) =>
          tt.id === showStartTrip
            ? {
                ...tt,
                plate,
                plateConfirmed: true,
                plateConfirmedBy: session.name,
                plateConfirmedAt: res.plateConfirmedAt,
                client,
                contactName,
                contactPhone,
                startedAt: res.startedAt,
                pausedAt: res.pausedAt,
                pausedBy: res.pausedBy,
                pausedTotalMs: res.pausedTotalMs,
              }
            : tt
        )
      );
      setHints(await fetchFleetHints(isEmployer));
      setSelectedId(showStartTrip);
      activeTripIdRef.current = showStartTrip;
      setShowStartTrip(null);
      setNotice(t('tripStarted'));
      document.getElementById('trip-detail')?.scrollIntoView();
      startLocationSharing(session.name, true);
    } catch (e) {
      setStartError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const quickStartTrip = async (trip: Trip) => {
    if (!session) return;
    if (!trip.plate.trim()) {
      openStartTrip(trip);
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const res = await startTripDoc(trip.id, {
        plate: trip.plate,
        client: trip.client,
        contactName: trip.contactName,
        contactPhone: trip.contactPhone,
        authorName: session.name,
      });
      setTrips((p) =>
        p.map((tt) =>
          tt.id === trip.id
            ? {
                ...tt,
                plateConfirmed: true,
                plateConfirmedBy: session.name,
                plateConfirmedAt: res.plateConfirmedAt || tt.plateConfirmedAt,
                startedAt: res.startedAt,
                pausedAt: res.pausedAt,
                pausedBy: res.pausedBy,
                pausedTotalMs: res.pausedTotalMs,
              }
            : tt
        )
      );
      activeTripIdRef.current = trip.id;
      setNotice(t('tripStarted'));
      startLocationSharing(session.name, true);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const togglePaused = async (trip?: Trip) => {
    const target = trip ?? selectedVisible;
    if (!target || !session) return;
    setBusy(true);
    setFormError('');
    try {
      const nextPaused = !target.pausedAt;
      const res = await setTripPaused(target.id, nextPaused);
      setTrips((p) => p.map((tt) => (tt.id === target.id ? { ...tt, ...res } : tt)));
      setNotice(
        nextPaused
          ? `Rit ${target.tripNumber} — ${t('tripPausedBadge')}.`
          : `Rit ${target.tripNumber} — ${t('tripStartedBadge')}.`
      );
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const activateDriverGps = async () => {
    if (!session) return;
    setBusy(true);
    setSharingError('');
    try {
      const pos = await requestInitialGpsPosition();
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null;
      const speedKmh =
        typeof pos.coords.speed === 'number' && pos.coords.speed >= 0
          ? Math.round(pos.coords.speed * 3.6 * 10) / 10
          : undefined;
      lastPosRef.current = { lat, lng };
      setGpsAccuracy(accuracy);
      setGpsSkipped(accuracy !== null && accuracy > 100);
      if (startLocationSharing(session.name, true)) {
        writeSavedDriverSession(session.name, session.token);
        if (accuracy === null || accuracy <= 100) {
          lastSentRef.current = Date.now();
          void sendLocation(lat, lng, session.name, speedKmh, accuracy ?? undefined);
        }
        setNotice(t('sharingOn'));
      }
    } catch (gpsErr) {
      const msg =
        gpsErr instanceof Error && gpsErr.message === 'GPS_UNSUPPORTED'
          ? t('gpsUnsupportedLogin')
          : t('gpsRequiredGateDesc');
      setSharingError(msg);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const saveLastOnClose = () => {
      const pos = lastPosRef.current;
      const name = sharingNameRef.current;
      if (pos && name) {
        void shareDriverLocation({
          driverName: name,
          latitude: pos.lat,
          longitude: pos.lng,
          accuracyMeters: null,
          speedKmh: null,
          activeTripId: activeTripIdRef.current,
        }).catch(() => {});
      }
    };
    window.addEventListener('pagehide', saveLastOnClose);
    window.addEventListener('beforeunload', saveLastOnClose);
    return () => {
      window.removeEventListener('pagehide', saveLastOnClose);
      window.removeEventListener('beforeunload', saveLastOnClose);
    };
  }, []);

  const addManagedDriverHandler = async () => {
    if (!manageName.trim()) return;
    setBusy(true);
    setFormError('');
    try {
      await addManagedDriver(manageName.trim(), managePhone.trim(), manageDriverPlate.trim());
      const h = await fetchFleetHints(isEmployer);
      setHints(h);
      setDriverLocations(await listDriverOverview(h.drivers));
      setNotice(`${manageName.trim()} — ${t('addDriverH')}`);
      setManageName('');
      setManagePhone('');
      setManageDriverPlate('');
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const removeManagedDriverHandler = async (name: string) => {
    setBusy(true);
    setFormError('');
    try {
      await deleteManagedDriver(name);
      setConfirmDeleteDriver(null);
      await load(session);
      setNotice(`${name} — ${t('delete')}.`);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const saveRenameDriverHandler = async () => {
    if (!editingDriver) return;
    const newName = renameName.trim();
    if (!newName) {
      setFormError(t('newName'));
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const updatedTrips = await renameManagedDriver(
        editingDriver,
        newName,
        renamePhone.trim(),
        renamePlate.trim()
      );
      const prevOld = editingDriver;
      setEditingDriver(null);
      setRenameName('');
      setRenamePhone('');
      setRenamePlate('');
      await load(session);
      setNotice(`${prevOld} → ${newName} (${updatedTrips} ${t('tripsE').toLowerCase()}).`);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const addManagedPlateHandler = async () => {
    if (!managePlate.trim()) return;
    setBusy(true);
    setFormError('');
    try {
      const p = managePlate.trim().toUpperCase();
      await ensurePlateExists(p);
      setHints(await fetchFleetHints(isEmployer));
      setNotice(`${p} — ${t('addPlateH')}`);
      setManagePlate('');
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const removeManagedPlateHandler = async (plate: string) => {
    setBusy(true);
    setFormError('');
    try {
      await deletePlate(plate);
      setHints(await fetchFleetHints(isEmployer));
      setNotice(plate);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const addManagedClientHandler = async () => {
    if (!manageClient.trim()) return;
    setBusy(true);
    setFormError('');
    try {
      const c = manageClient.trim();
      await ensureClientExists(c);
      setHints(await fetchFleetHints(isEmployer));
      setNotice(`${c} — ${t('addClientH')}`);
      setManageClient('');
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const saveClientPortalAccess = async (clientName: string, generateCode: boolean) => {
    setBusy(true);
    setFormError('');
    try {
      const res = await setClientAccessCode({
        name: clientName,
        email: portalClientEmail.trim(),
        accessCode: generateCode ? undefined : portalClientCode.trim(),
        generateCode,
      });
      setHints(await fetchFleetHints(isEmployer));
      if (res.plainAccessCode) {
        setLastIssuedPortalCode({ client: res.name, code: res.plainAccessCode });
      }
      setPortalClientTarget(null);
      setPortalClientCode('');
      setNotice(
        res.plainAccessCode
          ? `Toegangscode opgeslagen voor ${res.name}: ${res.plainAccessCode}`
          : `Klantgegevens opgeslagen voor ${res.name}.`
      );
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const removeManagedClientHandler = async (name: string) => {
    setBusy(true);
    setFormError('');
    try {
      await deleteClient(name);
      setConfirmDeleteClient(null);
      setHints(await fetchFleetHints(isEmployer));
      setNotice(`${name} — ${t('delete')}.`);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!session || !isEmployer) return;
    setBusy(true);
    setFormError('');
    try {
      await seedSampleData();
      await load(session);
      setNotice(t('demoLoaded'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file || !selectedVisible || !session) return;
    if (file.size > 8 * 1024 * 1024) {
      setFormError('Bestand > 8 MB');
      return;
    }
    setUploading(true);
    setFormError('');
    try {
      const docItem = await addTripDocument(selectedVisible.id, file, session.name);
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id ? { ...tt, documents: [...tt.documents, docItem] } : tt
        )
      );
      setNotice(t('docs'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const removeDoc = async (id: string) => {
    if (!selectedVisible) return;
    try {
      await deleteTripDocument(selectedVisible.id, id);
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id
            ? { ...tt, documents: tt.documents.filter((d) => d.id !== id) }
            : tt
        )
      );
      setNotice(t('docs'));
    } catch (e) {
      setFormError(errMessage(e));
    }
  };

  const removeStopHandler = async (id: string) => {
    if (!selectedVisible) return;
    try {
      await deleteStop(selectedVisible.id, id);
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id ? { ...tt, stops: tt.stops.filter((s) => s.id !== id) } : tt
        )
      );
    } catch (e) {
      setFormError(errMessage(e));
    }
  };

  const removeFineHandler = async (id: string) => {
    if (!selectedVisible) return;
    try {
      await deleteFine(selectedVisible.id, id);
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id ? { ...tt, fines: tt.fines.filter((f) => f.id !== id) } : tt
        )
      );
    } catch (e) {
      setFormError(errMessage(e));
    }
  };

  const removeCommentHandler = async (id: string) => {
    if (!selectedVisible) return;
    try {
      await deleteComment(selectedVisible.id, id);
      setTrips((p) =>
        p.map((tt) =>
          tt.id === selectedVisible.id
            ? { ...tt, comments: tt.comments.filter((c) => c.id !== id) }
            : tt
        )
      );
    } catch (e) {
      setFormError(errMessage(e));
    }
  };

  const doDeleteTrip = async () => {
    if (!selectedVisible) return;
    setBusy(true);
    try {
      await deleteTrip(selectedVisible.id);
      setTrips((p) => p.filter((tt) => tt.id !== selectedVisible.id));
      setSelectedId(null);
      setConfirmDelete(false);
      setNotice(t('delete'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const changeTripDate = async (tripId: string, tripDate: string) => {
    if (!session || !tripDate) return;
    setBusy(true);
    setFormError('');
    try {
      await updateTripDate(tripId, tripDate);
      setTrips((p) => p.map((tt) => (tt.id === tripId ? { ...tt, tripDate } : tt)));
      setNotice(`${t('date')}: ${fmtDate(tripDate)}`);
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const openNew = () => {
    const today = new Date().toISOString().slice(0, 10);
    setNewDriver(isDriver && session ? session.name : '');
    setNewPlate(
      isDriver && session
        ? hints.drivers.find((d) => normName(d.name) === normName(session.name))?.plate ?? ''
        : ''
    );
    setNewClient('');
    setNewContactName('');
    setNewContactPhone('');
    setNewDate(today);
    setNewCargo('');
    setNewLoadingAddress('');
    setNewLoadingDate(today);
    setNewLoadingTime('');
    setNewUnloadingAddress('');
    setNewUnloadingDate(today);
    setNewUnloadingTime('');
    void fetchNextTripNumber()
      .then((n) => setServerNextTripNumber(n))
      .catch(() => undefined);
    setShowNew(true);
  };

  const openNewForPerson = (person: string) => {
    const today = new Date().toISOString().slice(0, 10);
    setNewDriver(person);
    setNewPlate(hints.drivers.find((d) => normName(d.name) === normName(person))?.plate ?? '');
    setNewClient('');
    setNewContactName('');
    setNewContactPhone('');
    setNewDate(today);
    setNewCargo('');
    setNewLoadingAddress('');
    setNewLoadingDate(today);
    setNewLoadingTime('');
    setNewUnloadingAddress('');
    setNewUnloadingDate(today);
    setNewUnloadingTime('');
    void fetchNextTripNumber()
      .then((n) => setServerNextTripNumber(n))
      .catch(() => undefined);
    setShowNew(true);
  };

  const addFineForPersonTrip = async (tripId: string) => {
    const cents = euroToCents(personFineAmount);
    if (cents === null) {
      setFormError(t('amount'));
      return;
    }
    if (!personFineDesc.trim()) {
      setFormError(t('fineDesc'));
      return;
    }
    setFormError('');
    setBusy(true);
    try {
      const f = await addFine(tripId, personFineDesc.trim(), cents, personFineDate);
      setTrips((p) => p.map((tt) => (tt.id === tripId ? { ...tt, fines: [...tt.fines, f] } : tt)));
      setPersonFineDesc('');
      setPersonFineAmount('');
      setPersonFineDate('');
      setFineTripId(null);
      setNotice(t('addFine'));
    } catch (e) {
      setFormError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const langSelect = (
    <div className="flex w-full items-center gap-2 sm:w-auto">
      <span className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-zinc-200">
        <Languages size={18} />
        {t('lang')}
      </span>
      <div className="w-full sm:w-auto sm:min-w-[170px]">
        <Dropdown
          value={lang}
          options={LANGS.map((l) => ({ value: l.code, label: l.label }))}
          onChange={(v) => setLang(v as Lang)}
          ariaLabel={t('lang')}
          buttonClassName="min-h-[44px] w-full rounded-xl border border-white/40 bg-white px-3 py-2.5 text-base font-bold text-black"
        />
      </div>
    </div>
  );

  const driverNamesForLogin = hints.drivers.length > 0 ? hints.drivers.map((d) => d.name) : cachedNames;

  return (
    <MapsWrapper lang={lang}>
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="min-h-screen overflow-x-clip bg-[var(--paper)] text-[var(--ink)]"
      >
        {mapsQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        <header className="no-print bg-[var(--dark)] text-white">
          <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <AzexpressLogo />
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                  AZexpress Transport
                </p>
                <p className="text-sm text-zinc-300">{t('headerSub')}</p>
              </div>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              {langSelect}
              <PWAInstallButton t={t} />
              {session && (
                <>
                  {isDriver && isSharingLocation && (
                    <span
                      className="badge-pulse-active pulse-emerald inline-flex items-center justify-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-extrabold text-emerald-200"
                      title={t('gpsActiveBadge')}
                    >
                      <span className="status-dot-pulse bg-emerald-400" aria-hidden="true" />
                      {t('gpsActiveBadge')}
                    </span>
                  )}
                  {headerActiveTrip &&
                    (isEmployer ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(headerActiveTrip.id);
                          setEmployerPanel('trips', true);
                          document.getElementById('trip-detail')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="badge-pulse-active pulse-sky inline-flex items-center justify-center gap-2 rounded-full border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-extrabold text-sky-200 transition hover:bg-sky-500/25"
                      >
                        <span className="status-dot-pulse bg-sky-400" aria-hidden="true" />
                        {activeOngoingTripsCount}{' '}
                        {activeOngoingTripsCount === 1 ? 'rit actief' : 'ritten actief'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (isDriver) {
                            setSelectedId(headerActiveTrip.id);
                            document.getElementById('trip-detail')?.scrollIntoView({ behavior: 'smooth' });
                          }
                        }}
                        className={`badge-pulse-active inline-flex items-center justify-center gap-2 rounded-full border px-3 py-1.5 text-xs font-extrabold transition ${
                          headerActiveTrip.pausedAt
                            ? 'pulse-amber border-amber-400/40 bg-amber-500/15 text-amber-200'
                            : headerActiveTrip.startedAt
                              ? 'pulse-sky border-sky-400/40 bg-sky-500/15 text-sky-200'
                              : 'pulse-indigo border-indigo-400/40 bg-indigo-500/15 text-indigo-200'
                        }`}
                      >
                        <span
                          className={`status-dot-pulse ${
                            headerActiveTrip.pausedAt
                              ? 'bg-amber-400'
                              : headerActiveTrip.startedAt
                                ? 'bg-sky-400'
                                : 'bg-indigo-400'
                          }`}
                          aria-hidden="true"
                        />
                        Rit {headerActiveTrip.tripNumber} ·{' '}
                        {headerActiveTrip.pausedAt
                          ? t('tripPausedBadge')
                          : headerActiveTrip.startedAt
                            ? t('tripStartedBadge')
                            : t('tripLoadedBadge')}
                      </button>
                    ))}
                  <span className="rounded-full bg-white/10 px-3 py-2 text-center text-sm font-bold">
                    {isEmployer
                      ? t('employer')
                      : isCustomer
                        ? `${t('customerPortalTitle')} · ${session.name}`
                        : `${t('driver')} · ${session.name}`}
                  </span>
                  <button
                    className="btn btn-ghost !border-white/30 !text-white w-full sm:w-auto"
                    onClick={logout}
                  >
                    {t('logout')}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="flex h-1">
            <span className="flex-1 bg-[#0090d8]" />
            <span className="flex-1 bg-[#e30613]" />
            <span className="flex-1 bg-[#009a44]" />
          </div>
        </header>

        <main className="no-print mx-auto max-w-[1400px] px-4 pb-16 sm:px-6">
          {restoringSession ? (
            <p className="mx-auto max-w-[900px] pt-8 text-[var(--muted)]">{t('loading')}</p>
          ) : !session ? (
            <section aria-label={t('login')} className="mx-auto max-w-[1160px] pt-8">
              <h1 className="text-[clamp(2rem,5vw,3.2rem)] font-black leading-none tracking-tight">
                {t('login')}
              </h1>
              <p className="mt-2 max-w-[620px] text-[15px] text-[var(--muted)]">{t('loginDesc')}</p>

              <div className="mt-6 grid gap-4 md:grid-cols-3">
                <div className="card p-5">
                  <h2 className="text-xl font-black">{t('driver')}</h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">{t('driverDesc')}</p>
                  <div className="mt-4 space-y-3">
                    <div>
                      <span className="label">{t('name')}</span>
                      <NameAutocomplete
                        value={loginName}
                        onChange={setLoginName}
                        names={driverNamesForLogin}
                        placeholder={t('name')}
                        ariaLabel={t('name')}
                        hint={t('typeToFindName')}
                        emptyText={t('noNameFound')}
                        onSubmit={loginAsDriver}
                      />
                    </div>
                    <button
                      className="btn btn-primary w-full"
                      onClick={loginAsDriver}
                      disabled={loginBusy || !loginName.trim()}
                    >
                      <MapPin size={17} /> {loginBusy ? t('gpsChecking') : t('continueDriver')}
                    </button>
                  </div>
                </div>

                <div className="card p-5">
                  <h2 className="text-xl font-black">{t('employer')}</h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">{t('employerDesc')}</p>
                  <div className="mt-4 space-y-3">
                    <label className="block">
                      <span className="label">
                        {employerConfigured ? t('employerPasswordLabel') : t('employerSetupLabel')}
                      </span>
                      <input
                        className="field"
                        type="password"
                        value={employerPassword}
                        onChange={(e) => {
                          setEmployerPassword(e.target.value);
                          if (employerDeniedShown) setEmployerDeniedShown(false);
                          if (loginError) setLoginError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') loginAsEmployer();
                        }}
                        placeholder={employerConfigured ? t('employerPasswordLabel') : t('employerSetupLabel')}
                        autoComplete="current-password"
                      />
                    </label>
                    <button
                      className="btn btn-dark w-full"
                      onClick={loginAsEmployer}
                      disabled={loginBusy || (employerConfigured ? !employerPassword : employerPassword.length < 6)}
                      aria-live="polite"
                    >
                      <Lock size={17} />{' '}
                      {loginBusy
                        ? t('loading')
                        : employerConfigured
                          ? t('continueEmployer')
                          : t('employerSetupBtn')}
                    </button>
                  </div>
                  {employerDeniedShown && (
                    <p
                      role="alert"
                      className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-[var(--danger)]"
                    >
                      <strong>{t('employerDeniedTitle')}.</strong> {t('employerDenied')}
                    </p>
                  )}
                  {!employerConfigured ? (
                    <p className="mt-3 flex gap-2 text-sm text-[var(--muted)]">
                      <Lock size={16} className="mt-0.5 shrink-0" />
                      <span>{t('employerSetupNote')}</span>
                    </p>
                  ) : (
                    <>
                      <p className="mt-3 flex gap-2 text-sm text-[var(--muted)]">
                        <Lock size={16} className="mt-0.5 shrink-0" />
                        <span>{t('employerGateNote')}</span>
                      </p>
                      <p className="mt-2 flex gap-2 text-sm text-[var(--muted)]">
                        <Lock size={16} className="mt-0.5 shrink-0" />
                        <span>{t('employerNote')}</span>
                      </p>
                    </>
                  )}
                </div>

                <div className="card p-5">
                  <h2 className="flex items-center gap-2 text-xl font-black">
                    <Building2 size={20} className="text-[#0090d8]" />
                    {t('customerPortalTitle')}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">{t('customerPortalDesc')}</p>
                  <div className="mt-4 space-y-3">
                    <div>
                      <span className="label">{t('client')}</span>
                      <NameAutocomplete
                        value={customerClientName}
                        onChange={setCustomerClientName}
                        names={clientLoginNames}
                        placeholder={t('clientPh')}
                        ariaLabel={t('client')}
                        hint={t('typeToFind')}
                        emptyText={t('noMatch')}
                      />
                    </div>
                    <label className="block">
                      <span className="label">{t('customerAccessCode')}</span>
                      <input
                        className="field"
                        type="password"
                        value={customerAccessCode}
                        onChange={(e) => {
                          setCustomerAccessCode(e.target.value);
                          if (loginError) setLoginError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') loginAsCustomer();
                        }}
                        placeholder={t('customerAccessCode')}
                        autoComplete="current-password"
                      />
                    </label>
                    <button
                      className="btn btn-primary w-full"
                      onClick={loginAsCustomer}
                      disabled={loginBusy || !customerClientName.trim() || !customerAccessCode.trim()}
                    >
                      <Building2 size={17} /> {loginBusy ? t('loading') : t('continueCustomer')}
                    </button>
                  </div>
                </div>
              </div>

              {loginError && !employerDeniedShown && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--danger)]"
                >
                  {loginError}
                </p>
              )}
              {loadError && <p className="mt-3 text-sm text-[var(--danger)]">{loadError}</p>}
            </section>
          ) : isDriver && !isSharingLocation ? (
            <section aria-label={t('gpsRequiredTitle')} className="mx-auto max-w-[680px] pt-8">
              <div className="card border-red-200 bg-white p-6">
                <div className="flex items-start gap-3">
                  <MapPin size={24} className="mt-1 shrink-0 text-[var(--danger)]" />
                  <div>
                    <h1 className="text-2xl font-black">{t('gpsRequiredTitle')}</h1>
                    <p role="alert" className="mt-2 text-sm text-[var(--muted)]">
                      {sharingError || t('gpsRequiredGateDesc')}
                    </p>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  <button className="btn btn-primary" onClick={activateDriverGps} disabled={busy}>
                    <MapPin size={17} /> {busy ? t('gpsChecking') : t('gpsActivateBtn')}
                  </button>
                  <button className="btn btn-ghost" onClick={logout}>
                    {t('logout')}
                  </button>
                </div>
              </div>
            </section>
          ) : pushMandatoryGate ? (
            <section aria-label={t('pushRequiredTitle')} className="mx-auto max-w-[680px] pt-8">
              <div className="card border-amber-300 bg-white p-6">
                <div className="flex items-start gap-3">
                  <Bell size={24} className="mt-1 shrink-0 text-[var(--accent)]" />
                  <div>
                    <h1 className="text-2xl font-black">{t('pushRequiredTitle')}</h1>
                    <p className="mt-2 text-sm text-[var(--muted)]">{t('pushRequiredDesc')}</p>
                    {pushPermission === 'denied' && (
                      <p
                        role="alert"
                        className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-950"
                      >
                        {t('pushDeniedNote')}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  <button className="btn btn-primary" onClick={enableDriverPush} disabled={pushBusy}>
                    <Bell size={17} /> {pushBusy ? t('pushEnabling') : t('pushEnableBtn')}
                  </button>
                  <button className="btn btn-ghost" onClick={logout}>
                    {t('logout')}
                  </button>
                </div>
              </div>
            </section>
          ) : isCustomer ? (
            <div className="pt-6">
              <CustomerPortal
                clientName={session.name}
                trips={visibleTrips}
                trackingVersion={trackingVersion}
                t={t}
                fmtDate={fmtDate}
                fmtDateTime={fmtDateTime}
                timeAgo={timeAgo}
                onRefreshTrips={() => load(session)}
              />
            </div>
          ) : (
            <>
              {isEmployer && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-ghost !px-3 !py-1.5 text-xs"
                      onClick={() => setAllEmployerPanels(true)}
                    >
                      <ChevronDown size={15} /> {t('expandAll')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost !px-3 !py-1.5 text-xs"
                      onClick={() => setAllEmployerPanels(false)}
                    >
                      <ChevronDown size={15} className="rotate-180" /> {t('collapseAll')}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost !px-3 !py-1.5 text-xs"
                    onClick={exportAccountingCsv}
                  >
                    <Download size={15} /> {t('invoiceExportCsv')}
                  </button>
                </div>
              )}

              {isEmployer && (
                <section aria-label={t('locationsH')} className="card mt-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="flex flex-wrap items-center gap-2 text-xl font-black">
                        {t('locationsH')}
                        <span className="badge-pulse-active pulse-emerald inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                          <span className="status-dot-pulse bg-emerald-600" aria-hidden="true" />
                          {t('locationsLive')}
                        </span>
                      </h2>
                      <span className="pill pill-none">{driverLocationsWithTrip.length}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {employerPanels.locations && (
                        <>
                          <button className="btn btn-ghost" onClick={() => load(session)}>
                            {t('locationsRefreshNow')}
                          </button>
                          <button
                            className="btn btn-ghost"
                            onClick={() => setLiveRefresh((v) => !v)}
                            aria-pressed={liveRefresh}
                          >
                            {liveRefresh ? t('locationsAutoOn') : t('locationsAutoOff')}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setEmployerPanel('locations', !employerPanels.locations)}
                        aria-expanded={employerPanels.locations}
                      >
                        <ChevronDown
                          size={17}
                          className={`transition-transform ${employerPanels.locations ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </div>
                  </div>
                  {employerPanels.locations && (
                    <div className="mt-3">
                      <p className="text-sm text-[var(--muted)]">{t('locationsDesc')}</p>
                      <p className="mt-1 text-sm font-medium">{t('singleDriverNote')}</p>
                      <p className="mt-1 text-sm text-[var(--muted)]">{t('locationsMapNote')}</p>
                      <div className="mt-2 rounded-xl bg-[#eef6fb] px-3 py-2 text-sm">
                        <p className="font-extrabold">{t('precisionH')}</p>
                        <p className="mt-1 text-[var(--muted)]">{t('precisionText')}</p>
                      </div>
                      {lastRefreshAt && (
                        <p className="mt-1 text-sm text-[var(--muted)]">
                          {t('locationsUpdated')}: {fmtDateTime(lastRefreshAt.toISOString())}
                        </p>
                      )}
                      <LiveLocationsMap
                        t={t}
                        fmtDateTime={fmtDateTime}
                        timeAgo={timeAgo}
                        locations={driverLocationsWithTrip}
                        onSelectTrip={(tripId) => {
                          setSelectedId(tripId);
                          setShowCompletedOverview(false);
                        }}
                        onNewTrip={(name) => openNewForPerson(name)}
                      />
                    </div>
                  )}
                </section>
              )}

              <div className="flex flex-wrap items-end justify-between gap-3 pt-6">
                <div>
                  <h1 className="text-[clamp(2rem,5vw,3.2rem)] font-black leading-none tracking-tight">
                    {isEmployer ? t('tripsE') : t('tripsD')}
                  </h1>
                  <p className="mt-2 max-w-[620px] text-[15px] text-[var(--muted)]">
                    {isEmployer ? t('descE') : t('descD')}
                  </p>
                  {openToDo > 0 && (
                    <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900">
                      <TriangleAlert size={16} /> {t('openTodo')} {openToDo}
                    </p>
                  )}
                  {isDriver && (
                    <>
                      <p className="badge-pulse-active pulse-emerald mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900">
                        <span className="status-dot-pulse bg-emerald-600" aria-hidden="true" />
                        <MapPin size={16} className="shrink-0" />
                        <span>
                          {t('locForDriver')} {t('gpsAutoSavedNote')}
                        </span>
                      </p>
                      {gpsAccuracy !== null && (
                        <p className="mt-2 text-sm font-medium">
                          {t('accuracyLabel')}: ± {gpsAccuracy} m{gpsSkipped ? ` · ${t('accuracyWaiting')}` : ''}
                        </p>
                      )}
                      {gpsAccuracy !== null && gpsAccuracy > 100 && (
                        <p className="mt-1 text-sm font-bold text-amber-900">{t('signatureGpsWaiting')}</p>
                      )}

                      {pushSupported ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {pushPermission === 'granted' && pushSubscribed ? (
                            <button
                              type="button"
                              className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-sm font-bold text-emerald-950 transition hover:bg-emerald-100"
                              onClick={handleTestPush}
                              disabled={pushBusy}
                            >
                              <Bell size={16} className="shrink-0" />{' '}
                              {pushBusy ? t('pushEnabling') : t('pushButtonOn')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-sm font-bold text-amber-950 transition hover:bg-amber-100"
                              onClick={enableDriverPush}
                              disabled={pushBusy}
                            >
                              <Bell size={16} className="shrink-0" />{' '}
                              {pushBusy ? t('pushEnabling') : t('pushButtonOff')}
                            </button>
                          )}
                        </div>
                      ) : /iphone|ipad|ipod/i.test(navigator.userAgent) ? (
                        <p className="mt-2 rounded-xl bg-[#eef6fb] px-3 py-2 text-sm text-[var(--muted)]">
                          {t('pushIOSNote')}
                        </p>
                      ) : null}
                    </>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {isEmployer && (
                    <div className="card px-4 py-3">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
                        {t('openTotal')}
                      </p>
                      <p className="mono text-2xl font-semibold text-[var(--accent-dark)]">
                        {fmtMoney(openTotal)}
                      </p>
                    </div>
                  )}
                  <button className="btn btn-primary self-center" onClick={openNew}>
                    <Plus size={18} /> {t('newTrip')} {nextTripNumber}
                  </button>
                </div>
              </div>

              {isDriver && openTripForDriver && (
                <section aria-label={t('openTripNotice')} className="card mt-5 border-amber-300 bg-amber-50 p-5">
                  <h2 className="text-xl font-black">
                    {t('openTripNotice')}: Rit {openTripForDriver.tripNumber}{' '}
                    {openTripForDriver.tripCode ? `(${openTripForDriver.tripCode}) ` : ''}·{' '}
                    {fmtDate(openTripForDriver.tripDate)}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">{t('openTripDesc')}</p>
                  <p className="mt-2 text-sm">
                    <strong>{t('client')}:</strong> {openTripForDriver.client || t('noClient')} ·{' '}
                    <strong>{t('plate')}:</strong>{' '}
                    <span className="mono uppercase">{openTripForDriver.plate || t('noPlate')}</span> ·{' '}
                    {openTripForDriver.plateConfirmed
                      ? `${t('plateConfirmedBy')} ${openTripForDriver.plateConfirmedBy}`
                      : t('plateWaiting')}{' '}
                    · {t('notStarted')}
                  </p>
                  {(openTripForDriver.cargoDescription ||
                    openTripForDriver.loadingAddress ||
                    openTripForDriver.unloadingAddress) && (
                    <p className="mt-1.5 text-sm text-[var(--ink)]">
                      {openTripForDriver.cargoDescription ? `${openTripForDriver.cargoDescription} · ` : ''}
                      {openTripForDriver.loadingAddress
                        ? `Laden: ${openTripForDriver.loadingAddress}${openTripForDriver.loadingTime ? ` (${openTripForDriver.loadingTime})` : ''}`
                        : ''}
                      {openTripForDriver.loadingAddress && openTripForDriver.unloadingAddress ? ' → ' : ''}
                      {openTripForDriver.unloadingAddress
                        ? `Lossen: ${openTripForDriver.unloadingAddress}${openTripForDriver.unloadingTime ? ` (${openTripForDriver.unloadingTime})` : ''}`
                        : ''}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className="btn btn-primary" onClick={() => openStartTrip(openTripForDriver)}>
                      <Truck size={17} /> {t('prepareStart')}
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => {
                        setSelectedId(openTripForDriver.id);
                        document.getElementById('trip-detail')?.scrollIntoView();
                      }}
                    >
                      {t('chooseTrip')}
                    </button>
                  </div>
                  <div className="mt-4 border-t border-dashed border-[var(--line)] pt-3">
                    <p className="text-sm font-extrabold">{t('addPlateDriverH')}</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">{t('addPlateDriverDesc')}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <input
                        className="field !w-auto min-w-[180px] flex-1 uppercase"
                        value={driverPlateInput}
                        onChange={(e) => setDriverPlateInput(e.target.value)}
                        placeholder={t('plate')}
                        aria-label={t('plate')}
                      />
                      <button
                        className="btn btn-dark"
                        onClick={() => addDriverPlate()}
                        disabled={!driverPlateInput.trim() || busy}
                      >
                        <Plus size={16} /> {t('addPlateBtn')}
                      </button>
                    </div>
                    {hints.plates.length > 0 && (
                      <p className="mt-2 text-sm">
                        <strong>{t('availablePlates')}:</strong>{' '}
                        <span className="mono uppercase">{hints.plates.join(', ')}</span>
                      </p>
                    )}
                  </div>
                </section>
              )}

              {isEmployer && employerSummary && (
                <section aria-label="Factuur- en afhandeloverzicht" className="card mt-5 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-base font-black">Factuur- & afhandeloverzicht</h2>
                    <button
                      type="button"
                      className="btn btn-ghost !px-3 !py-1.5"
                      onClick={() => setEmployerPanel('summary', !employerPanels.summary)}
                      aria-expanded={employerPanels.summary}
                    >
                      <ChevronDown
                        size={16}
                        className={`transition-transform ${employerPanels.summary ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>
                  {employerPanels.summary && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <button
                        className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] px-4 py-3 text-left transition hover:border-[var(--ink)]"
                        onClick={() => {
                          setQTripStatus('te-factureren');
                          setQStatus('alle');
                        }}
                      >
                        <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
                          {t('toInv')}
                        </p>
                        <p className="mono text-2xl font-semibold">{employerSummary.toInvoice}</p>
                        <p className="text-xs text-[var(--muted)]">
                          {t('of')} {employerSummary.completed} {t('done').toLowerCase()}
                        </p>
                      </button>
                      <button
                        className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] px-4 py-3 text-left transition hover:border-[var(--ink)]"
                        onClick={() => {
                          setQStatus('open');
                          setQTripStatus('alle');
                        }}
                      >
                        <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
                          {t('invOpenC')}
                        </p>
                        <p className="mono text-2xl font-semibold">{employerSummary.open}</p>
                        <p className="text-xs text-[var(--muted)]">{t('statusOpen')}</p>
                      </button>
                      <button
                        className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] px-4 py-3 text-left transition hover:border-[var(--ink)]"
                        onClick={() => {
                          setQStatus('verstuurd');
                          setQTripStatus('alle');
                        }}
                      >
                        <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
                          {t('invSentC')}
                        </p>
                        <p className="mono text-2xl font-semibold">{employerSummary.sent}</p>
                        <p className="text-xs text-[var(--muted)]">{t('statusSent')}</p>
                      </button>
                      <button
                        className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] px-4 py-3 text-left transition hover:border-[var(--ink)]"
                        onClick={() => {
                          setQStatus('betaald');
                          setQTripStatus('alle');
                        }}
                      >
                        <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
                          {t('invPaidC')}
                        </p>
                        <p className="mono text-2xl font-semibold">{employerSummary.paid}</p>
                        <p className="text-xs text-[var(--muted)]">{t('statusPaid')}</p>
                      </button>
                    </div>
                  )}
                </section>
              )}

              {isEmployer && (
                <section aria-label={t('liveActivity')} className="card mt-5 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="flex flex-wrap items-center gap-2 text-xl font-black">
                        {t('liveActivity')}
                        <span className="badge-pulse-active pulse-emerald inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                          <span className="status-dot-pulse bg-emerald-600" aria-hidden="true" />
                          {t('locationsLive')}
                        </span>
                        {newActivityIds.length > 0 && (
                          <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-extrabold text-white">
                            {newActivityIds.length} {t('liveActivityNew').toLowerCase()}
                          </span>
                        )}
                      </h2>
                      {employerPanels.activity && (
                        <>
                          <p className="mt-1 text-sm text-[var(--muted)]">{t('liveActivityDesc')}</p>
                          <p className="mt-1 text-sm text-[var(--muted)]">
                            {liveRefresh ? t('locationsAutoOn') : t('locationsAutoOff')}
                            {lastRefreshAt
                              ? ` · ${t('locationsUpdated')}: ${fmtDateTime(lastRefreshAt.toISOString())}`
                              : ''}
                          </p>
                        </>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {employerPanels.activity && (
                        <>
                          {newActivityIds.length > 0 && (
                            <button className="btn btn-ghost" onClick={() => setNewActivityIds([])}>
                              {t('liveActivitySeen')}
                            </button>
                          )}
                          <button className="btn btn-ghost" onClick={() => load(session)}>
                            {t('liveActivityRefresh')}
                          </button>
                          <button
                            className="btn btn-ghost"
                            onClick={() => setLiveRefresh((v) => !v)}
                            aria-pressed={liveRefresh}
                          >
                            {liveRefresh ? t('locationsAutoOn') : t('locationsAutoOff')}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setEmployerPanel('activity', !employerPanels.activity)}
                        aria-expanded={employerPanels.activity}
                      >
                        <ChevronDown
                          size={17}
                          className={`transition-transform ${employerPanels.activity ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </div>
                  </div>
                  {employerPanels.activity &&
                    (activityItems.length === 0 ? (
                      <p className="mt-4 text-sm text-[var(--muted)]">{t('liveActivityNone')}</p>
                    ) : (
                      <ul className="mt-4 space-y-2">
                        {activityItems.map((item) => {
                          const isNew = newActivityIds.includes(item.key);
                          return (
                            <li
                              key={item.key}
                              className={`rounded-xl px-3 py-3 ${
                                isNew ? 'border border-[var(--accent)] bg-[#fff4ec]' : 'bg-[#f7f4ec]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="min-w-0 font-bold">
                                  <span className="mr-2 rounded-full bg-white px-2 py-0.5 text-xs font-extrabold">
                                    {item.kind === 'signature' ? t('liveActivitySig') : t('liveActivityRemark')}
                                  </span>
                                  {isNew && (
                                    <span className="mr-2 rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-extrabold text-white">
                                      {t('liveActivityNew')}
                                    </span>
                                  )}
                                  <span className="[overflow-wrap:anywhere]">{item.title}</span>
                                </p>
                                <span className="text-sm text-[var(--muted)]">{fmtDateTime(item.at)}</span>
                              </div>
                              <p className="mt-1 text-sm [overflow-wrap:anywhere]">{item.subtitle}</p>
                              <p className="mt-1 text-sm text-[var(--muted)]">
                                Rit {item.tripNumber} · {item.driver || t('unassigned')}
                              </p>
                              {item.kind === 'signature' && item.signatureUrl && (
                                <div className="mt-2">
                                  <img
                                    src={item.signatureUrl}
                                    alt={`${t('signatureH')}: ${item.title}`}
                                    className="h-20 w-auto max-w-full rounded-lg border border-[var(--line)] bg-white object-contain"
                                  />
                                </div>
                              )}
                              <button
                                className="btn btn-ghost mt-2"
                                onClick={() => {
                                  setNewActivityIds((prev) => prev.filter((id) => id !== item.key));
                                  setSelectedId(item.tripId);
                                  setShowCompletedOverview(false);
                                  document.getElementById('trip-detail')?.scrollIntoView();
                                }}
                              >
                                {t('liveActivityView')} {item.tripNumber}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ))}
                </section>
              )}

              {isEmployer && (
                <section id="per-person" aria-label={t('perPerson')} className="card mt-5 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-black">{t('perPerson')}</h2>
                      {employerPanels.perPerson && (
                        <p className="mt-1 text-sm text-[var(--muted)]">{t('perPersonDesc')}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => setEmployerPanel('perPerson', !employerPanels.perPerson)}
                      aria-expanded={employerPanels.perPerson}
                    >
                      <ChevronDown
                        size={17}
                        className={`transition-transform ${employerPanels.perPerson ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>
                  {employerPanels.perPerson && (
                    <>
                      <div className="mt-4 flex flex-wrap items-end gap-3">
                    <div className="min-w-[220px] flex-1">
                      <span className="label">{t('chooseDriverPerson')}</span>
                      <Dropdown
                        value={employerPerson}
                        options={[
                          { value: '', label: t('allDrivers') },
                          ...hints.drivers.map((d) => ({
                            value: d.name,
                            label: `${d.name}${d.plate ? ` · ${d.plate}` : ''}`,
                          })),
                        ]}
                        onChange={(v) => setEmployerPerson(v)}
                        ariaLabel={t('chooseDriverPerson')}
                      />
                    </div>
                    {employerPerson && (
                      <button className="btn btn-primary" onClick={() => openNewForPerson(employerPerson)}>
                        <Plus size={17} /> {t('newTripFor')} {employerPerson}
                      </button>
                    )}
                    {employerPerson && (
                      <button
                        className="btn btn-ghost"
                        onClick={() => {
                          setQDriver(employerPerson);
                          setQTripStatus('alle');
                          setQStatus('alle');
                        }}
                      >
                        {t('viewTripsFor')}
                      </button>
                    )}
                  </div>

                  {employerPerson && (
                    <div className="mt-4">
                      <p className="font-extrabold">
                        {t('tripsFor')} {employerPerson}
                        {personProfile?.plate ? (
                          <span className="mono ml-2 font-semibold uppercase">{personProfile.plate}</span>
                        ) : (
                          ''
                        )}{' '}
                        · {personTrips.length}{' '}
                        {personTrips.length === 1 ? t('tripF').toLowerCase() : t('tripsE').toLowerCase()} ·{' '}
                        {personTrips.filter((tt) => !tt.completedAt).length} {t('open').toLowerCase()} ·{' '}
                        {personTrips.reduce(
                          (s, tt) => s + tt.fines.reduce((a, f) => a + f.amountCents, 0),
                          0
                        ) > 0
                          ? `${t('totalFines')} ${fmtMoney(
                              personTrips.reduce(
                                (s, tt) => s + tt.fines.reduce((a, f) => a + f.amountCents, 0),
                                0
                              )
                            )}`
                          : t('noFines')}
                      </p>
                      {personTrips.length === 0 ? (
                        <p className="mt-3 text-sm text-[var(--muted)]">{t('noTrips')}</p>
                      ) : (
                        <ul className="mt-3 space-y-2">
                          {personTrips.map((tt) => (
                            <li key={tt.id} className="rounded-xl bg-[#f7f4ec] px-3 py-3">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <button className="min-w-0 text-left font-bold" onClick={() => setSelectedId(tt.id)}>
                                  Rit {tt.tripNumber} ·{' '}
                                  <span className="[overflow-wrap:anywhere]">{tt.client || t('noClient')}</span> ·{' '}
                                  <span className="mono uppercase">{tt.plate || t('noPlate')}</span>
                                  {tt.plate &&
                                    (tt.plateConfirmed ? (
                                      <span className="ml-2 text-xs text-[#0a6a33]">
                                        {t('plateConfirmedBy')} {tt.plateConfirmedBy}
                                      </span>
                                    ) : (
                                      <span className="ml-2 text-xs text-amber-900">{t('plateWaiting')}</span>
                                    ))}
                                </button>
                                <span className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`pill gap-1.5 ${
                                      tt.completedAt
                                        ? 'pill-paid'
                                        : tt.pausedAt
                                          ? 'badge-pulse-active pulse-amber bg-amber-100 text-amber-900'
                                          : tt.startedAt
                                            ? 'badge-pulse-active pulse-sky bg-sky-100 text-sky-900'
                                            : tt.loadedAt
                                              ? 'badge-pulse-active pulse-indigo bg-indigo-100 text-indigo-900'
                                              : 'pill-none'
                                    }`}
                                  >
                                    {!tt.completedAt && (tt.pausedAt || tt.startedAt || tt.loadedAt) && (
                                      <span
                                        className={`status-dot-pulse ${
                                          tt.pausedAt
                                            ? 'bg-amber-600'
                                            : tt.startedAt
                                              ? 'bg-sky-600'
                                              : 'bg-indigo-600'
                                        }`}
                                        aria-hidden="true"
                                      />
                                    )}
                                    {tt.completedAt
                                      ? t('done')
                                      : tt.pausedAt
                                        ? t('tripPausedBadge')
                                        : tt.startedAt
                                          ? t('tripStartedBadge')
                                          : tt.loadedAt
                                            ? t('tripLoadedBadge')
                                            : t('open')}
                                  </span>
                                  {tt.invoice && (
                                    <span className="pill pill-open">{invoiceLabel[tt.invoice.status]} · {fmtMoney(tt.invoice.amountCents)}</span>
                                  )}
                                </span>
                              </div>
                              <div className="mt-3 flex flex-wrap items-end gap-2">
                                <label className="min-w-[170px]">
                                  <span className="label">{t('changeDate')}</span>
                                  <input
                                    type="date"
                                    className="field"
                                    value={tt.tripDate}
                                    onChange={(e) => changeTripDate(tt.id, e.target.value)}
                                    disabled={busy}
                                  />
                                </label>
                                <button
                                  className="btn btn-ghost"
                                  onClick={() => {
                                    setSelectedId(tt.id);
                                    setFineTripId(fineTripId === tt.id ? null : tt.id);
                                    setPersonFineDesc('');
                                    setPersonFineAmount('');
                                    setPersonFineDate('');
                                  }}
                                >
                                  {t('addFineForTrip')}
                                </button>
                                <button
                                  className="btn btn-ghost"
                                  onClick={() => {
                                    setSelectedId(tt.id);
                                    setShowCompletedOverview(false);
                                    document.getElementById('trip-detail')?.scrollIntoView();
                                  }}
                                >
                                  {t('viewRoute')}
                                </button>
                              </div>
                              {fineTripId === tt.id && (
                                <div className="mt-3 grid gap-3 border-t border-dashed border-[var(--line)] pt-3 sm:grid-cols-3">
                                  <label className="sm:col-span-1">
                                    <span className="label">{t('fineDesc')}</span>
                                    <input
                                      className="field"
                                      value={personFineDesc}
                                      onChange={(e) => setPersonFineDesc(e.target.value)}
                                      placeholder={t('fineDesc')}
                                    />
                                  </label>
                                  <label>
                                    <span className="label">{t('amount')}</span>
                                    <input
                                      className="field"
                                      inputMode="decimal"
                                      value={personFineAmount}
                                      onChange={(e) => setPersonFineAmount(e.target.value)}
                                      placeholder="0,00"
                                    />
                                  </label>
                                  <label>
                                    <span className="label">{t('fineDate')}</span>
                                    <input
                                      type="date"
                                      className="field"
                                      value={personFineDate}
                                      onChange={(e) => setPersonFineDate(e.target.value)}
                                    />
                                  </label>
                                  <div className="flex gap-2 sm:col-span-3">
                                    <button
                                      className="btn btn-dark"
                                      onClick={() => addFineForPersonTrip(tt.id)}
                                      disabled={!personFineDesc.trim() || !personFineAmount || busy}
                                    >
                                      {t('addFineForTrip')}
                                    </button>
                                    <button className="btn btn-ghost" onClick={() => setFineTripId(null)}>
                                      {t('cancel')}
                                    </button>
                                  </div>
                                </div>
                              )}
                              {tt.fines.length > 0 && (
                                <p className="mt-2 text-sm">
                                  <strong>{t('totalFines')}</strong>{' '}
                                  <span className="mono">
                                    {fmtMoney(tt.fines.reduce((s, f) => s + f.amountCents, 0))}
                                  </span>{' '}
                                  · {tt.fines.map((f) => `${f.description} (${fmtMoney(f.amountCents)})`).join(', ')}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                    </>
                  )}
                </section>
              )}

              {isEmployer && (
                <section aria-label={t('manage')} className="card mt-5 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-black">{t('manage')}</h2>
                      <p className="mt-1 text-sm text-[var(--muted)]">{t('manageDesc')}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button className="btn btn-ghost" onClick={handleSeedDemo} disabled={busy}>
                        {t('seedDemo')}
                      </button>
                      <button
                        className="btn btn-ghost"
                        onClick={() => setEmployerPanel('manage', !employerPanels.manage)}
                        aria-expanded={employerPanels.manage}
                      >
                        {employerPanels.manage ? t('closeManage') : t('manageBtn')}{' '}
                        <ChevronDown
                          size={16}
                          className={`transition-transform ${employerPanels.manage ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </div>
                  </div>
                  {employerPanels.manage && (
                    <div className="mt-4 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <h3 className="text-base font-extrabold">{t('addDriverH')}</h3>
                        <div className="mt-3 space-y-3">
                          <label className="block">
                            <span className="label">{t('name')}</span>
                            <input
                              className="field"
                              value={manageName}
                              onChange={(e) => setManageName(e.target.value)}
                              placeholder={t('name')}
                            />
                          </label>
                          <label className="block">
                            <span className="label">{t('phone')}</span>
                            <input
                              className="field"
                              type="tel"
                              value={managePhone}
                              onChange={(e) => setManagePhone(e.target.value)}
                              placeholder={t('phone')}
                            />
                          </label>
                          <div>
                            <span className="label">{t('driverPlate')}</span>
                            <NameAutocomplete
                              value={manageDriverPlate}
                              onChange={setManageDriverPlate}
                              names={hints.plates}
                              placeholder={t('plate')}
                              ariaLabel={t('driverPlate')}
                              hint={t('typeToFind')}
                              emptyText={t('noMatch')}
                            />
                          </div>
                          <button
                            className="btn btn-dark"
                            onClick={addManagedDriverHandler}
                            disabled={!manageName.trim() || busy}
                          >
                            <Plus size={16} /> {t('addDriverH')}
                          </button>
                        </div>
                        <ul className="mt-4 space-y-2">
                          {hints.drivers.map((d) => (
                            <li key={d.id} className="rounded-xl bg-[#f7f4ec] px-3 py-2">
                              {editingDriver === d.name ? (
                                <div className="space-y-2">
                                  <p className="text-sm font-extrabold">
                                    {t('renameDriverH')}: <span className="[overflow-wrap:anywhere]">{d.name}</span>
                                  </p>
                                  <p className="text-xs text-[var(--muted)]">{t('renameDriverNote')}</p>
                                  <label className="block">
                                    <span className="label">{t('newName')}</span>
                                    <input
                                      className="field"
                                      value={renameName}
                                      onChange={(e) => setRenameName(e.target.value)}
                                      placeholder={t('newName')}
                                    />
                                  </label>
                                  <label className="block">
                                    <span className="label">{t('phone')}</span>
                                    <input
                                      className="field"
                                      type="tel"
                                      value={renamePhone}
                                      onChange={(e) => setRenamePhone(e.target.value)}
                                      placeholder={t('phone')}
                                    />
                                  </label>
                                  <div>
                                    <span className="label">{t('driverPlate')}</span>
                                    <NameAutocomplete
                                      value={renamePlate}
                                      onChange={setRenamePlate}
                                      names={hints.plates}
                                      placeholder={t('plate')}
                                      ariaLabel={t('driverPlate')}
                                      hint={t('typeToFind')}
                                      emptyText={t('noMatch')}
                                    />
                                  </div>
                                  <div className="flex gap-2">
                                    <button
                                      className="btn btn-dark"
                                      onClick={saveRenameDriverHandler}
                                      disabled={!renameName.trim() || busy}
                                    >
                                      {t('save')}
                                    </button>
                                    <button
                                      className="btn btn-ghost"
                                      onClick={() => {
                                        setEditingDriver(null);
                                        setRenameName('');
                                        setRenamePhone('');
                                        setRenamePlate('');
                                      }}
                                    >
                                      {t('cancel')}
                                    </button>
                                  </div>
                                </div>
                              ) : confirmDeleteDriver === d.name ? (
                                <div className="space-y-2">
                                  <p className="font-extrabold">{t('deleteDriverQ')}</p>
                                  <p className="text-sm text-[var(--muted)]">{t('deleteDriverNote')}</p>
                                  <p className="font-semibold [overflow-wrap:anywhere]">{d.name}</p>
                                  <div className="flex gap-2">
                                    <button
                                      className="btn btn-dark"
                                      onClick={() => removeManagedDriverHandler(d.name)}
                                      disabled={busy}
                                    >
                                      {t('yesDelete')}
                                    </button>
                                    <button className="btn btn-ghost" onClick={() => setConfirmDeleteDriver(null)}>
                                      {t('keep')}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="min-w-0">
                                    <span className="font-semibold [overflow-wrap:anywhere]">{d.name}</span>
                                    {d.phone && <span className="block text-sm text-[var(--muted)]">{d.phone}</span>}
                                    {d.plate && (
                                      <span className="mono block text-sm font-semibold uppercase">{d.plate}</span>
                                    )}
                                  </span>
                                  <span className="flex shrink-0 gap-1">
                                    <button
                                      className="p-1 text-[var(--muted)]"
                                      onClick={() => {
                                        setEmployerPerson(d.name);
                                        document.getElementById('per-person')?.scrollIntoView();
                                      }}
                                      aria-label={`${t('viewTripsFor')} ${d.name}`}
                                      title={t('viewTripsFor')}
                                    >
                                      <Truck size={16} />
                                    </button>
                                    <button
                                      className="p-1 text-[var(--muted)]"
                                      onClick={() => {
                                        setEditingDriver(d.name);
                                        setRenameName(d.name);
                                        setRenamePhone(d.phone);
                                        setRenamePlate(d.plate);
                                        setConfirmDeleteDriver(null);
                                      }}
                                      aria-label={`${t('editName')} ${d.name}`}
                                      title={t('editName')}
                                    >
                                      <Pencil size={16} />
                                    </button>
                                    <button
                                      className="p-1 text-[var(--muted)]"
                                      onClick={() => {
                                        setConfirmDeleteDriver(d.name);
                                        setEditingDriver(null);
                                      }}
                                      aria-label={`${t('delete')} ${d.name}`}
                                      title={t('delete')}
                                    >
                                      <X size={16} />
                                    </button>
                                  </span>
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <h3 className="text-base font-extrabold">{t('addPlateH')}</h3>
                        <div className="mt-3 space-y-3">
                          <label className="block">
                            <span className="label">{t('plate')}</span>
                            <input
                              className="field uppercase"
                              value={managePlate}
                              onChange={(e) => setManagePlate(e.target.value)}
                              placeholder={t('plate')}
                            />
                          </label>
                          <button
                            className="btn btn-dark"
                            onClick={addManagedPlateHandler}
                            disabled={!managePlate.trim() || busy}
                          >
                            <Plus size={16} /> {t('addPlateH')}
                          </button>
                        </div>
                        <ul className="mt-4 space-y-2">
                          {hints.plates.map((p) => (
                            <li
                              key={p}
                              className="flex items-center justify-between gap-2 rounded-xl bg-[#f7f4ec] px-3 py-2"
                            >
                              <span className="mono font-semibold uppercase [overflow-wrap:anywhere]">{p}</span>
                              <button
                                className="shrink-0 p-1 text-[var(--muted)]"
                                onClick={() => removeManagedPlateHandler(p)}
                                aria-label={`${t('delete')} ${p}`}
                              >
                                <X size={16} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <h3 className="text-base font-extrabold">{t('addClientH')}</h3>
                        <div className="mt-3 space-y-3">
                          <label className="block">
                            <span className="label">{t('client')}</span>
                            <input
                              className="field"
                              value={manageClient}
                              onChange={(e) => setManageClient(e.target.value)}
                              placeholder={t('clientPh')}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') addManagedClientHandler();
                              }}
                            />
                          </label>
                          <button
                            className="btn btn-dark"
                            onClick={addManagedClientHandler}
                            disabled={!manageClient.trim() || busy}
                          >
                            <Plus size={16} /> {t('addClientH')}
                          </button>
                        </div>
                        {lastIssuedPortalCode && (
                          <div className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm">
                            <p className="font-extrabold text-emerald-950">
                              Nieuwe klantcode voor {lastIssuedPortalCode.client}:
                            </p>
                            <p className="mono mt-1 text-lg font-black text-emerald-900">
                              {lastIssuedPortalCode.code}
                            </p>
                          </div>
                        )}
                        <ul className="mt-4 space-y-2">
                          {hints.clients.map((c) => {
                            const detail = hints.clientDetails?.find((cd) => normName(cd.name) === normName(c));
                            return (
                              <li key={c} className="rounded-xl bg-[#f7f4ec] px-3 py-2">
                                {confirmDeleteClient === c ? (
                                  <div className="space-y-2">
                                    <p className="font-extrabold">{t('deleteClientQ')}</p>
                                    <p className="text-sm text-[var(--muted)]">{t('deleteClientNote')}</p>
                                    <p className="font-semibold [overflow-wrap:anywhere]">{c}</p>
                                    <div className="flex gap-2">
                                      <button
                                        className="btn btn-dark"
                                        onClick={() => removeManagedClientHandler(c)}
                                        disabled={busy}
                                      >
                                        {t('yesDelete')}
                                      </button>
                                      <button className="btn btn-ghost" onClick={() => setConfirmDeleteClient(null)}>
                                        {t('keep')}
                                      </button>
                                    </div>
                                  </div>
                                ) : portalClientTarget === c ? (
                                  <div className="space-y-2">
                                    <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--muted)]">
                                      {t('customerSetCodeH')} · {c}
                                    </p>
                                    <input
                                      className="field"
                                      type="email"
                                      value={portalClientEmail}
                                      onChange={(e) => setPortalClientEmail(e.target.value)}
                                      placeholder={t('invoiceEmailLabel')}
                                    />
                                    <input
                                      className="field"
                                      value={portalClientCode}
                                      onChange={(e) => setPortalClientCode(e.target.value)}
                                      placeholder="Eigen toegangscode (min. 4 tekens)"
                                    />
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        className="btn btn-dark !px-3 !py-1.5 text-xs"
                                        onClick={() => saveClientPortalAccess(c, false)}
                                        disabled={busy}
                                      >
                                        {t('save')}
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-primary !px-3 !py-1.5 text-xs"
                                        onClick={() => saveClientPortalAccess(c, true)}
                                        disabled={busy}
                                      >
                                        Code genereren
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-ghost !px-3 !py-1.5 text-xs"
                                        onClick={() => {
                                          setPortalClientTarget(null);
                                          setPortalClientCode('');
                                        }}
                                      >
                                        {t('cancel')}
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <span className="font-semibold [overflow-wrap:anywhere]">{c}</span>
                                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted)]">
                                        {detail?.hasAccessCode ? (
                                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-900">
                                            Portaal actief
                                          </span>
                                        ) : (
                                          <span>Geen portaalcode</span>
                                        )}
                                        {detail?.email && <span>· {detail.email}</span>}
                                      </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1">
                                      <button
                                        type="button"
                                        className="btn btn-ghost !px-2.5 !py-1 text-xs"
                                        onClick={() => {
                                          setPortalClientTarget(c);
                                          setPortalClientEmail(detail?.email ?? '');
                                          setPortalClientCode('');
                                        }}
                                        title={t('customerSetCodeH')}
                                      >
                                        <Lock size={13} /> Portaal
                                      </button>
                                      <button
                                        className="shrink-0 p-1 text-[var(--muted)]"
                                        onClick={() => setConfirmDeleteClient(c)}
                                        aria-label={`${t('delete')} ${c}`}
                                        title={t('delete')}
                                      >
                                        <X size={16} />
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {notice && (
                <div
                  role="status"
                  className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium"
                >
                  <span>{notice}</span>
                  <button className="font-bold" onClick={() => setNotice('')} aria-label={t('closeNotice')}>
                    <X size={16} />
                  </button>
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm"
                >
                  <TriangleAlert size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />{' '}
                  <span className="[overflow-wrap:anywhere]">{formError}</span>
                </div>
              )}

              {showCompletedOverview && (
                <section aria-label={t('completedOver')} className="card mt-5 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-black">{t('completedOver')}</h2>
                      <p className="mt-1 text-sm text-[var(--muted)]">{t('completedDesc')}</p>
                    </div>
                    <button className="btn btn-ghost" onClick={() => setShowCompletedOverview(false)}>
                      {t('back')}
                    </button>
                  </div>
                  {visibleTrips.filter((tt) => tt.completedAt).length === 0 ? (
                    <p className="mt-4 text-sm text-[var(--muted)]">{t('noCompleted')}</p>
                  ) : (
                    <ul className="mt-4 space-y-2">
                      {visibleTrips
                        .filter((tt) => tt.completedAt)
                        .map((tt) => (
                          <li
                            key={tt.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f7f4ec] px-3 py-2"
                          >
                            <button
                              className="min-w-0 text-left font-bold"
                              onClick={() => {
                                setSelectedId(tt.id);
                                setShowCompletedOverview(false);
                              }}
                            >
                              Rit {tt.tripNumber} · <span className="[overflow-wrap:anywhere]">{tt.driver}</span> ·{' '}
                              <span className="mono uppercase">{tt.plate}</span>
                              {tt.client ? ` · ${tt.client}` : ''}
                            </button>
                            <label className="flex items-center gap-2 text-sm">
                              <span className="text-[var(--muted)]">{t('date')}</span>
                              <input
                                type="date"
                                className="field !w-auto"
                                value={tt.tripDate}
                                onChange={(e) => changeTripDate(tt.id, e.target.value)}
                                disabled={busy}
                              />
                            </label>
                          </li>
                        ))}
                    </ul>
                  )}
                </section>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn btn-ghost" onClick={() => setShowCompletedOverview(true)}>
                  {t('viewCompleted')}
                </button>
              </div>

              <section
                id="filters-section"
                aria-label={t('filters')}
                className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold">{t('filters')}</h2>
                  <button
                    className="btn btn-ghost !px-3 !py-2 text-sm"
                    onClick={() =>
                      isEmployer
                        ? setEmployerPanel('filters', !employerPanels.filters)
                        : setShowFilters((v) => !v)
                    }
                    aria-expanded={isEmployer ? employerPanels.filters : showFilters}
                  >
                    {(isEmployer ? employerPanels.filters : showFilters) ? t('hideFilters') : t('showFilters')}{' '}
                    <ChevronDown
                      size={16}
                      className={(isEmployer ? employerPanels.filters : showFilters) ? 'rotate-180' : ''}
                    />
                  </button>
                </div>
                {(isEmployer ? employerPanels.filters : showFilters) && (
                  <div className="mt-3 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {isEmployer && (
                        <div>
                          <span className="label">{t('searchDriver')}</span>
                          <NameAutocomplete
                            value={qDriver}
                            onChange={setQDriver}
                            names={hints.drivers.map((d) => d.name)}
                            placeholder={t('searchDriver')}
                            ariaLabel={t('searchDriver')}
                            hint={t('typeToFindName')}
                            emptyText={t('noNameFound')}
                          />
                        </div>
                      )}
                      <div>
                        <span className="label flex items-center gap-1">
                          <Search size={13} className="shrink-0" />
                          {t('searchClient')}
                        </span>
                        <NameAutocomplete
                          value={qClient}
                          onChange={setQClient}
                          names={hints.clients}
                          placeholder={t('clientPh')}
                          ariaLabel={t('searchClient')}
                          hint={t('typeToFind')}
                          emptyText={t('noMatch')}
                        />
                      </div>
                      <label className="block">
                        <span className="label">{t('date')}</span>
                        <input
                          type="date"
                          className="field"
                          value={qDate}
                          onChange={(e) => setQDate(e.target.value)}
                        />
                      </label>
                      <div>
                        <span className="label">{t('plate')}</span>
                        <NameAutocomplete
                          value={qPlate}
                          onChange={setQPlate}
                          names={hints.plates}
                          placeholder={t('plate')}
                          ariaLabel={t('plate')}
                          hint={t('typeToFind')}
                          emptyText={t('noMatch')}
                        />
                      </div>
                      <div>
                        <span className="label">{t('tripF')}</span>
                        <Dropdown
                          value={qTripStatus}
                          options={[
                            { value: 'alle', label: `${t('all')} ${t('tripsE').toLowerCase()}` },
                            { value: 'open', label: t('open') },
                            { value: 'afgehandeld', label: t('done') },
                            { value: 'te-factureren', label: t('toInvF') },
                          ]}
                          onChange={(v) => setQTripStatus(v)}
                          ariaLabel={t('tripF')}
                        />
                      </div>
                      {isEmployer && (
                        <div>
                          <span className="label">{t('invoiceF')}</span>
                          <Dropdown
                            value={qStatus}
                            options={[
                              { value: 'alle', label: `${t('all')} ${t('invoiceF').toLowerCase()}` },
                              { value: 'open', label: t('statusOpen') },
                              { value: 'verstuurd', label: t('statusSent') },
                              { value: 'betaald', label: t('statusPaid') },
                              { value: 'zonder', label: t('noInv') },
                            ]}
                            onChange={(v) => setQStatus(v)}
                            ariaLabel={t('invoiceF')}
                          />
                        </div>
                      )}
                      <div>
                        <span className="label">{t('sortLabel')}</span>
                        <Dropdown
                          value={sortBy}
                          options={[
                            { value: 'datum', label: t('sortDate') },
                            { value: 'datum-asc', label: t('sortDateAsc') },
                            { value: 'client-asc', label: t('sortClientAsc') },
                            { value: 'client-desc', label: t('sortClientDesc') },
                            { value: 'driver', label: t('sortDriver') },
                          ]}
                          onChange={(v) => setSortBy(v)}
                          ariaLabel={t('sortLabel')}
                        />
                      </div>
                    </div>
                    {(qDriver || qClient || qDate || qPlate || qStatus !== 'alle' || qTripStatus !== 'alle') && (
                      <button
                        className="mt-3 text-sm font-bold underline"
                        onClick={() => {
                          setQDriver('');
                          setQClient('');
                          setQDate('');
                          setQPlate('');
                          setQStatus('alle');
                          setQTripStatus('alle');
                          setSortBy('datum');
                        }}
                      >
                        {t('clear')}
                      </button>
                    )}
                  </div>
                )}
              </section>

              {isEmployer && (
                <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-black">Ritten & ritdetail</h2>
                    <span className="pill pill-none">{filtered.length}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost !px-3 !py-1.5"
                    onClick={() => setEmployerPanel('trips', !employerPanels.trips)}
                    aria-expanded={employerPanels.trips}
                  >
                    <ChevronDown
                      size={17}
                      className={`transition-transform ${employerPanels.trips ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>
              )}

              {(!isEmployer || employerPanels.trips) &&
                (loading && trips.length === 0 ? (
                  <p className="mt-10 text-center text-[var(--muted)]">{t('loading')}</p>
                ) : loadError ? (
                  <div className="mt-10 text-center">
                    <p className="text-[var(--danger)]">{loadError}</p>
                    <button className="btn btn-dark mt-3" onClick={() => load(session)}>
                      {t('retry')}
                    </button>
                  </div>
                ) : (
                  <div className="mt-5 grid items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
                    <section aria-label="Rittenlijst" className="space-y-3">
                      {filtered.length === 0 ? (
                        <div className="card p-5">
                          <p className="font-bold">{isDriver ? t('noTripsD') : t('noTrips')}</p>
                          <p className="mt-1 text-sm text-[var(--muted)]">
                            {isDriver ? t('noTripsD') : t('noTrips')}
                          </p>
                          <div className="mt-4 flex flex-wrap gap-2">
                            <button className="btn btn-primary" onClick={openNew}>
                              <Plus size={17} /> {t('newTrip')} {nextTripNumber}
                            </button>
                            {isEmployer && trips.length === 0 && (
                              <button className="btn btn-ghost" onClick={handleSeedDemo} disabled={busy}>
                                {t('seedDemo')}
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        filtered.map((tt) => (
                          <div
                            key={tt.id}
                            className={`trip-row flex items-start gap-3 ${selectedId === tt.id ? 'active' : ''}`}
                          >
                            <label className="flex shrink-0 flex-col items-center gap-1 pt-1">
                              <input
                                type="checkbox"
                                className="h-6 w-6 accent-[#0a6a33]"
                                checked={!!tt.completedAt}
                                onChange={(e) => toggleCompleted(tt, e.target.checked)}
                                aria-label={`${t('completeCheck')} — Rit ${tt.tripNumber}`}
                                disabled={busy}
                              />
                              <span className="text-[10px] font-bold uppercase text-[var(--muted)]">✓</span>
                            </label>
                            <button
                              className="min-w-0 flex-1 text-left"
                              onClick={() => setSelectedId(tt.id)}
                              aria-pressed={selectedId === tt.id}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="mono text-xs text-[var(--muted)]">
                                    Rit {tt.tripNumber} {tt.tripCode ? `· ${tt.tripCode}` : ''} · {fmtDate(tt.tripDate)}
                                  </p>
                                  <p className="mt-1 truncate text-lg font-extrabold">
                                    {tt.driver || t('unassigned')}
                                  </p>
                                  <p className="mono mt-0.5 text-sm font-semibold uppercase">
                                    {tt.plate || t('noPlate')}
                                  </p>
                                  {tt.plate &&
                                    (tt.plateConfirmed ? (
                                      <p className="mt-0.5 text-xs font-bold text-[#0a6a33]">
                                        {t('plateConfirmedBy')} {tt.plateConfirmedBy}
                                      </p>
                                    ) : (
                                      <p className="mt-0.5 text-xs font-bold text-amber-900">
                                        {t('plateWaiting')}
                                      </p>
                                    ))}
                                  {tt.client && (
                                    <p className="mt-1 text-sm font-bold text-[var(--accent-dark)]">
                                      {t('client')}: {tt.client}
                                    </p>
                                  )}
                                  {tt.cargoDescription && (
                                    <p className="mt-1 truncate text-xs font-medium text-[var(--ink)]">
                                      {tt.cargoDescription}
                                    </p>
                                  )}
                                  {(tt.loadingAddress || tt.unloadingAddress) && (
                                    <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
                                      {tt.loadingAddress ? `Laden: ${tt.loadingAddress}` : ''}
                                      {tt.loadingAddress && tt.unloadingAddress ? ' → ' : ''}
                                      {tt.unloadingAddress ? `Lossen: ${tt.unloadingAddress}` : ''}
                                    </p>
                                  )}
                                  {(tt.contactName || tt.contactPhone) && (
                                    <p className="mt-1 text-sm text-[var(--ink)] [overflow-wrap:anywhere]">
                                      {t('contactPerson')}: {tt.contactName}
                                      {tt.contactName && tt.contactPhone ? ' · ' : ''}
                                      {tt.contactPhone}
                                    </p>
                                  )}
                                  {isEmployer && tt.assignedDriver && tt.assignedDriver !== tt.driver && (
                                    <p className="mt-1 text-sm text-[var(--muted)]">
                                      {t('linked')} {tt.assignedDriver}
                                    </p>
                                  )}
                                </div>
                                <span className="flex flex-col items-end gap-1">
                                  {tt.completedAt ? (
                                    <span className="pill pill-paid">{t('done')}</span>
                                  ) : tt.pausedAt ? (
                                    <span className="pill badge-pulse-active pulse-amber gap-1.5 bg-amber-100 text-amber-900">
                                      <span className="status-dot-pulse bg-amber-600" aria-hidden="true" />
                                      {t('tripPausedBadge')}
                                    </span>
                                  ) : tt.startedAt ? (
                                    <span className="pill badge-pulse-active pulse-sky gap-1.5 bg-sky-100 text-sky-900">
                                      <span className="status-dot-pulse bg-sky-600" aria-hidden="true" />
                                      {t('tripStartedBadge')}
                                    </span>
                                  ) : tt.loadedAt ? (
                                    <span className="pill badge-pulse-active pulse-indigo gap-1.5 bg-indigo-100 text-indigo-900">
                                      <span className="status-dot-pulse bg-indigo-600" aria-hidden="true" />
                                      {t('tripLoadedBadge')}
                                    </span>
                                  ) : (
                                    <span className="pill pill-none">{t('open')}</span>
                                  )}
                                  {isEmployer &&
                                    (tt.invoice ? (
                                      <span className="pill pill-open">{invoiceLabel[tt.invoice.status]}</span>
                                    ) : (
                                      <span className="pill pill-none">{t('noInv')}</span>
                                    ))}
                                </span>
                              </div>
                              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[var(--muted)]">
                                <span>
                                  {tt.stops.length} {tt.stops.length === 1 ? t('stop') : t('stopsPl')}
                                </span>
                                <span>
                                  {tt.comments.length} {tt.comments.length === 1 ? t('remark') : t('remarks')}
                                </span>
                                <span>
                                  {(tt.signatures ?? []).length} {t('signatureCount')}
                                </span>
                                <span>
                                  {tt.documents.length} {t('docs').toLowerCase()}
                                </span>
                                {isEmployer && (
                                  <span className="font-semibold text-[var(--ink)]">
                                    {tt.invoice ? fmtMoney(tt.invoice.amountCents) : '—'}
                                  </span>
                                )}
                              </div>
                            </button>
                          </div>
                        ))
                      )}
                    </section>

                  <section id="trip-detail" aria-label="Ritdetail" className="min-w-0">
                    {!selectedVisible ? (
                      <div className="card p-6">
                        <p className="font-bold">{t('chooseTrip')}</p>
                        <p className="mt-1 text-sm text-[var(--muted)]">{t('chooseTripD')}</p>
                      </div>
                    ) : (
                      <article className="card">
                        <div className="border-b border-[var(--line)] p-5 sm:p-6">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="mono flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
                                <Calendar size={15} /> Rit {selectedVisible.tripNumber} ·{' '}
                                {fmtDate(selectedVisible.tripDate)}
                                {selectedVisible.tripCode && (
                                  <span className="rounded-full bg-[#f7f4ec] px-2.5 py-0.5 text-xs font-bold text-[var(--ink)]">
                                    {selectedVisible.tripCode}
                                  </span>
                                )}
                              </p>
                              <h2 className="mt-2 text-[clamp(1.6rem,4vw,2.4rem)] font-black leading-none [overflow-wrap:anywhere]">
                                {selectedVisible.driver || t('unassigned')}
                              </h2>
                              <p className="mono mt-2 text-lg font-semibold uppercase tracking-wide">
                                {selectedVisible.plate || t('noPlate')}
                              </p>
                              {selectedVisible.plate && selectedVisible.plateConfirmed ? (
                                <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#dcefe2] px-3 py-1 text-sm font-bold text-[#0a6a33]">
                                  <CheckCircle2 size={16} /> {t('plateConfirmedBy')}{' '}
                                  {selectedVisible.plateConfirmedBy}
                                  {selectedVisible.plateConfirmedAt
                                    ? ` · ${fmtDateTime(selectedVisible.plateConfirmedAt)}`
                                    : ''}
                                </p>
                              ) : isDriver ? (
                                <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
                                  <p className="text-sm font-extrabold">{t('plateConfirm')}</p>
                                  <p className="mt-1 text-sm text-amber-900">
                                    {selectedVisible.plate ? t('plateCorrect') : t('plateRequired')}
                                  </p>
                                  <div className="mt-3">
                                    <span className="label">{t('plate')}</span>
                                    <NameAutocomplete
                                      value={confirmPlateInput}
                                      onChange={setConfirmPlateInput}
                                      names={hints.plates}
                                      placeholder={t('plate')}
                                      ariaLabel={t('plate')}
                                      hint={t('typeToFind')}
                                      emptyText={t('noMatch')}
                                    />
                                  </div>
                                  <button
                                    className="btn btn-dark mt-3"
                                    onClick={confirmPlate}
                                    disabled={!confirmPlateInput.trim() || busy}
                                  >
                                    <CheckCircle2 size={17} /> {t('plateConfirm')}
                                  </button>
                                </div>
                              ) : (
                                <p className="mt-2 text-sm font-medium text-amber-900">{t('plateWaiting')}</p>
                              )}

                              {isEmployer && (
                                <label className="mt-4 block max-w-[220px]">
                                  <span className="label">{t('changeDate')}</span>
                                  <input
                                    type="date"
                                    className="field"
                                    value={selectedVisible.tripDate}
                                    onChange={(e) => changeTripDate(selectedVisible.id, e.target.value)}
                                    disabled={busy}
                                  />
                                </label>
                              )}

                              <p className="mt-2 text-sm font-bold text-[var(--accent-dark)]">
                                {t('client')}: {selectedVisible.client || t('noClient')}
                              </p>
                              <p className="mt-1 text-sm [overflow-wrap:anywhere]">
                                <strong>{t('contactPerson')}:</strong>{' '}
                                {selectedVisible.contactName || selectedVisible.contactPhone ? (
                                  <>
                                    {selectedVisible.contactName}
                                    {selectedVisible.contactName && selectedVisible.contactPhone ? ' · ' : ''}
                                    {selectedVisible.contactPhone}
                                  </>
                                ) : (
                                  t('noContact')
                                )}
                              </p>
                              <p className="mt-2 flex items-center gap-2 text-sm">
                                <User size={15} /> {t('linked')}{' '}
                                <strong className="[overflow-wrap:anywhere]">
                                  {selectedVisible.assignedDriver || selectedVisible.driver || t('unassigned')}
                                </strong>
                              </p>
                              {selectedVisible.completedAt ? (
                                <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#dcefe2] px-3 py-1 text-sm font-bold text-[#0a6a33]">
                                  <CheckCircle2 size={16} /> {t('done')}
                                  {selectedVisible.completedBy ? ` · ${selectedVisible.completedBy}` : ''}
                                  {selectedVisible.completedAt
                                    ? ` · ${fmtDateTime(selectedVisible.completedAt)}`
                                    : ''}
                                </p>
                              ) : selectedVisible.pausedAt ? (
                                <p className="badge-pulse-active pulse-amber mt-2 inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900">
                                  <span className="status-dot-pulse bg-amber-600" aria-hidden="true" />
                                  <Pause size={16} /> {t('tripPausedSince')} {fmtDateTime(selectedVisible.pausedAt)}
                                </p>
                              ) : selectedVisible.startedAt ? (
                                <p className="badge-pulse-active pulse-sky mt-2 inline-flex items-center gap-2 rounded-full bg-sky-100 px-3 py-1 text-sm font-bold text-sky-900">
                                  <span className="status-dot-pulse bg-sky-600" aria-hidden="true" />
                                  <Play size={16} /> {t('tripStartedBadge')} · {fmtDateTime(selectedVisible.startedAt)}
                                </p>
                              ) : selectedVisible.loadedAt ? (
                                <p className="badge-pulse-active pulse-indigo mt-2 inline-flex items-center gap-2 rounded-full bg-indigo-100 px-3 py-1 text-sm font-bold text-indigo-900">
                                  <span className="status-dot-pulse bg-indigo-600" aria-hidden="true" />
                                  {t('tripLoadedBadge')} · {fmtDateTime(selectedVisible.loadedAt)}
                                </p>
                              ) : (
                                <p className="mt-2 text-sm text-[var(--muted)]">{t('stillOpen')} · {t('notStarted')}</p>
                              )}
                              {selectedVisible.pausedTotalMs > 60000 && (
                                <p className="mt-1 text-xs text-[var(--muted)]">
                                  {t('tripPausedTotal')}: {formatDuration(selectedVisible.pausedTotalMs)}
                                </p>
                              )}
                            </div>

                            <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
                              {isDriver && (
                                <span className="badge-pulse-active pulse-emerald inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-900">
                                  <span className="status-dot-pulse bg-emerald-600" aria-hidden="true" />
                                  <MapPin size={17} /> {t('gpsActiveBadge')}
                                </span>
                              )}
                              {!selectedVisible.completedAt && !selectedVisible.startedAt && (
                                <button
                                  className="btn btn-primary"
                                  onClick={() => quickStartTrip(selectedVisible)}
                                  disabled={busy}
                                >
                                  <Play size={17} /> {t('startTrip')}
                                </button>
                              )}
                              {!selectedVisible.completedAt && selectedVisible.startedAt && (
                                <button
                                  className={`btn ${selectedVisible.pausedAt ? 'btn-primary' : 'btn-ghost border-amber-400 bg-amber-50 text-amber-900'}`}
                                  onClick={() => togglePaused(selectedVisible)}
                                  disabled={busy}
                                >
                                  {selectedVisible.pausedAt ? (
                                    <>
                                      <Play size={17} /> {t('tripResumeBtn')}
                                    </>
                                  ) : (
                                    <>
                                      <Pause size={17} /> {t('tripPauseBtn')}
                                    </>
                                  )}
                                </button>
                              )}
                              <button
                                className={`btn ${selectedVisible.completedAt ? 'btn-ghost' : 'btn-dark'}`}
                                onClick={() => toggleCompleted()}
                                disabled={busy}
                              >
                                <CheckCircle2 size={17} />{' '}
                                {selectedVisible.completedAt ? t('reopen') : t('complete')}
                              </button>
                              {isEmployer &&
                                (!confirmDelete ? (
                                  <button className="btn btn-ghost" onClick={() => setConfirmDelete(true)}>
                                    <Trash2 size={17} /> {t('delete')}
                                  </button>
                                ) : (
                                  <span className="flex flex-col gap-2 sm:flex-row">
                                    <button className="btn btn-dark" onClick={doDeleteTrip} disabled={busy}>
                                      {t('yesDelete')}
                                    </button>
                                    <button className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
                                      {t('keep')}
                                    </button>
                                  </span>
                                ))}
                            </div>
                          </div>

                          {isDriver && (
                            <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[#f7f4ec] p-4">
                              <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--muted)]">
                                {t('tripStatusLabel')}
                              </p>
                              <div className="mt-2.5 grid gap-2 sm:grid-cols-4">
                                <button
                                  type="button"
                                  className={`btn w-full ${
                                    selectedVisible.loadedAt
                                      ? 'border border-indigo-400 bg-indigo-100 text-indigo-950 font-extrabold'
                                      : 'btn-ghost bg-white'
                                  }`}
                                  onClick={() => toggleLoaded(selectedVisible)}
                                  disabled={busy || Boolean(selectedVisible.completedAt)}
                                >
                                  <Package size={17} />{' '}
                                  {selectedVisible.loadedAt
                                    ? `${t('tripLoadedBadge')} ✓`
                                    : t('tripLoadedBtn')}
                                </button>
                                <button
                                  type="button"
                                  className={`btn w-full ${
                                    !selectedVisible.startedAt && !selectedVisible.completedAt
                                      ? 'btn-primary'
                                      : 'btn-ghost bg-white'
                                  }`}
                                  onClick={() =>
                                    selectedVisible.pausedAt
                                      ? togglePaused(selectedVisible)
                                      : quickStartTrip(selectedVisible)
                                  }
                                  disabled={busy || Boolean(selectedVisible.completedAt) || (Boolean(selectedVisible.startedAt) && !selectedVisible.pausedAt)}
                                >
                                  <Play size={17} />{' '}
                                  {selectedVisible.pausedAt ? t('tripResumeBtn') : t('startTrip')}
                                </button>
                                <button
                                  type="button"
                                  className={`btn w-full ${
                                    selectedVisible.pausedAt
                                      ? 'border border-amber-500 bg-amber-100 text-amber-950 font-extrabold'
                                      : 'btn-ghost bg-white'
                                  }`}
                                  onClick={() => togglePaused(selectedVisible)}
                                  disabled={busy || Boolean(selectedVisible.completedAt) || !selectedVisible.startedAt}
                                >
                                  <Pause size={17} />{' '}
                                  {selectedVisible.pausedAt ? t('tripPausedBadge') : t('tripPauseBtn')}
                                </button>
                                <button
                                  type="button"
                                  className={`btn w-full ${
                                    selectedVisible.completedAt
                                      ? 'border border-emerald-600 bg-emerald-100 text-emerald-950 font-extrabold'
                                      : 'btn-dark'
                                  }`}
                                  onClick={() => toggleCompleted()}
                                  disabled={busy}
                                >
                                  <CheckCircle2 size={17} />{' '}
                                  {selectedVisible.completedAt ? t('done') : t('complete')}
                                </button>
                              </div>
                            </div>
                          )}

                          <div
                            className={`mt-4 rounded-2xl border p-4 ${
                              selectedVisible.completedAt
                                ? 'border-emerald-200 bg-emerald-50'
                                : 'border-amber-300 bg-amber-50'
                            }`}
                          >
                            <label className="flex cursor-pointer items-start gap-3">
                              <input
                                type="checkbox"
                                className="mt-0.5 h-7 w-7 shrink-0 accent-[#0a6a33]"
                                checked={!!selectedVisible.completedAt}
                                onChange={(e) => toggleCompleted(selectedVisible, e.target.checked)}
                                disabled={busy}
                              />
                              <span>
                                <span className="block text-base font-extrabold">{t('completeCheck')}</span>
                                {!selectedVisible.completedAt && (
                                  <span className="mt-1 flex items-start gap-2 text-sm font-medium text-amber-900">
                                    <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                                    {t('completeReminder')}
                                  </span>
                                )}
                              </span>
                            </label>
                          </div>

                          <div className="mt-4 flex flex-wrap items-end gap-2">
                            <div className="min-w-[220px] flex-1">
                              <span className="label">{t('client')}</span>
                              <NameAutocomplete
                                value={editClient}
                                onChange={setEditClient}
                                names={hints.clients}
                                placeholder={t('clientPh')}
                                ariaLabel={t('client')}
                                hint={t('typeToFind')}
                                emptyText={t('noMatch')}
                              />
                            </div>
                            <button className="btn btn-dark" onClick={saveClient} disabled={busy}>
                              {t('save')}
                            </button>
                          </div>

                          <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[#f7f4ec] p-4">
                            <p className="text-sm font-extrabold">{t('contactPerson')}</p>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <label className="block">
                                <span className="label">{t('contactName')}</span>
                                <input
                                  className="field"
                                  value={editContactName}
                                  onChange={(e) => setEditContactName(e.target.value)}
                                  placeholder={t('contactName')}
                                  autoComplete="off"
                                />
                              </label>
                              <label className="block">
                                <span className="label">{t('contactPhone')}</span>
                                <input
                                  className="field"
                                  type="tel"
                                  value={editContactPhone}
                                  onChange={(e) => setEditContactPhone(e.target.value)}
                                  placeholder={t('contactPhone')}
                                  autoComplete="off"
                                />
                              </label>
                            </div>
                            <button className="btn btn-dark mt-3" onClick={saveContact} disabled={busy}>
                              {t('saveContact')}
                            </button>
                          </div>

                          <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[#f7f4ec] p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="flex items-center gap-2 text-sm font-extrabold">
                                <Package size={16} /> {t('loadingTitle')}
                              </p>
                              {selectedVisible.loadedAt && (
                                <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-950">
                                  {t('tripLoadedBadge')} · {fmtDateTime(selectedVisible.loadedAt)}
                                </span>
                              )}
                            </div>
                            <label className="mt-3 block">
                              <span className="label">{t('cargoDescLabel')}</span>
                              <input
                                className="field"
                                value={editCargo}
                                onChange={(e) => setEditCargo(e.target.value)}
                                placeholder={t('cargoDescPh')}
                              />
                            </label>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <div className="space-y-2 rounded-xl border border-[var(--line)] bg-white p-3">
                                <label className="block">
                                  <span className="label text-[#0090d8]">{t('loadingAddressLabel')}</span>
                                  <input
                                    className="field"
                                    value={editLoadingAddress}
                                    onChange={(e) => setEditLoadingAddress(e.target.value)}
                                    placeholder={t('loadingAddressPh')}
                                  />
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                  <label className="block">
                                    <span className="label">{t('loadingDateLabel')}</span>
                                    <input
                                      type="date"
                                      className="field"
                                      value={editLoadingDate}
                                      onChange={(e) => setEditLoadingDate(e.target.value)}
                                    />
                                  </label>
                                  <label className="block">
                                    <span className="label">{t('loadingTimeLabel')}</span>
                                    <input
                                      className="field"
                                      value={editLoadingTime}
                                      onChange={(e) => setEditLoadingTime(e.target.value)}
                                      placeholder={t('loadingTimePh')}
                                    />
                                  </label>
                                </div>
                                {editLoadingAddress.trim() && (
                                  <a
                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(editLoadingAddress.trim())}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-xs font-bold text-[#0090d8] underline"
                                  >
                                    <Navigation size={12} /> {t('navToAddress')}
                                  </a>
                                )}
                              </div>

                              <div className="space-y-2 rounded-xl border border-[var(--line)] bg-white p-3">
                                <label className="block">
                                  <span className="label text-emerald-800">{t('unloadingAddressLabel')}</span>
                                  <input
                                    className="field"
                                    value={editUnloadingAddress}
                                    onChange={(e) => setEditUnloadingAddress(e.target.value)}
                                    placeholder={t('unloadingAddressPh')}
                                  />
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                  <label className="block">
                                    <span className="label">{t('unloadingDateLabel')}</span>
                                    <input
                                      type="date"
                                      className="field"
                                      value={editUnloadingDate}
                                      onChange={(e) => setEditUnloadingDate(e.target.value)}
                                    />
                                  </label>
                                  <label className="block">
                                    <span className="label">{t('unloadingTimeLabel')}</span>
                                    <input
                                      className="field"
                                      value={editUnloadingTime}
                                      onChange={(e) => setEditUnloadingTime(e.target.value)}
                                      placeholder={t('unloadingTimePh')}
                                    />
                                  </label>
                                </div>
                                {editUnloadingAddress.trim() && (
                                  <a
                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(editUnloadingAddress.trim())}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 underline"
                                  >
                                    <Navigation size={12} /> {t('navToAddress')}
                                  </a>
                                )}
                              </div>
                            </div>
                            <button className="btn btn-dark mt-3" onClick={saveScheduleHandler} disabled={busy}>
                              {t('saveSchedule')}
                            </button>
                          </div>

                          {isEmployer && (
                            <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[#f7f4ec] p-4">
                              <p className="text-sm font-extrabold">{t('editDetails')}</p>
                              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                                <label className="block">
                                  <span className="label">{t('tripNumber')}</span>
                                  <input
                                    className="field"
                                    inputMode="numeric"
                                    value={editTripNumber}
                                    onChange={(e) => setEditTripNumber(e.target.value)}
                                  />
                                </label>
                                <div>
                                  <span className="label">{t('driver')}</span>
                                  <NameAutocomplete
                                    value={editDriver}
                                    onChange={setEditDriver}
                                    names={hints.drivers.map((d) => d.name)}
                                    placeholder={t('name')}
                                    ariaLabel={t('driver')}
                                    hint={t('typeToFindName')}
                                    emptyText={t('noNameFound')}
                                  />
                                </div>
                                <div>
                                  <span className="label">{t('plate')}</span>
                                  <NameAutocomplete
                                    value={editPlate}
                                    onChange={setEditPlate}
                                    names={hints.plates}
                                    placeholder={t('plate')}
                                    ariaLabel={t('plate')}
                                    hint={t('typeToFind')}
                                    emptyText={t('noMatch')}
                                  />
                                </div>
                              </div>
                              <button className="btn btn-dark mt-3" onClick={saveTripDetails} disabled={busy}>
                                {t('saveDetails')}
                              </button>
                            </div>
                          )}

                          {isSharingLocation && (
                            <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium">
                              {t('locForDriver')}
                            </p>
                          )}
                          {sharingError && (
                            <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
                              {sharingError}
                            </p>
                          )}
                          {selectedVisible.locationLat !== null && selectedVisible.locationLng !== null && (
                            <p className="mt-4 rounded-xl bg-[#eef6fb] px-3 py-2 text-sm">
                              <strong>{t('lastLoc')}</strong>{' '}
                              {selectedVisible.locationAt && (
                                <span className="text-[var(--muted)]">
                                  {timeAgo(selectedVisible.locationAt)} · {fmtDateTime(selectedVisible.locationAt)}
                                </span>
                              )}
                              <span className="block text-[var(--muted)]">{t('lastLocNote')}</span>
                            </p>
                          )}
                        </div>

                        <div className="grid gap-6 p-5 sm:p-6 xl:grid-cols-2">
                          <div>
                            <h3 className="flex items-center gap-2 text-base font-extrabold">
                              <Truck size={18} /> {t('stops')}
                            </h3>
                            {selectedVisible.stops.length === 0 ? (
                              <p className="mt-3 text-sm text-[var(--muted)]">{t('noStops')}</p>
                            ) : (
                              <ol className="mt-3 space-y-2">
                                {selectedVisible.stops.map((s, i) => (
                                  <li
                                    key={s.id}
                                    className="flex items-start justify-between gap-2 rounded-xl bg-[#f7f4ec] px-3 py-2"
                                  >
                                    <span>
                                      <span className="mono mr-2 text-xs font-bold">
                                        {String(i + 1).padStart(2, '0')}
                                      </span>
                                      <span className="font-semibold [overflow-wrap:anywhere]">{s.place}</span>
                                      {s.note && (
                                        <span className="block text-sm text-[var(--muted)] [overflow-wrap:anywhere]">
                                          {s.note}
                                        </span>
                                      )}
                                    </span>
                                    {isEmployer && (
                                      <button
                                        className="shrink-0 p-1 text-[var(--muted)]"
                                        onClick={() => removeStopHandler(s.id)}
                                        aria-label={`${t('delete')} ${s.place}`}
                                      >
                                        <X size={16} />
                                      </button>
                                    )}
                                  </li>
                                ))}
                              </ol>
                            )}
                            <div className="mt-4 space-y-3 border-t border-dashed border-[var(--line)] pt-4">
                              <label className="block">
                                <span className="label">{t('newStop')}</span>
                                <input
                                  className="field"
                                  value={stopPlace}
                                  onChange={(e) => setStopPlace(e.target.value)}
                                  placeholder={t('newStop')}
                                />
                              </label>
                              <input
                                className="field"
                                value={stopNote}
                                onChange={(e) => setStopNote(e.target.value)}
                                placeholder={t('stopNote')}
                              />
                              <button
                                className="btn btn-ghost"
                                onClick={addStopHandler}
                                disabled={!stopPlace.trim() || busy}
                              >
                                <Plus size={16} /> {t('addStop')}
                              </button>
                            </div>
                          </div>

                          <div>
                            <h3 className="flex items-center gap-2 text-base font-extrabold">
                              <MessageSquare size={18} /> {t('comments')}
                            </h3>
                            {selectedVisible.comments.length === 0 ? (
                              <p className="mt-3 text-sm text-[var(--muted)]">{t('noComments')}</p>
                            ) : (
                              <ul className="mt-3 space-y-2">
                                {selectedVisible.comments.map((c) => (
                                  <li
                                    key={c.id}
                                    className="flex items-start justify-between gap-2 rounded-xl bg-[#eef6fb] px-3 py-2"
                                  >
                                    <span>
                                      <span className="font-semibold [overflow-wrap:anywhere]">
                                        {c.authorName}
                                      </span>
                                      <span className="block text-sm [overflow-wrap:anywhere]">{c.text}</span>
                                      <span className="block text-xs text-[var(--muted)]">
                                        {fmtDateTime(c.createdAt)}
                                      </span>
                                    </span>
                                    {isEmployer && (
                                      <button
                                        className="shrink-0 p-1 text-[var(--muted)]"
                                        onClick={() => removeCommentHandler(c.id)}
                                        aria-label={t('delete')}
                                      >
                                        <X size={16} />
                                      </button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="mt-4 space-y-3 border-t border-dashed border-[var(--line)] pt-4">
                              <label className="block">
                                <span className="label">{t('newComment')}</span>
                                <textarea
                                  className="field"
                                  rows={2}
                                  value={commentText}
                                  onChange={(e) => setCommentText(e.target.value)}
                                  placeholder={t('newComment')}
                                />
                              </label>
                              <button
                                className="btn btn-ghost"
                                onClick={addCommentHandler}
                                disabled={!commentText.trim() || busy}
                              >
                                <Plus size={16} /> {t('addComment')}
                              </button>
                            </div>
                          </div>

                          {isEmployer && (
                            <div>
                              <h3 className="flex items-center gap-2 text-base font-extrabold">
                                <TriangleAlert size={18} /> {t('fines')}
                              </h3>
                              {selectedVisible.fines.length === 0 ? (
                                <p className="mt-3 text-sm text-[var(--muted)]">{t('noFines')}</p>
                              ) : (
                                <ul className="mt-3 space-y-2">
                                  {selectedVisible.fines.map((f) => (
                                    <li
                                      key={f.id}
                                      className="flex items-start justify-between gap-2 rounded-xl bg-[#fdf0ee] px-3 py-2"
                                    >
                                      <span>
                                        <span className="font-semibold [overflow-wrap:anywhere]">
                                          {f.description}
                                        </span>
                                        <span className="block text-sm text-[var(--muted)]">
                                          {f.fineDate ? fmtDate(f.fineDate) : t('noDate')} ·{' '}
                                          <span className="mono font-semibold text-[var(--ink)]">
                                            {fmtMoney(f.amountCents)}
                                          </span>
                                        </span>
                                      </span>
                                      <button
                                        className="shrink-0 p-1 text-[var(--muted)]"
                                        onClick={() => removeFineHandler(f.id)}
                                        aria-label={`${t('delete')} ${f.description}`}
                                      >
                                        <X size={16} />
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {selectedVisible.fines.length > 0 && (
                                <p className="mt-2 text-sm">
                                  <strong>{t('totalFines')}</strong>{' '}
                                  <span className="mono">{fmtMoney(fineTotal)}</span>
                                </p>
                              )}
                              <div className="mt-4 grid gap-3 border-t border-dashed border-[var(--line)] pt-4 sm:grid-cols-2">
                                <label className="block sm:col-span-2">
                                  <span className="label">{t('fineDesc')}</span>
                                  <input
                                    className="field"
                                    value={fineDesc}
                                    onChange={(e) => setFineDesc(e.target.value)}
                                    placeholder={t('fineDesc')}
                                  />
                                </label>
                                <label className="block">
                                  <span className="label">{t('amount')}</span>
                                  <input
                                    className="field"
                                    inputMode="decimal"
                                    value={fineAmount}
                                    onChange={(e) => setFineAmount(e.target.value)}
                                    placeholder="0,00"
                                  />
                                </label>
                                <label className="block">
                                  <span className="label">{t('fineDate')}</span>
                                  <input
                                    type="date"
                                    className="field"
                                    value={fineDate}
                                    onChange={(e) => setFineDate(e.target.value)}
                                  />
                                </label>
                                <button
                                  className="btn btn-ghost justify-self-start sm:col-span-2"
                                  onClick={addFineHandler}
                                  disabled={!fineDesc.trim() || !fineAmount || busy}
                                >
                                  <Plus size={16} /> {t('addFine')}
                                </button>
                              </div>
                            </div>
                          )}

                          {isEmployer && (
                            <div className="rounded-2xl border border-[var(--line)] bg-[#fffdf8] p-4">
                              <h3 className="flex items-center gap-2 text-base font-extrabold">
                                <FileText size={18} /> {t('invoiceH')}
                              </h3>
                              {selectedVisible.invoice ? (
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  <span
                                    className={`pill ${
                                      selectedVisible.invoice.status === 'betaald' ? 'pill-paid' : 'pill-open'
                                    }`}
                                  >
                                    {invoiceLabel[selectedVisible.invoice.status]}
                                  </span>
                                  <span className="mono text-xl font-bold">
                                    {fmtMoney(selectedVisible.invoice.amountCents)}
                                  </span>
                                  <span className="text-xs text-[var(--muted)]">
                                    excl. BTW ({selectedVisible.invoice.vatPercent ?? 21}%)
                                  </span>
                                  {selectedVisible.invoice.reference && (
                                    <span className="text-sm text-[var(--muted)] [overflow-wrap:anywhere]">
                                      · {selectedVisible.invoice.reference}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <p className="mt-3 text-sm text-[var(--muted)]">{t('invNoInv')}</p>
                              )}
                              <div className="mt-4 space-y-3">
                                <div className="grid gap-3 sm:grid-cols-3">
                                  <label className="block">
                                    <span className="label">{t('amount')} (excl. BTW)</span>
                                    <input
                                      className="field"
                                      inputMode="decimal"
                                      value={invAmount}
                                      onChange={(e) => setInvAmount(e.target.value)}
                                      placeholder="0,00"
                                    />
                                  </label>
                                  <label className="block">
                                    <span className="label">{t('invoiceVatLabel')}</span>
                                    <select
                                      className="field"
                                      value={invVatPercent}
                                      onChange={(e) => setInvVatPercent(Number(e.target.value))}
                                    >
                                      <option value={21}>21% BTW</option>
                                      <option value={9}>9% BTW</option>
                                      <option value={0}>0% BTW</option>
                                    </select>
                                  </label>
                                  <label className="block">
                                    <span className="label">{t('reference')}</span>
                                    <input
                                      className="field"
                                      value={invRef}
                                      onChange={(e) => setInvRef(e.target.value)}
                                      placeholder={t('reference')}
                                    />
                                  </label>
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <label className="block">
                                    <span className="label">{t('invoiceEmailLabel')}</span>
                                    <input
                                      type="email"
                                      className="field"
                                      value={invEmail}
                                      onChange={(e) => setInvEmail(e.target.value)}
                                      placeholder="facturen@opdrachtgever.nl"
                                    />
                                  </label>
                                  <label className="block">
                                    <span className="label">{t('invoiceDueDateLabel')}</span>
                                    <input
                                      type="date"
                                      className="field"
                                      value={invDueDate}
                                      onChange={(e) => setInvDueDate(e.target.value)}
                                    />
                                  </label>
                                </div>
                                <label className="block">
                                  <span className="label">{t('invoiceNoteLabel')}</span>
                                  <input
                                    className="field"
                                    value={invNote}
                                    onChange={(e) => setInvNote(e.target.value)}
                                    placeholder={selectedVisible.cargoDescription || t('invoiceNoteLabel')}
                                  />
                                </label>
                                {(() => {
                                  const excl = euroToCents(invAmount) ?? 0;
                                  const vat = Math.round((excl * invVatPercent) / 100);
                                  const incl = excl + vat;
                                  return excl > 0 ? (
                                    <div className="rounded-xl bg-[#f7f4ec] px-3 py-2 text-xs">
                                      <span>Excl. BTW: <strong className="mono">{fmtMoney(excl)}</strong></span>
                                      <span className="mx-2">·</span>
                                      <span>BTW ({invVatPercent}%): <strong className="mono">{fmtMoney(vat)}</strong></span>
                                      <span className="mx-2">·</span>
                                      <span>Incl. BTW: <strong className="mono">{fmtMoney(incl)}</strong></span>
                                    </div>
                                  ) : null;
                                })()}
                                <div className="flex flex-col gap-2 sm:flex-row" role="group" aria-label={t('invoiceH')}>
                                  <button
                                    className={`btn flex-1 ${invStatus === 'open' ? 'btn-dark' : 'btn-ghost'}`}
                                    onClick={() => setInvStatus('open')}
                                  >
                                    {t('statusOpen')}
                                  </button>
                                  <button
                                    className={`btn flex-1 ${invStatus === 'verstuurd' ? 'btn-dark' : 'btn-ghost'}`}
                                    onClick={() => setInvStatus('verstuurd')}
                                  >
                                    {t('statusSent')}
                                  </button>
                                  <button
                                    className={`btn flex-1 ${invStatus === 'betaald' ? 'btn-dark' : 'btn-ghost'}`}
                                    onClick={() => setInvStatus('betaald')}
                                  >
                                    {t('statusPaid')}
                                  </button>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    className="btn btn-primary"
                                    onClick={saveInvoiceHandler}
                                    disabled={!invAmount || busy}
                                  >
                                    {t('saveInv')}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-dark"
                                    onClick={() => setShowInvoiceModal(true)}
                                    disabled={(!invAmount && !selectedVisible.invoice) || busy}
                                  >
                                    <Printer size={16} /> {t('invoiceBuilderBtn')}
                                  </button>
                                  {selectedVisible.invoice && (
                                    <>
                                      <button
                                        className="btn btn-ghost"
                                        onClick={() => setInvoiceQuick('verstuurd')}
                                        disabled={busy || selectedVisible.invoice.status === 'verstuurd'}
                                      >
                                        {t('setSent')}
                                      </button>
                                      <button
                                        className="btn btn-ghost"
                                        onClick={() => setInvoiceQuick('betaald')}
                                        disabled={busy || selectedVisible.invoice.status === 'betaald'}
                                      >
                                        {t('setPaid')}
                                      </button>
                                      <button
                                        className="btn btn-ghost"
                                        onClick={() => setInvoiceQuick('open')}
                                        disabled={busy || selectedVisible.invoice.status === 'open'}
                                      >
                                        {t('setOpen')}
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          <div className="rounded-2xl border border-[var(--line)] bg-[#fffdf8] p-4">
                            <h3 className="flex items-center gap-2 text-base font-extrabold">
                              <Upload size={18} /> {t('docs')}
                            </h3>
                            {selectedVisible.documents.length === 0 ? (
                              <p className="mt-3 text-sm text-[var(--muted)]">{t('noDocs')}</p>
                            ) : (
                              <ul className="mt-3 space-y-2">
                                {selectedVisible.documents.map((d) => (
                                  <li
                                    key={d.id}
                                    className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2"
                                  >
                                    <button
                                      className="min-w-0 text-left font-semibold underline [overflow-wrap:anywhere]"
                                      onClick={() => setPreviewDoc(d)}
                                    >
                                      {d.fileName}
                                    </button>
                                    {isEmployer && (
                                      <button
                                        className="shrink-0 p-1 text-[var(--muted)]"
                                        onClick={() => removeDoc(d.id)}
                                        aria-label={`${t('delete')} ${d.fileName}`}
                                      >
                                        <X size={16} />
                                      </button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                            <label className="mt-4 block">
                              <span className="label">{t('chooseFile')}</span>
                              <input
                                className="field"
                                type="file"
                                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
                                onChange={(e) => {
                                  onFile(e.target.files?.[0]);
                                  e.target.value = '';
                                }}
                                disabled={uploading}
                              />
                            </label>
                            {uploading && <p className="mt-2 text-sm text-[var(--muted)]">{t('uploading')}</p>}
                          </div>

                          <div className="rounded-2xl border border-[var(--line)] bg-[#fffdf8] p-4">
                            <h3 className="flex items-center gap-2 text-base font-extrabold">
                              <FileText size={18} /> {t('signatureH')}
                            </h3>
                            <p className="mt-1 text-sm text-[var(--muted)]">{t('signatureDesc')}</p>
                            {(selectedVisible.signatures ?? []).length === 0 ? (
                              <p className="mt-3 text-sm text-[var(--muted)]">{t('signatureNone')}</p>
                            ) : (
                              <ul className="mt-3 space-y-2">
                                {(selectedVisible.signatures ?? []).map((s) => (
                                  <li key={s.id} className="rounded-xl bg-white px-3 py-2">
                                    <p className="font-bold [overflow-wrap:anywhere]">{s.customerName}</p>
                                    {s.note && <p className="text-sm [overflow-wrap:anywhere]">{s.note}</p>}
                                    <SignatureAddress
                                      tripId={selectedVisible.id}
                                      sig={s}
                                      isEmployer={isEmployer}
                                      t={t}
                                      onSaved={(updated) => {
                                        setTrips((p) =>
                                          p.map((tt) =>
                                            tt.id === selectedVisible.id
                                              ? {
                                                  ...tt,
                                                  signatures: (tt.signatures ?? []).map((x) =>
                                                    x.id === updated.id ? updated : x
                                                  ),
                                                }
                                              : tt
                                          )
                                        );
                                        setNotice(t('signatureAddressSaved'));
                                      }}
                                    />
                                    <dl className="mt-1 space-y-0.5 text-sm">
                                      <div className="flex flex-wrap gap-x-2">
                                        <dt className="w-24 shrink-0 text-[var(--muted)]">{t('signatureTime')}:</dt>
                                        <dd className="font-bold">{fmtTime(s.signedAt)}</dd>
                                      </div>
                                      <div className="flex flex-wrap gap-x-2">
                                        <dt className="w-24 shrink-0 text-[var(--muted)]">{t('date')}:</dt>
                                        <dd className="font-bold">{fmtDate(s.signedAt.slice(0, 10))}</dd>
                                      </div>
                                    </dl>
                                    {s.latitude !== null && s.longitude !== null ? (
                                      (() => {
                                        const streetHouse = [s.street, s.houseNumber].filter(Boolean).join(' ');
                                        const postcodePlace = [s.postcode, s.placeName].filter(Boolean).join(' ');
                                        const formattedLoc = [streetHouse, postcodePlace].filter(Boolean).join(', ');
                                        return (
                                          <>
                                            {formattedLoc && (
                                              <p className="mt-1 text-sm font-bold">
                                                <span className="font-normal text-[var(--muted)]">
                                                  {t('signatureGps')}:{' '}
                                                </span>
                                                <span className="[overflow-wrap:anywhere]">{formattedLoc}</span>
                                              </p>
                                            )}
                                            <p className="mono text-xs text-[var(--muted)]">
                                              {!formattedLoc ? `${t('signatureGps')}: ` : ''}
                                              {s.latitude.toFixed(5)}, {s.longitude.toFixed(5)}
                                              {s.accuracyMeters !== null
                                                ? ` · ${t('accuracyLabel')}: ± ${Math.round(s.accuracyMeters)} m`
                                                : ''}
                                            </p>
                                            <a
                                              className="mt-1 inline-block text-sm font-bold underline"
                                              href={mapsDirectionsUrl({
                                                label: formattedLoc || s.customerName,
                                                lat: s.latitude,
                                                lng: s.longitude,
                                              })}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                            >
                                              Directions
                                            </a>
                                          </>
                                        );
                                      })()
                                    ) : (
                                      <p className="text-sm text-[var(--muted)]">{t('signatureNoGps')}</p>
                                    )}
                                    {s.imageDataUrl && (
                                      <div className="mt-2">
                                        <img
                                          src={s.imageDataUrl}
                                          alt={`${t('signatureH')}: ${s.customerName}`}
                                          className="h-20 w-auto max-w-full rounded-lg border border-[var(--line)] bg-white object-contain"
                                        />
                                      </div>
                                    )}
                                    {isEmployer && (
                                      <button
                                        className="mt-1 flex items-center gap-1 text-sm text-[var(--muted)]"
                                        onClick={() => removeSignature(s.id)}
                                        aria-label={`${t('delete')} ${s.customerName}`}
                                      >
                                        <X size={16} /> {t('delete')}
                                      </button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="mt-4 space-y-3 border-t border-dashed border-[var(--line)] pt-4">
                              <label className="block">
                                <span className="label">{t('signatureName')}</span>
                                <input
                                  className="field"
                                  value={sigCustomer}
                                  onChange={(e) => setSigCustomer(e.target.value)}
                                  placeholder={t('signatureName')}
                                  autoComplete="off"
                                />
                              </label>
                              <label className="block">
                                <span className="label">{t('signatureNote')}</span>
                                <input
                                  className="field"
                                  value={sigNote}
                                  onChange={(e) => setSigNote(e.target.value)}
                                  placeholder={t('signatureNote')}
                                />
                              </label>
                              {signatureGated && (
                                <div
                                  role="alert"
                                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900"
                                >
                                  <span>
                                    {!isSharingLocation
                                      ? t('gpsOffBanner')
                                      : sharingError || t('signatureGpsWaiting')}
                                  </span>
                                  <button type="button" className="btn btn-dark shrink-0" onClick={activateDriverGps}>
                                    <MapPin size={16} /> {t('gpsActivateBtn')}
                                  </button>
                                </div>
                              )}
                              <SignaturePad
                                canvasRef={sigCanvasRef}
                                hasStrokeRef={sigStrokeRef}
                                onStroke={() => setSigHasStroke(sigStrokeRef.current)}
                                clearLabel={t('signatureClear')}
                                drawLabel={t('signatureDraw')}
                              />
                              <button
                                className="btn btn-primary"
                                onClick={saveSignature}
                                disabled={!sigCustomer.trim() || !sigHasStroke || sigSaving}
                              >
                                {sigSaving ? t('signatureSaving') : t('signatureSave')}
                              </button>
                            </div>
                          </div>

                          {isEmployer && (
                            <div className="rounded-2xl border border-[var(--line)] bg-[#fffdf8] p-4">
                              <h3 className="flex items-center gap-2 text-base font-extrabold">
                                <MapPin size={18} /> {t('routeH')}
                              </h3>
                              <p className="mt-1 text-sm text-[var(--muted)]">{t('routeDesc')}</p>
                              <p className="mt-1 text-sm text-[var(--muted)]">{t('routeEvery5')}</p>
                              {!routeLoading && routePoints.length > 0 && (
                                <RouteMap t={t} fmtDateTime={fmtDateTime} points={routePoints} />
                              )}
                              {routeLoading ? (
                                <p className="mt-3 text-sm text-[var(--muted)]">{t('loading')}</p>
                              ) : routePoints.length === 0 ? (
                                <p className="mt-3 text-sm text-[var(--muted)]">{t('routeEmpty')}</p>
                              ) : (
                                <>
                                  <div className="mt-3 rounded-xl bg-white px-3 py-2 text-sm">
                                    <p className="font-bold">
                                      {routePoints.length}{' '}
                                      {routePoints.length === 1 ? t('routePoint') : t('routePoints')} ·{' '}
                                      {routePoints[0] && fmtDateTime(routePoints[0].recordedAt)} –{' '}
                                      {fmtDateTime(routePoints[routePoints.length - 1].recordedAt)}
                                    </p>
                                    <p className="mt-1 text-[var(--muted)]">
                                      {t('routeDuration')}:{' '}
                                      {routeStats ? formatDuration(routeStats.durationMs) : '—'} ·{' '}
                                      {t('routeDistance')}:{' '}
                                      {routeStats ? `${routeStats.totalKm.toFixed(1)} km` : '—'} · {t('routeMax')}:{' '}
                                      {routeStats ? `${Math.round(routeStats.max)} km/u` : '—'} · {t('routeAvg')}:{' '}
                                      {routeStats ? `${Math.round(routeStats.avg)} km/u` : '—'}
                                    </p>
                                  </div>
                                  <ol className="mt-3 max-h-64 space-y-1 overflow-y-auto">
                                    {routePoints.map((p, i) => (
                                      <li
                                        key={p.id}
                                        className="flex flex-wrap justify-between gap-2 rounded-lg bg-white px-3 py-1.5 text-sm"
                                      >
                                        <span>
                                          {i + 1}. {t('routePoint')} · {fmtDateTime(p.recordedAt)}
                                          {i > 0 && routeStats
                                            ? ` · +${formatDuration(
                                                new Date(p.recordedAt).getTime() - routeStats.start
                                              )} · ${(routeStats.cumulative[i] ?? 0).toFixed(1)} km`
                                            : ''}
                                          <span className="mono block text-[var(--muted)]">
                                            {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}
                                          </span>
                                        </span>
                                        <span className="mono font-semibold">
                                          {p.speedKmh === null ? t('noSpeed') : `${p.speedKmh} km/u`}
                                        </span>
                                      </li>
                                    ))}
                                  </ol>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    )}
                  </section>
                </div>
                ))}

              <WeeklyStatsSection
                trips={visibleTrips}
                driverNames={hints.drivers.map((d) => d.name)}
                isEmployer={Boolean(isEmployer)}
                currentDriverName={session?.name}
                locale={locale}
                t={t}
                open={isEmployer ? employerPanels.stats : undefined}
                onToggleOpen={isEmployer ? () => setEmployerPanel('stats', !employerPanels.stats) : undefined}
                onCreateTrip={openNew}
                onSelectDriver={
                  isEmployer
                    ? (driverName) => {
                        setQDriver(driverName);
                        setQTripStatus('alle');
                        setQStatus('alle');
                        setShowCompletedOverview(false);
                        setEmployerPanel('filters', true);
                        setEmployerPanel('trips', true);
                        document.getElementById('filters-section')?.scrollIntoView({ behavior: 'smooth' });
                      }
                    : undefined
                }
              />
            </>
          )}
        </main>

        {showStartTrip !== null && session && !(isDriver && !isSharingLocation) && !pushMandatoryGate && !isCustomer && (
          <div className="no-print fixed inset-0 z-50 overflow-y-auto bg-black/60 pt-[max(1rem,var(--safe-area-inset-top))] pb-6">
            <div className="mx-auto flex min-h-full max-w-lg items-center justify-center px-4">
              <div className="card w-full p-6 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-black">{t('startTripTitle')}</h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Rit {trips.find((tt) => tt.id === showStartTrip)?.tripNumber} ·{' '}
                      {trips.find((tt) => tt.id === showStartTrip)
                        ? fmtDate(trips.find((tt) => tt.id === showStartTrip)!.tripDate)
                        : ''}{' '}
                      · {session.name}
                    </p>
                  </div>
                  <button
                    className="rounded-full border border-[var(--line)] p-2"
                    onClick={() => setShowStartTrip(null)}
                    aria-label={t('cancel')}
                  >
                    <X size={18} />
                  </button>
                </div>
                <p className="mt-3 text-sm text-[var(--muted)]">{t('startTripHint')}</p>
                <div className="mt-5 space-y-4">
                  <div>
                    <span className="label">{t('plate')}</span>
                    <NameAutocomplete
                      value={startPlate}
                      onChange={setStartPlate}
                      names={hints.plates}
                      placeholder={t('plate')}
                      ariaLabel={t('plate')}
                      hint={t('typeToFind')}
                      emptyText={t('noMatch')}
                    />
                    {hints.plates.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {hints.plates.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setStartPlate(p)}
                            aria-pressed={startPlate.trim().toUpperCase() === p.toUpperCase()}
                            className={`mono rounded-full border px-3 py-2 text-sm font-bold uppercase ${
                              startPlate.trim().toUpperCase() === p.toUpperCase()
                                ? 'border-[var(--ink)] bg-[var(--ink)] text-white'
                                : 'border-[var(--line)] bg-white'
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    )}
                    {startPlate.trim() &&
                      !hints.plates.some((p) => p.toUpperCase() === startPlate.trim().toUpperCase()) && (
                        <button
                          className="btn btn-ghost mt-2"
                          onClick={() => addDriverPlate(startPlate)}
                          disabled={busy}
                        >
                          <Plus size={16} /> {startPlate.trim().toUpperCase()} — {t('addPlateBtn')}
                        </button>
                      )}
                  </div>
                  <div>
                    <span className="label">{t('client')}</span>
                    <NameAutocomplete
                      value={startClient}
                      onChange={setStartClient}
                      names={hints.clients}
                      placeholder={t('clientPh')}
                      ariaLabel={t('client')}
                      hint={t('typeToFind')}
                      emptyText={t('noMatch')}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="label">{t('contactName')}</span>
                      <input
                        className="field"
                        value={startContactName}
                        onChange={(e) => setStartContactName(e.target.value)}
                        placeholder={t('contactName')}
                        autoComplete="off"
                      />
                    </label>
                    <label className="block">
                      <span className="label">{t('contactPhone')}</span>
                      <input
                        className="field"
                        type="tel"
                        value={startContactPhone}
                        onChange={(e) => setStartContactPhone(e.target.value)}
                        placeholder={t('contactPhone')}
                        autoComplete="off"
                      />
                    </label>
                  </div>
                  {startError && (
                    <p role="alert" className="text-sm text-[var(--danger)]">
                      {startError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      className="btn btn-primary flex-1"
                      onClick={doStartTrip}
                      disabled={
                        !startPlate.trim() ||
                        !startClient.trim() ||
                        !startContactName.trim() ||
                        !startContactPhone.trim() ||
                        busy
                      }
                    >
                      <Truck size={17} /> {t('startTrip')}
                    </button>
                    <button className="btn btn-ghost" onClick={() => setShowStartTrip(null)}>
                      {t('cancel')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {showNew && session && !(isDriver && !isSharingLocation) && !pushMandatoryGate && !isCustomer && (
          <div className="no-print fixed inset-0 z-50 overflow-y-auto bg-black/60 pt-[max(1rem,var(--safe-area-inset-top))] pb-6">
            <div className="mx-auto flex min-h-full max-w-2xl items-center justify-center px-4">
              <div className="card w-full p-6 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-black">
                      {t('newTripT')} {nextTripNumber}
                    </h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {t('client')}: {t('clientPh')}
                    </p>
                  </div>
                  <button
                    className="rounded-full border border-[var(--line)] p-2"
                    onClick={() => setShowNew(false)}
                    aria-label={t('cancel')}
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="mt-5 space-y-4">
                  {isEmployer ? (
                    <div>
                      <span className="label">{t('driver')}</span>
                      <NameAutocomplete
                        value={newDriver}
                        onChange={setNewDriver}
                        names={hints.drivers.map((d) => d.name)}
                        placeholder={t('name')}
                        ariaLabel={t('driver')}
                        hint={t('typeToFindName')}
                        emptyText={t('noNameFound')}
                      />
                    </div>
                  ) : (
                    <p className="rounded-xl bg-[#f7f4ec] px-3 py-2 text-sm">
                      <strong>{t('driver')}:</strong> {session.name}
                    </p>
                  )}
                  <div>
                    <span className="label">{t('plate')}</span>
                    <NameAutocomplete
                      value={newPlate}
                      onChange={setNewPlate}
                      names={hints.plates}
                      placeholder={t('plate')}
                      ariaLabel={t('plate')}
                      hint={t('typeToFind')}
                      emptyText={t('noMatch')}
                    />
                  </div>
                  <p className="text-sm text-[var(--muted)]">
                    {isEmployer ? t('plateOptional') : t('plateRequired')}
                  </p>
                  <div>
                    <span className="label">{t('client')}</span>
                    <NameAutocomplete
                      value={newClient}
                      onChange={setNewClient}
                      names={hints.clients}
                      placeholder={t('clientPh')}
                      ariaLabel={t('client')}
                      hint={t('typeToFind')}
                      emptyText={t('noMatch')}
                    />
                  </div>
                  <div>
                    <span className="label">{t('contactPerson')}</span>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="label">{t('contactName')}</span>
                        <input
                          className="field"
                          value={newContactName}
                          onChange={(e) => setNewContactName(e.target.value)}
                          placeholder={t('contactName')}
                          autoComplete="off"
                        />
                      </label>
                      <label className="block">
                        <span className="label">{t('contactPhone')}</span>
                        <input
                          className="field"
                          type="tel"
                          value={newContactPhone}
                          onChange={(e) => setNewContactPhone(e.target.value)}
                          placeholder={t('contactPhone')}
                          autoComplete="off"
                        />
                      </label>
                    </div>
                  </div>
                  <label className="block">
                    <span className="label">{t('cargoDescLabel')}</span>
                    <input
                      className="field"
                      value={newCargo}
                      onChange={(e) => setNewCargo(e.target.value)}
                      placeholder={t('cargoDescPh')}
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3">
                      <label className="block">
                        <span className="label text-[#0090d8]">{t('loadingAddressLabel')}</span>
                        <input
                          className="field"
                          value={newLoadingAddress}
                          onChange={(e) => setNewLoadingAddress(e.target.value)}
                          placeholder={t('loadingAddressPh')}
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="label">{t('loadingDateLabel')}</span>
                          <input
                            type="date"
                            className="field"
                            value={newLoadingDate}
                            onChange={(e) => setNewLoadingDate(e.target.value)}
                          />
                        </label>
                        <label className="block">
                          <span className="label">{t('loadingTimeLabel')}</span>
                          <input
                            className="field"
                            value={newLoadingTime}
                            onChange={(e) => setNewLoadingTime(e.target.value)}
                            placeholder={t('loadingTimePh')}
                          />
                        </label>
                      </div>
                    </div>
                    <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3">
                      <label className="block">
                        <span className="label text-emerald-800">{t('unloadingAddressLabel')}</span>
                        <input
                          className="field"
                          value={newUnloadingAddress}
                          onChange={(e) => setNewUnloadingAddress(e.target.value)}
                          placeholder={t('unloadingAddressPh')}
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="label">{t('unloadingDateLabel')}</span>
                          <input
                            type="date"
                            className="field"
                            value={newUnloadingDate}
                            onChange={(e) => setNewUnloadingDate(e.target.value)}
                          />
                        </label>
                        <label className="block">
                          <span className="label">{t('unloadingTimeLabel')}</span>
                          <input
                            className="field"
                            value={newUnloadingTime}
                            onChange={(e) => setNewUnloadingTime(e.target.value)}
                            placeholder={t('unloadingTimePh')}
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                  {isEmployer ? (
                    <label className="block">
                      <span className="label">{t('date')}</span>
                      <input
                        type="date"
                        className="field"
                        value={newDate}
                        onChange={(e) => setNewDate(e.target.value)}
                      />
                    </label>
                  ) : (
                    <p className="rounded-xl bg-[#f7f4ec] px-3 py-2 text-sm">
                      <strong>{t('date')}:</strong> {fmtDate(newDate)}
                    </p>
                  )}
                  {formError && (
                    <p role="alert" className="text-sm text-[var(--danger)]">
                      {formError}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      className="btn btn-primary flex-1"
                      onClick={createTrip}
                      disabled={!newDate || busy || (isDriver && !newPlate.trim())}
                    >
                      {t('newTripT')} {nextTripNumber} {t('addTripB')}
                    </button>
                    <button className="btn btn-ghost" onClick={() => setShowNew(false)}>
                      {t('cancel')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {showInvoiceModal && selectedVisible && isEmployer && (
          <InvoiceModal
            trip={selectedVisible}
            amountCents={euroToCents(invAmount) ?? selectedVisible.invoice?.amountCents ?? 0}
            vatPercent={invVatPercent}
            reference={invRef.trim()}
            customerEmail={invEmail.trim()}
            invoiceNote={invNote.trim()}
            dueDate={invDueDate}
            fmtDate={fmtDate}
            onMarkSent={async () => {
              if (selectedVisible.invoice) {
                await setInvoiceQuick('verstuurd');
                return;
              }
              const cents = euroToCents(invAmount);
              if (cents === null) return;
              const inv = await setInvoice(selectedVisible.id, cents, 'verstuurd', invRef.trim(), {
                vatPercent: invVatPercent,
                customerEmail: invEmail.trim(),
                invoiceNote: invNote.trim(),
                dueDate: invDueDate,
              });
              setInvStatus('verstuurd');
              setTrips((p) => p.map((tt) => (tt.id === selectedVisible.id ? { ...tt, invoice: inv } : tt)));
              setNotice(invoiceLabel.verstuurd);
            }}
            onClose={() => setShowInvoiceModal(false)}
          />
        )}

        {previewDoc && (
          <div className="no-print fixed inset-0 z-50 overflow-y-auto bg-black/70 p-4">
            <div className="mx-auto flex min-h-full max-w-3xl items-center justify-center">
              <div className="card w-full p-5 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-black">{previewDoc.fileName}</h2>
                    <p className="text-xs text-[var(--muted)]">
                      {previewDoc.authorName} · {fmtDateTime(previewDoc.createdAt)}
                    </p>
                  </div>
                  <button
                    className="rounded-full border border-[var(--line)] p-2"
                    onClick={() => setPreviewDoc(null)}
                    aria-label={t('previewClose')}
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="mt-4 max-h-[70vh] overflow-auto rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-2">
                  {previewDoc.contentType.startsWith('image/') &&
                  /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(previewDoc.dataUrl) ? (
                    <img
                      src={previewDoc.dataUrl}
                      alt={previewDoc.fileName}
                      className="mx-auto max-h-[65vh] w-auto rounded-lg object-contain"
                    />
                  ) : /^data:(application\/pdf|text\/plain);base64,/i.test(previewDoc.dataUrl) ? (
                    <iframe
                      title={previewDoc.fileName}
                      src={previewDoc.dataUrl}
                      sandbox=""
                      className="h-[60vh] w-full rounded-lg bg-white"
                    />
                  ) : null}
                </div>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  {/^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf|text\/plain);base64,/i.test(
                    previewDoc.dataUrl
                  ) && (
                    <a
                      href={previewDoc.dataUrl}
                      download={previewDoc.fileName}
                      className="btn btn-primary"
                    >
                      <Download size={16} /> {t('downloadFile')}
                    </a>
                  )}
                  <button className="btn btn-ghost" onClick={() => setPreviewDoc(null)}>
                    {t('previewClose')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        <OfflineIndicator t={t} />
      </div>
    </MapsWrapper>
  );
}
