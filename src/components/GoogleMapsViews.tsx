import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { Plus } from 'lucide-react';
import type { DriverOverview, RoutePoint, Trip } from '../types';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
export const HAS_MAPS_API_KEY = Boolean(MAPS_API_KEY);

const DEFAULT_CENTER = { lat: 52.3676, lng: 4.9041 };

export function mapsDirectionsUrl({ lat, lng }: { label?: string; lat: number; lng: number }): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function MapsWrapper({ lang, children }: { lang: string; children: React.ReactNode }) {
  if (!HAS_MAPS_API_KEY) {
    return <>{children}</>;
  }
  return (
    <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']} language={lang || 'nl'} region="NL">
      {children}
    </APIProvider>
  );
}

function sampleEveryFiveMinutes(points: RoutePoint[]): RoutePoint[] {
  const seen: Record<number, boolean> = {};
  const sampled: RoutePoint[] = [];
  for (const p of points) {
    const bucket = Math.floor(new Date(p.recordedAt).getTime() / (5 * 60 * 1000));
    if (seen[bucket]) continue;
    seen[bucket] = true;
    sampled.push(p);
  }
  const last = points[points.length - 1];
  if (last && sampled[sampled.length - 1]?.id !== last.id) sampled.push(last);
  return sampled;
}

interface GmpLatLngLiteral {
  lat: number;
  lng: number;
}

interface GmpLatLngBounds {
  extend(point: GmpLatLngLiteral): void;
}

interface GmpPolyline {
  setMap(map: unknown | null): void;
}

interface GmpMapsApi {
  LatLngBounds: new () => GmpLatLngBounds;
  Polyline: new (options: {
    path: GmpLatLngLiteral[];
    geodesic?: boolean;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWeight?: number;
    map?: unknown;
  }) => GmpPolyline;
}

function getGoogleMapsApi(): GmpMapsApi | undefined {
  return (window as unknown as { google?: { maps?: GmpMapsApi } }).google?.maps;
}

function MapBoundsFitter({ points }: { points: { lat: number; lng: number }[] }) {
  const map = useMap();
  const status = useApiLoadingStatus();
  const pointsKey = points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|');

  useEffect(() => {
    const mapsApi = getGoogleMapsApi();
    if (!map || status !== APILoadingStatus.LOADED || points.length === 0 || !mapsApi) return;
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(15);
      return;
    }
    const bounds = new mapsApi.LatLngBounds();
    points.forEach((pt) => bounds.extend(pt));
    map.fitBounds(bounds as unknown as Parameters<typeof map.fitBounds>[0], 56);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, status, pointsKey]);

  return null;
}

function RoutePolylineOverlay({ points }: { points: RoutePoint[] }) {
  const map = useMap();
  const status = useApiLoadingStatus();
  const polyRef = useRef<GmpPolyline | null>(null);
  const pointsKey = points.map((p) => `${p.id}:${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`).join('|');

  useEffect(() => {
    const mapsApi = getGoogleMapsApi();
    if (!map || status !== APILoadingStatus.LOADED || !mapsApi) return;
    if (polyRef.current) {
      polyRef.current.setMap(null);
      polyRef.current = null;
    }
    if (points.length >= 2) {
      polyRef.current = new mapsApi.Polyline({
        path: points.map((p) => ({ lat: p.latitude, lng: p.longitude })),
        geodesic: true,
        strokeColor: '#e85d04',
        strokeOpacity: 0.9,
        strokeWeight: 4,
        map,
      });
    }
    return () => {
      if (polyRef.current) {
        polyRef.current.setMap(null);
        polyRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, status, pointsKey]);

  return null;
}

function MapsApiCanvas({
  places,
  selectedKey,
  onSelectKey,
  renderInfo,
  routePoints,
  unavailableText,
}: {
  places: { key: string; label: string; lat: number; lng: number; color?: string }[];
  selectedKey: string | null;
  onSelectKey: (key: string | null) => void;
  renderInfo: (key: string) => React.ReactNode;
  routePoints?: RoutePoint[];
  unavailableText: string;
}) {
  const status = useApiLoadingStatus();

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return <p className="mt-2 text-sm text-[var(--muted)]">{unavailableText}</p>;
  }

  const center = places[0] ? { lat: places[0].lat, lng: places[0].lng } : DEFAULT_CENTER;
  const activePlace = places.find((p) => p.key === selectedKey) ?? null;

  return (
    <div className="live-map-wrap mt-2">
      <GoogleMap
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        defaultCenter={center}
        defaultZoom={13}
        gestureHandling="greedy"
        disableDefaultUI={false}
        style={{ width: '100%', height: '420px' }}
        onClick={() => onSelectKey(null)}
      >
        <MapBoundsFitter points={places.map((p) => ({ lat: p.lat, lng: p.lng }))} />
        {routePoints && routePoints.length >= 2 && <RoutePolylineOverlay points={routePoints} />}
        {places.map((p) => {
          const isSelected = p.key === selectedKey;
          return (
            <AdvancedMarker
              key={p.key}
              position={{ lat: p.lat, lng: p.lng }}
              title={p.label}
              zIndex={isSelected ? 20 : 1}
              onClick={() => onSelectKey(isSelected ? null : p.key)}
            >
              <div
                style={{
                  background: isSelected ? '#171713' : p.color || '#e85d04',
                  color: '#ffffff',
                  border: '2px solid #ffffff',
                  borderRadius: '999px',
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.35)',
                  padding: '0 10px',
                  height: '30px',
                  maxWidth: '210px',
                  fontSize: '13px',
                  fontWeight: 900,
                  lineHeight: 1,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                {p.label}
              </div>
            </AdvancedMarker>
          );
        })}
        {activePlace && (
          <InfoWindow
            position={{ lat: activePlace.lat, lng: activePlace.lng }}
            pixelOffset={[0, -34]}
            onCloseClick={() => onSelectKey(null)}
          >
            <div className="max-w-[260px] text-sm text-[#171713]">{renderInfo(activePlace.key)}</div>
          </InfoWindow>
        )}
      </GoogleMap>
    </div>
  );
}

export function LiveLocationsMap({
  t,
  fmtDateTime,
  timeAgo,
  locations,
  onSelectTrip,
  onNewTrip,
}: {
  t: (key: string) => string;
  fmtDateTime: (value: string) => string;
  timeAgo: (value: string | null) => string;
  locations: { overview: DriverOverview; trip: Trip | null }[];
  onSelectTrip: (tripId: string) => void;
  onNewTrip: (driverName: string) => void;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const deduped = useMemo(() => {
    const byName: Record<string, { overview: DriverOverview; trip: Trip | null }> = {};
    for (const entry of locations) {
      const key = entry.overview.driverName.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!key) continue;
      const existing = byName[key];
      if (!existing || (existing.overview.latitude === null && entry.overview.latitude !== null)) {
        byName[key] = entry;
      }
    }
    return Object.values(byName).sort((a, b) => a.overview.driverName.localeCompare(b.overview.driverName, 'nl-NL'));
  }, [locations]);

  const located = useMemo(
    () => deduped.filter(({ overview }) => overview.latitude !== null && overview.longitude !== null),
    [deduped]
  );

  const places = useMemo(
    () =>
      located.map(({ overview }) => ({
        key: overview.driverName.trim().toLowerCase().replace(/\s+/g, ' '),
        label: overview.driverName,
        lat: overview.latitude as number,
        lng: overview.longitude as number,
      })),
    [located]
  );

  return (
    <div className="mt-4">
      <p className="text-sm text-[var(--muted)]">{t('singleDriverNote')}</p>
      <p className="mt-1 text-sm font-bold">
        {located.length} {t('locationsOnMap')} · {deduped.length - located.length} {t('locationsWithout')}
      </p>

      {places.length > 0 && HAS_MAPS_API_KEY && (
        <MapsApiCanvas
          places={places}
          selectedKey={selectedKey}
          onSelectKey={setSelectedKey}
          unavailableText={t('mapUnavailable')}
          renderInfo={(key) => {
            const match = located.find(
              ({ overview }) => overview.driverName.trim().toLowerCase().replace(/\s+/g, ' ') === key
            );
            if (!match) return null;
            const { overview, trip } = match;
            return (
              <div className="space-y-1">
                <p className="font-bold">{overview.driverName}</p>
                <p className="mono text-xs">
                  {(overview.latitude as number).toFixed(5)}, {(overview.longitude as number).toFixed(5)}
                  {overview.accuracyMeters !== null ? ` (± ${Math.round(overview.accuracyMeters)} m)` : ''}
                </p>
                {trip && (
                  <p className="text-xs text-[#6d6a61]">
                    {t('locationsTrip')} {trip.tripNumber}
                    {trip.plate ? ` · ${trip.plate}` : ''}
                    {trip.client ? ` · ${trip.client}` : ''}
                  </p>
                )}
                {overview.updatedAt && (
                  <p className="text-xs text-[#6d6a61]">{fmtDateTime(overview.updatedAt)}</p>
                )}
                <a
                  className="inline-block text-xs font-bold underline"
                  href={mapsDirectionsUrl({
                    label: overview.driverName,
                    lat: overview.latitude as number,
                    lng: overview.longitude as number,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Directions
                </a>
              </div>
            );
          }}
        />
      )}

      {places.length > 0 && !HAS_MAPS_API_KEY && (
        <p className="mt-2 text-sm text-[var(--muted)]">{t('mapUnavailable')}</p>
      )}
      {places.length === 0 && <p className="mt-2 text-sm text-[var(--muted)]">{t('locationsNone')}</p>}

      <ul className="mt-3 space-y-2">
        {deduped.length === 0 && <li className="text-sm text-[var(--muted)]">{t('locationsNone')}</li>}
        {deduped.map(({ overview, trip }) => {
          const nameKey = overview.driverName.trim().toLowerCase().replace(/\s+/g, ' ');
          const isLocated = overview.latitude !== null && overview.longitude !== null;
          const isApproximate = isLocated && (overview.accuracyMeters === null || overview.accuracyMeters > 100);
          const ageMs = overview.updatedAt ? Date.now() - new Date(overview.updatedAt).getTime() : NaN;
          const isLive = Number.isFinite(ageMs) && ageMs >= 0 && ageMs < 120000;
          const isSelected = selectedKey === nameKey;

          return (
            <li
              key={nameKey}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-2 transition-colors ${
                isSelected ? 'border border-[var(--ink)] bg-[#fff4ec]' : 'bg-[#f7f4ec]'
              }`}
            >
              <div
                className={`min-w-0 flex-1 ${isLocated ? 'cursor-pointer' : ''}`}
                onClick={() => {
                  if (isLocated) setSelectedKey(nameKey);
                }}
              >
                <p className="font-bold">
                  {!isLocated && (
                    <span className="mr-2 inline-flex items-center rounded-full bg-[#ece9e0] px-2 py-0.5 text-xs font-extrabold text-[var(--muted)]">
                      {t('locationsNotOnMap')}
                    </span>
                  )}
                  <span className="[overflow-wrap:anywhere]">{overview.driverName}</span>
                </p>
                {isLocated ? (
                  <>
                    <p className="mono mt-1 text-sm font-semibold">
                      {(overview.latitude as number).toFixed(5)}, {(overview.longitude as number).toFixed(5)}
                      {overview.accuracyMeters !== null
                        ? ` · ${t('accuracyLabel')}: ± ${Math.round(overview.accuracyMeters)} m`
                        : ''}
                    </p>
                    {isApproximate && (
                      <p className="mt-1 text-sm font-bold text-amber-900">{t('approximateLoc')}</p>
                    )}
                  </>
                ) : (
                  <p className="mt-1 text-sm font-bold text-amber-900">
                    {t('locationsSharingOff')} · {t('locationsNoLoc')}
                  </p>
                )}
                <p className="text-sm text-[var(--muted)]">
                  {trip ? (
                    <>
                      {t('locationsTrip')} {trip.tripNumber} ·{' '}
                      <span className="mono uppercase">{trip.plate || t('noPlate')}</span>
                      {trip.client ? ` · ${trip.client}` : ''}
                    </>
                  ) : (
                    t('locNoTripYet')
                  )}
                </p>
                {overview.updatedAt ? (
                  <p className="mt-1 text-sm font-bold">
                    <span className={isLive ? 'text-emerald-900' : 'text-amber-900'}>
                      {isLive ? t('locationsLive') : `${t('locLastSeen')}: ${timeAgo(overview.updatedAt)}`}
                    </span>
                    <span className="font-normal text-[var(--muted)]"> · {fmtDateTime(overview.updatedAt)}</span>
                  </p>
                ) : null}
                {isLocated && (
                  <a
                    className="mt-1 inline-block text-sm font-bold underline"
                    href={mapsDirectionsUrl({
                      label: overview.driverName,
                      lat: overview.latitude as number,
                      lng: overview.longitude as number,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Directions
                  </a>
                )}
              </div>
              {trip ? (
                <button className="btn btn-ghost shrink-0" onClick={() => onSelectTrip(trip.id)}>
                  {t('locationsTrip')} {trip.tripNumber}
                </button>
              ) : (
                <button className="btn btn-primary shrink-0" onClick={() => onNewTrip(overview.driverName)}>
                  <Plus size={16} /> {t('newTripFor')} {overview.driverName}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function RouteMap({
  t,
  fmtDateTime,
  points,
}: {
  t: (key: string) => string;
  fmtDateTime: (value: string) => string;
  points: RoutePoint[];
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const sampled = useMemo(() => sampleEveryFiveMinutes(points), [points]);

  const places = useMemo(
    () =>
      sampled.map((p) => ({
        key: p.id,
        label: p.recordedAt.slice(11, 16) || '—',
        lat: p.latitude,
        lng: p.longitude,
      })),
    [sampled]
  );

  if (sampled.length === 0) return null;

  return (
    <div className="mt-3">
      {HAS_MAPS_API_KEY ? (
        <MapsApiCanvas
          places={places}
          selectedKey={selectedKey}
          onSelectKey={setSelectedKey}
          routePoints={points}
          unavailableText={t('mapUnavailable')}
          renderInfo={(key) => {
            const pt = sampled.find((p) => p.id === key);
            if (!pt) return null;
            return (
              <div className="space-y-1">
                <p className="font-bold">{fmtDateTime(pt.recordedAt)}</p>
                <p className="mono text-xs">
                  {pt.latitude.toFixed(5)}, {pt.longitude.toFixed(5)}
                </p>
                <p className="mono text-xs">
                  {pt.speedKmh === null ? t('noSpeed') : `${pt.speedKmh} km/u`}
                  {pt.accuracyMeters !== null ? ` · ± ${Math.round(pt.accuracyMeters)} m` : ''}
                </p>
              </div>
            );
          }}
        />
      ) : (
        <p className="mt-2 text-sm text-[var(--muted)]">{t('mapUnavailable')}</p>
      )}
      <ol className="mt-3 max-h-64 space-y-1 overflow-y-auto">
        {sampled.map((p) => (
          <li
            key={p.id}
            onClick={() => setSelectedKey(p.id)}
            className={`flex cursor-pointer flex-wrap justify-between gap-2 rounded-lg px-3 py-1.5 text-sm ${
              selectedKey === p.id ? 'border border-[var(--ink)] bg-[#fff4ec]' : 'bg-white'
            }`}
          >
            <span>
              {fmtDateTime(p.recordedAt)}
              <span className="mono block text-[var(--muted)]">
                {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}
              </span>
            </span>
            <span className="mono font-semibold">
              {p.speedKmh === null ? t('noSpeed') : `${p.speedKmh} km/u`}
              {p.accuracyMeters !== null ? ` · ± ${Math.round(p.accuracyMeters)} m` : ''}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function CustomerTrackingMap({
  t,
  fmtDateTime,
  driverName,
  driverLat,
  driverLng,
  driverAccuracyMeters,
  driverUpdatedAt,
  loadingAddress,
  loadingLat,
  loadingLng,
  unloadingAddress,
  unloadingLat,
  unloadingLng,
}: {
  t: (key: string) => string;
  fmtDateTime: (value: string) => string;
  driverName: string;
  driverLat: number | null;
  driverLng: number | null;
  driverAccuracyMeters: number | null;
  driverUpdatedAt: string | null;
  loadingAddress: string;
  loadingLat: number | null;
  loadingLng: number | null;
  unloadingAddress: string;
  unloadingLat: number | null;
  unloadingLng: number | null;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const places = useMemo(() => {
    const list: { key: string; label: string; lat: number; lng: number; color?: string }[] = [];
    if (loadingLat !== null && loadingLng !== null) {
      list.push({
        key: 'loading',
        label: 'Laden',
        lat: loadingLat,
        lng: loadingLng,
        color: '#0090d8',
      });
    }
    if (driverLat !== null && driverLng !== null) {
      list.push({
        key: 'driver',
        label: driverName ? `Chauffeur · ${driverName}` : 'Chauffeur',
        lat: driverLat,
        lng: driverLng,
        color: '#e85d04',
      });
    }
    if (unloadingLat !== null && unloadingLng !== null) {
      list.push({
        key: 'unloading',
        label: 'Losadres',
        lat: unloadingLat,
        lng: unloadingLng,
        color: '#0a7a3c',
      });
    }
    return list;
  }, [driverLat, driverLng, driverName, loadingLat, loadingLng, unloadingLat, unloadingLng]);

  if (places.length === 0) {
    return <p className="mt-2 text-sm text-[var(--muted)]">{t('locationsNone')}</p>;
  }

  if (!HAS_MAPS_API_KEY) {
    return <p className="mt-2 text-sm text-[var(--muted)]">{t('mapUnavailable')}</p>;
  }

  return (
    <MapsApiCanvas
      places={places}
      selectedKey={selectedKey}
      onSelectKey={setSelectedKey}
      unavailableText={t('mapUnavailable')}
      renderInfo={(key) => {
        if (key === 'driver' && driverLat !== null && driverLng !== null) {
          return (
            <div className="space-y-1">
              <p className="font-bold">{driverName || 'Chauffeur'}</p>
              {driverUpdatedAt && <p className="text-xs text-[#6d6a61]">{fmtDateTime(driverUpdatedAt)}</p>}
              <p className="mono text-xs">
                {driverLat.toFixed(5)}, {driverLng.toFixed(5)}
                {driverAccuracyMeters !== null ? ` (± ${Math.round(driverAccuracyMeters)} m)` : ''}
              </p>
            </div>
          );
        }
        if (key === 'loading') {
          return (
            <div className="space-y-1">
              <p className="font-bold">Laadadres</p>
              <p className="text-xs">{loadingAddress || 'Laadpunt'}</p>
            </div>
          );
        }
        if (key === 'unloading') {
          return (
            <div className="space-y-1">
              <p className="font-bold">Losadres / Afleveradres</p>
              <p className="text-xs">{unloadingAddress || 'Lospunt'}</p>
            </div>
          );
        }
        return null;
      }}
    />
  );
}

