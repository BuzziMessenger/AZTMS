import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  Package,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { fetchTripLiveTracking } from '../tmsService';
import type { Trip, TripLiveTracking } from '../types';
import { CustomerTrackingMap, mapsDirectionsUrl } from './GoogleMapsViews';

function getShipmentStep(trip: Trip): {
  step: number;
  label: string;
  badgeClass: string;
  dotClass?: string;
} {
  if (trip.completedAt) {
    return { step: 4, label: 'Afgeleverd', badgeClass: 'pill pill-paid' };
  }
  if (trip.pausedAt) {
    return {
      step: 3,
      label: 'Onderweg · pauze',
      badgeClass: 'pill badge-pulse-active pulse-amber gap-1.5 bg-amber-100 text-amber-900',
      dotClass: 'bg-amber-600',
    };
  }
  if (trip.startedAt) {
    return {
      step: 3,
      label: 'Onderweg naar losadres',
      badgeClass: 'pill badge-pulse-active pulse-sky gap-1.5 bg-sky-100 text-sky-900',
      dotClass: 'bg-sky-600',
    };
  }
  if (trip.loadedAt) {
    return {
      step: 2,
      label: 'Goederen ingeladen',
      badgeClass: 'pill badge-pulse-active pulse-indigo gap-1.5 bg-indigo-100 text-indigo-900',
      dotClass: 'bg-indigo-600',
    };
  }
  return { step: 1, label: 'Ingepland', badgeClass: 'pill pill-none' };
}

export function CustomerPortal({
  clientName,
  trips,
  trackingVersion,
  t,
  fmtDate,
  fmtDateTime,
  timeAgo,
  onRefreshTrips,
}: {
  clientName: string;
  trips: Trip[];
  trackingVersion: number;
  t: (key: string) => string;
  fmtDate: (value: string) => string;
  fmtDateTime: (value: string) => string;
  timeAgo: (value: string | null) => string;
  onRefreshTrips: () => Promise<void>;
}) {
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [tracking, setTracking] = useState<TripLiveTracking | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);

  const selectedTrip = useMemo(
    () => trips.find((tr) => tr.id === selectedTripId) ?? trips[0] ?? null,
    [trips, selectedTripId]
  );

  useEffect(() => {
    if (!selectedTrip && trips.length > 0) {
      setSelectedTripId(trips[0].id);
    }
  }, [selectedTrip, trips]);

  const loadTracking = useCallback(async (tripId: string) => {
    setTrackingLoading(true);
    setTrackingError(null);
    try {
      const data = await fetchTripLiveTracking(tripId);
      setTracking(data);
    } catch (err) {
      setTrackingError(err instanceof Error ? err.message : 'Live locatie ophalen mislukt.');
    } finally {
      setTrackingLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedTrip) {
      setTracking(null);
      return;
    }
    void loadTracking(selectedTrip.id);
    const interval = window.setInterval(() => {
      if (!selectedTrip.completedAt) {
        void loadTracking(selectedTrip.id);
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [selectedTrip, trackingVersion, loadTracking]);

  const activeTripsCount = trips.filter((tr) => !tr.completedAt).length;
  const loadedTripsCount = trips.filter((tr) => tr.loadedAt && !tr.completedAt).length;
  const deliveredCount = trips.filter((tr) => Boolean(tr.completedAt)).length;

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="label">{t('customerPortalTitle')}</p>
            <h2 className="text-xl font-extrabold tracking-tight">
              {clientName} · {t('customerLiveTitle')}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              void onRefreshTrips();
              if (selectedTrip) void loadTracking(selectedTrip.id);
            }}
          >
            <RefreshCw size={15} /> {t('locationsRefreshNow')}
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3">
            <p className="label">Actieve ritten</p>
            <p className="mono text-2xl font-extrabold">{activeTripsCount}</p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[#fff4ec] p-3">
            <p className="label">Goederen ingeladen / onderweg</p>
            <p className="mono text-2xl font-extrabold text-[var(--accent-dark)]">{loadedTripsCount}</p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[#eef8f1] p-3">
            <p className="label">Afgeleverd</p>
            <p className="mono text-2xl font-extrabold text-emerald-900">{deliveredCount}</p>
          </div>
        </div>
      </section>

      {trips.length === 0 ? (
        <section className="card p-8 text-center">
          <Package className="mx-auto text-[var(--muted)]" size={32} />
          <p className="mt-3 font-bold">{t('customerNoTrips')}</p>
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-5">
            {trips.map((trip) => {
              const status = getShipmentStep(trip);
              const isSelected = selectedTrip?.id === trip.id;
              return (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => setSelectedTripId(trip.id)}
                  className={`trip-row ${isSelected ? 'active' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="mono text-base font-extrabold">Rit {trip.tripNumber}</span>
                      {trip.tripCode && (
                        <span className="mono ml-2 text-xs text-[var(--muted)]">{trip.tripCode}</span>
                      )}
                    </div>
                    <span className={status.badgeClass}>
                      {status.dotClass && (
                        <span className={`status-dot-pulse ${status.dotClass}`} aria-hidden="true" />
                      )}
                      {status.label}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold">
                    {trip.cargoDescription || 'Geen ladingomschrijving opgegeven'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {trip.assignedDriver || trip.driver || t('unassigned')}
                    {trip.plate ? ` · ${trip.plate}` : ''} · {fmtDate(trip.tripDate)}
                  </p>
                  {(trip.loadingAddress || trip.unloadingAddress) && (
                    <p className="mt-1.5 text-xs text-[var(--muted)]">
                      {trip.loadingAddress ? `Laden: ${trip.loadingAddress}` : ''}
                      {trip.loadingAddress && trip.unloadingAddress ? ' → ' : ''}
                      {trip.unloadingAddress ? `Lossen: ${trip.unloadingAddress}` : ''}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {selectedTrip && (
              <div className="card space-y-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="label">{selectedTrip.tripCode || `Rit ${selectedTrip.tripNumber}`}</p>
                    <h3 className="text-2xl font-extrabold tracking-tight">
                      Rit {selectedTrip.tripNumber} · {fmtDate(selectedTrip.tripDate)}
                    </h3>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Chauffeur: <span className="font-bold text-[var(--ink)]">{selectedTrip.assignedDriver || selectedTrip.driver || t('unassigned')}</span>
                      {selectedTrip.plate ? ` · Kenteken: ${selectedTrip.plate}` : ''}
                    </p>
                  </div>
                  {(() => {
                    const selectedStatus = getShipmentStep(selectedTrip);
                    return (
                      <span className={selectedStatus.badgeClass}>
                        {selectedStatus.dotClass && (
                          <span className={`status-dot-pulse ${selectedStatus.dotClass}`} aria-hidden="true" />
                        )}
                        {selectedStatus.label}
                      </span>
                    );
                  })()}
                </div>

                {/* 4-stappen voortgangsbalk */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { idx: 1, title: '1. Ingepland', time: selectedTrip.tripDate ? fmtDate(selectedTrip.tripDate) : '' },
                    { idx: 2, title: '2. Ingeladen', time: selectedTrip.loadedAt ? fmtDateTime(selectedTrip.loadedAt) : 'Wachten' },
                    {
                      idx: 3,
                      title: selectedTrip.pausedAt ? '3. Pauze' : '3. Onderweg',
                      time: selectedTrip.startedAt ? fmtDateTime(selectedTrip.startedAt) : 'Nog niet vertrokken',
                    },
                    { idx: 4, title: '4. Afgeleverd', time: selectedTrip.completedAt ? fmtDateTime(selectedTrip.completedAt) : 'Open' },
                  ].map((st) => {
                    const current = getShipmentStep(selectedTrip).step;
                    const active = current >= st.idx;
                    return (
                      <div
                        key={st.idx}
                        className={`rounded-xl border p-2.5 text-xs ${
                          active
                            ? 'border-emerald-700 bg-[#eef8f1] text-emerald-950'
                            : 'border-[var(--line)] bg-[#f7f4ec] text-[var(--muted)]'
                        }`}
                      >
                        <p className="font-extrabold">{st.title}</p>
                        <p className="mt-0.5 truncate">{st.time}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Lading & Laad/Losvensters */}
                <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-4">
                  <p className="label">{t('cargoDescLabel')}</p>
                  <p className="font-bold">{selectedTrip.cargoDescription || 'Nog geen ladingomschrijving toegevoegd'}</p>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-[var(--line)] bg-white p-3">
                      <p className="label text-[#0090d8]">Laadadres & tijd</p>
                      <p className="text-sm font-bold">{selectedTrip.loadingAddress || 'Nog niet ingevuld'}</p>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {selectedTrip.loadingDate ? fmtDate(selectedTrip.loadingDate) : t('noDate')}
                        {selectedTrip.loadingTime ? ` · ${selectedTrip.loadingTime}` : ''}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-white p-3">
                      <p className="label text-emerald-800">Losadres & tijd</p>
                      <p className="text-sm font-bold">{selectedTrip.unloadingAddress || 'Nog niet ingevuld'}</p>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {selectedTrip.unloadingDate ? fmtDate(selectedTrip.unloadingDate) : t('noDate')}
                        {selectedTrip.unloadingTime ? ` · ${selectedTrip.unloadingTime}` : ''}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Live ETA & Kaart */}
                <div className="rounded-xl border border-[var(--line)] bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Truck size={18} className="text-[var(--accent)]" />
                      <h4 className="font-extrabold">Live locatie & aankomsttijd (ETA)</h4>
                    </div>
                    {trackingLoading && <span className="text-xs text-[var(--muted)]">Bijwerken…</span>}
                  </div>

                  {trackingError && <p className="mt-2 text-sm text-red-700">{trackingError}</p>}

                  {selectedTrip.completedAt ? (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-300 bg-[#eef8f1] p-3 text-sm font-bold text-emerald-950">
                      <CheckCircle2 size={18} /> Deze zending is afgeleverd op {fmtDateTime(selectedTrip.completedAt)}.
                    </div>
                  ) : tracking?.etaMinutes !== null && tracking?.etaMinutes !== undefined ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-[#f0c7a8] bg-[#fff4ec] p-3">
                        <p className="label text-[var(--accent-dark)]">Verwachte aankomst</p>
                        <p className="mono text-xl font-extrabold text-[var(--accent-dark)]">
                          {tracking.etaArrivalIso
                            ? new Date(tracking.etaArrivalIso).toLocaleTimeString('nl-NL', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—'}
                        </p>
                        <p className="text-xs text-[var(--muted)]">Over ca. {tracking.etaMinutes} min</p>
                      </div>
                      <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3">
                        <p className="label">Resterende afstand</p>
                        <p className="mono text-xl font-extrabold">
                          {tracking.remainingKm !== null ? `${tracking.remainingKm} km` : '—'}
                        </p>
                        <p className="text-xs text-[var(--muted)]">
                          {tracking.etaSource === 'routes_api' ? 'Actuele verkeersroute' : 'Geschatte rijtijd'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3">
                        <p className="label">Laatste GPS-update</p>
                        <p className="text-sm font-bold">
                          {tracking.driverUpdatedAt ? timeAgo(tracking.driverUpdatedAt) : 'Nog geen GPS'}
                        </p>
                        <p className="text-xs text-[var(--muted)]">
                          {tracking.driverSpeedKmh !== null ? `${Math.round(tracking.driverSpeedKmh)} km/u` : ''}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3 text-sm text-[var(--muted)]">
                      <Clock size={16} /> Zodra de chauffeur onderweg is met actieve GPS en een bekend losadres, verschijnt hier de live aankomsttijd.
                    </div>
                  )}

                  {tracking && (
                    <div className="mt-3">
                      <CustomerTrackingMap
                        t={t}
                        fmtDateTime={fmtDateTime}
                        driverName={tracking.driverName}
                        driverLat={tracking.driverLat}
                        driverLng={tracking.driverLng}
                        driverAccuracyMeters={tracking.driverAccuracyMeters}
                        driverUpdatedAt={tracking.driverUpdatedAt}
                        loadingAddress={tracking.loadingAddress}
                        loadingLat={tracking.loadingLat}
                        loadingLng={tracking.loadingLng}
                        unloadingAddress={tracking.unloadingAddress}
                        unloadingLat={tracking.unloadingLat}
                        unloadingLng={tracking.unloadingLng}
                      />
                    </div>
                  )}

                  {tracking?.driverLat !== null &&
                    tracking?.driverLat !== undefined &&
                    tracking?.driverLng !== null &&
                    tracking?.driverLng !== undefined && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <a
                          href={mapsDirectionsUrl({
                            lat: tracking.driverLat,
                            lng: tracking.driverLng,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-ghost text-xs"
                        >
                          <Navigation size={14} /> Chauffeur bekijken in Google Maps
                        </a>
                      </div>
                    )}
                </div>

                {/* Stops & Handtekening klant (bewijs van aflevering) */}
                {(selectedTrip.stops.length > 0 || selectedTrip.signatures.length > 0) && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3">
                      <p className="label">{t('stops')}</p>
                      {selectedTrip.stops.length === 0 ? (
                        <p className="text-xs text-[var(--muted)]">{t('noStops')}</p>
                      ) : (
                        <ul className="mt-1 space-y-1 text-xs">
                          {selectedTrip.stops.map((s) => (
                            <li key={s.id} className="flex items-start gap-1.5">
                              <MapPin size={13} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                              <span>
                                <strong>{s.place}</strong> {s.note ? `· ${s.note}` : ''}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3">
                      <p className="label">{t('signatureH')}</p>
                      {selectedTrip.signatures.length === 0 ? (
                        <p className="text-xs text-[var(--muted)]">{t('signatureNone')}</p>
                      ) : (
                        <ul className="mt-1 space-y-2 text-xs">
                          {selectedTrip.signatures.map((sig) => (
                            <li key={sig.id} className="rounded-lg bg-white p-2">
                              <p className="font-bold">{sig.customerName}</p>
                              <p className="text-[var(--muted)]">{fmtDateTime(sig.signedAt)}</p>
                              {(sig.street || sig.placeName) && (
                                <p className="text-[var(--muted)]">
                                  {[sig.street, sig.houseNumber, sig.placeName].filter(Boolean).join(' ')}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
