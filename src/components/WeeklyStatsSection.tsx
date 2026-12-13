import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { normName } from '../i18n';
import type { Trip } from '../types';

interface WeeklyStatsSectionProps {
  trips: Trip[];
  driverNames: string[];
  isEmployer: boolean;
  currentDriverName?: string;
  locale: string;
  t: (key: string) => string;
  onSelectDriver?: (driverName: string) => void;
  onCreateTrip?: () => void;
  open?: boolean;
  onToggleOpen?: () => void;
}

interface WeekBucket {
  key: string;
  year: number;
  week: number;
  shortLabel: string;
  rangeLabel: string;
  fullRangeLabel: string;
  mondayUtcMs: number;
}

const DRIVER_PALETTE = [
  '#e85d04', // AZexpress oranje
  '#0090d8', // AZexpress blauw
  '#0a7a3c', // AZexpress groen
  '#171713', // Donker antraciet
  '#d97706', // Amber
  '#7c3aed', // Violet
  '#be123c', // Karmozijn
  '#0891b2', // Cyaan
  '#4d7c0f', // Olijfgroen
  '#64748b', // Slate
];

function parseIsoYmdUtc(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null;
  return dt;
}

function getIsoMondayUtc(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay(); // 0 = zo .. 6 = za
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return d;
}

function getTodayUtcMonday(): Date {
  const now = new Date();
  return getIsoMondayUtc(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

function getIsoWeekMeta(mondayDate: Date, locale: string): WeekBucket {
  const thursday = new Date(mondayDate.getTime());
  thursday.setUTCDate(mondayDate.getUTCDate() + 3);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Monday = getIsoMondayUtc(jan4);
  const week = Math.round((mondayDate.getTime() - jan4Monday.getTime()) / (7 * 86400000)) + 1;

  const sundayDate = new Date(mondayDate.getTime());
  sundayDate.setUTCDate(mondayDate.getUTCDate() + 6);

  const fmtDayMonth = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const fmtFull = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const monStr = fmtDayMonth.format(mondayDate);
  const sunStr = fmtDayMonth.format(sundayDate);

  return {
    key: `${isoYear}-W${String(week).padStart(2, '0')}`,
    year: isoYear,
    week,
    shortLabel: `Wk ${week}`,
    rangeLabel: `${monStr} – ${sunStr}`,
    fullRangeLabel: `${monStr} – ${fmtFull.format(sundayDate)}`,
    mondayUtcMs: mondayDate.getTime(),
  };
}

function niceStep(maxVal: number): { yMax: number; ticks: number[] } {
  if (maxVal <= 0) return { yMax: 4, ticks: [0, 1, 2, 3, 4] };
  if (maxVal <= 4) return { yMax: 4, ticks: [0, 1, 2, 3, 4] };
  if (maxVal <= 8) return { yMax: 8, ticks: [0, 2, 4, 6, 8] };
  const rawStep = maxVal / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let stepFactor = 1;
  if (normalized > 5) stepFactor = 10;
  else if (normalized > 2) stepFactor = 5;
  else if (normalized > 1) stepFactor = 2;
  const step = stepFactor * magnitude;
  const yMax = Math.ceil(maxVal / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= yMax; v += step) {
    ticks.push(v);
  }
  return { yMax, ticks };
}

export function WeeklyStatsSection({
  trips,
  driverNames,
  isEmployer,
  currentDriverName,
  locale,
  t,
  onSelectDriver,
  onCreateTrip,
  open,
  onToggleOpen,
}: WeeklyStatsSectionProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open !== undefined ? open : internalOpen;
  const toggleOpen = () => {
    if (onToggleOpen) onToggleOpen();
    else setInternalOpen((v) => !v);
  };
  const [weekCount, setWeekCount] = useState<4 | 8 | 12>(8);
  const [statusMode, setStatusMode] = useState<'all' | 'completed'>('all');
  const [chartMode, setChartMode] = useState<'stacked' | 'grouped'>('stacked');
  const [weekOffset, setWeekOffset] = useState(0); // 0 = tot en met huidige week (of nieuwste week met ritten indien in toekomst)
  const [spotlightDriver, setSpotlightDriver] = useState<string>('');
  const [activeWeekKey, setActiveWeekKey] = useState<string | null>(null);

  const todayMonday = useMemo(() => getTodayUtcMonday(), []);

  // Als er ritten in een toekomstige week staan t.o.v. vandaag, of als de gebruiker verplaatst:
  const latestTripMonday = useMemo(() => {
    let maxMs = 0;
    for (const tr of trips) {
      const dt = parseIsoYmdUtc(tr.tripDate);
      if (!dt) continue;
      const mon = getIsoMondayUtc(dt).getTime();
      if (mon > maxMs) maxMs = mon;
    }
    return maxMs > 0 ? new Date(maxMs) : null;
  }, [trips]);

  const baseMonday = useMemo(() => {
    if (latestTripMonday && latestTripMonday.getTime() > todayMonday.getTime()) {
      return latestTripMonday;
    }
    return todayMonday;
  }, [latestTripMonday, todayMonday]);

  const anchorMonday = useMemo(() => {
    const d = new Date(baseMonday.getTime());
    d.setUTCDate(d.getUTCDate() + weekOffset * 7);
    return d;
  }, [baseMonday, weekOffset]);

  const weeks = useMemo<WeekBucket[]>(() => {
    const result: WeekBucket[] = [];
    for (let i = weekCount - 1; i >= 0; i--) {
      const mon = new Date(anchorMonday.getTime());
      mon.setUTCDate(anchorMonday.getUTCDate() - i * 7);
      result.push(getIsoWeekMeta(mon, locale));
    }
    return result;
  }, [anchorMonday, weekCount, locale]);

  const prevWeeks = useMemo<WeekBucket[]>(() => {
    const result: WeekBucket[] = [];
    for (let i = weekCount * 2 - 1; i >= weekCount; i--) {
      const mon = new Date(anchorMonday.getTime());
      mon.setUTCDate(anchorMonday.getUTCDate() - i * 7);
      result.push(getIsoWeekMeta(mon, locale));
    }
    return result;
  }, [anchorMonday, weekCount, locale]);

  const weekKeySet = useMemo(() => new Set(weeks.map((w) => w.key)), [weeks]);
  const prevWeekKeySet = useMemo(() => new Set(prevWeeks.map((w) => w.key)), [prevWeeks]);

  // Bepaal alle chauffeurs die relevant zijn (actieve chauffeurs in ritten + eventueel bekende lijst)
  const stats = useMemo(() => {
    const filteredTrips = trips.filter((tr) => (statusMode === 'completed' ? Boolean(tr.completedAt) : true));

    const driverMap = new Map<
      string,
      {
        norm: string;
        name: string;
        weekCounts: Record<string, number>;
        total: number;
        completed: number;
      }
    >();

    // Voeg eerst bekende chauffeurs toe als het om werkgever gaat
    if (isEmployer) {
      for (const name of driverNames) {
        const clean = name.trim();
        if (!clean) continue;
        const n = normName(clean);
        if (!driverMap.has(n)) {
          driverMap.set(n, { norm: n, name: clean, weekCounts: {}, total: 0, completed: 0 });
        }
      }
    } else if (currentDriverName?.trim()) {
      const clean = currentDriverName.trim();
      const n = normName(clean);
      driverMap.set(n, { norm: n, name: clean, weekCounts: {}, total: 0, completed: 0 });
    }

    let prevTotal = 0;
    let totalInWindow = 0;
    let completedInWindow = 0;
    const weekTotals: Record<string, number> = {};
    for (const w of weeks) weekTotals[w.key] = 0;

    for (const tr of filteredTrips) {
      const dt = parseIsoYmdUtc(tr.tripDate);
      if (!dt) continue;
      const mon = getIsoMondayUtc(dt);
      const wKey = getIsoWeekMeta(mon, locale).key;

      if (prevWeekKeySet.has(wKey)) {
        prevTotal += 1;
      }
      if (!weekKeySet.has(wKey)) continue;

      totalInWindow += 1;
      if (tr.completedAt) completedInWindow += 1;
      weekTotals[wKey] = (weekTotals[wKey] ?? 0) + 1;

      const rawName = (tr.driver || tr.assignedDriver || t('unassigned')).trim();
      const n = normName(rawName);
      let entry = driverMap.get(n);
      if (!entry) {
        entry = { norm: n, name: rawName, weekCounts: {}, total: 0, completed: 0 };
        driverMap.set(n, entry);
      }
      entry.weekCounts[wKey] = (entry.weekCounts[wKey] ?? 0) + 1;
      entry.total += 1;
      if (tr.completedAt) entry.completed += 1;
    }

    // Sorteer op totaal dalend, daarna alfabetisch
    const allDrivers = [...driverMap.values()].sort(
      (a, b) => b.total - a.total || a.name.localeCompare(b.name, locale)
    );

    // Alleen chauffeurs met minstens 1 rit krijgen een vaste seriekleur in de grafiek (of de eerste actieve)
    const activeDrivers = allDrivers.filter((d) => d.total > 0);
    const colorByNorm = new Map<string, string>();
    allDrivers.forEach((d, idx) => {
      colorByNorm.set(d.norm, DRIVER_PALETTE[idx % DRIVER_PALETTE.length]);
    });

    const topDriver = activeDrivers[0] ?? null;

    let bestWeek: { week: WeekBucket; count: number } | null = null;
    for (const w of weeks) {
      const cnt = weekTotals[w.key] ?? 0;
      if (!bestWeek || cnt > bestWeek.count) {
        bestWeek = { week: w, count: cnt };
      }
    }

    return {
      allDrivers,
      activeDrivers,
      colorByNorm,
      weekTotals,
      totalInWindow,
      completedInWindow,
      prevTotal,
      topDriver,
      bestWeek,
    };
  }, [trips, statusMode, isEmployer, driverNames, currentDriverName, weeks, weekKeySet, prevWeekKeySet, prevWeeks, locale, t]);

  const visibleChartDrivers = useMemo(() => {
    if (!spotlightDriver) return stats.activeDrivers;
    return stats.activeDrivers.filter((d) => d.norm === spotlightDriver);
  }, [stats.activeDrivers, spotlightDriver]);

  // Bereken Y-as maximum afhankelijk van grafiekweergave
  const { yMax, ticks } = useMemo(() => {
    let maxVal = 0;
    for (const w of weeks) {
      if (chartMode === 'stacked' || !isEmployer) {
        const sum = visibleChartDrivers.reduce((acc, d) => acc + (d.weekCounts[w.key] ?? 0), 0);
        if (sum > maxVal) maxVal = sum;
      } else {
        for (const d of visibleChartDrivers) {
          const val = d.weekCounts[w.key] ?? 0;
          if (val > maxVal) maxVal = val;
        }
      }
    }
    return niceStep(maxVal);
  }, [weeks, chartMode, isEmployer, visibleChartDrivers]);

  const inspectedWeek = useMemo(() => {
    if (activeWeekKey) {
      const found = weeks.find((w) => w.key === activeWeekKey);
      if (found) return found;
    }
    // Standaard: laatste week met ritten, of de laatste week in het venster
    for (let i = weeks.length - 1; i >= 0; i--) {
      if ((stats.weekTotals[weeks[i].key] ?? 0) > 0) return weeks[i];
    }
    return weeks[weeks.length - 1] ?? null;
  }, [activeWeekKey, weeks, stats.weekTotals]);

  const delta = stats.totalInWindow - stats.prevTotal;
  const avgPerWeek = stats.totalInWindow / weekCount;
  const completedPct =
    stats.totalInWindow > 0 ? Math.round((stats.completedInWindow / stats.totalInWindow) * 100) : 0;

  // SVG afmetingen
  const svgW = 860;
  const svgH = 290;
  const padL = 42;
  const padR = 18;
  const padT = 24;
  const padB = 52;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const slotW = plotW / Math.max(1, weeks.length);

  const jumpToLatestTripWeek = () => {
    if (!latestTripMonday) return;
    const diffWeeks = Math.round((latestTripMonday.getTime() - baseMonday.getTime()) / (7 * 86400000));
    setWeekOffset(diffWeeks);
    setActiveWeekKey(null);
  };

  return (
    <section id="stats-overview" aria-label={t('statsTitle')} className="card mt-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={isOpen}
          className="min-w-0 flex-1 text-left"
        >
          <h2 className="flex flex-wrap items-center gap-2 text-xl font-black">
            <BarChart3 size={20} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <span>{isEmployer ? t('statsTitle') : t('statsTitleDriver')}</span>
            <span className="mono rounded-full bg-[#f7f4ec] px-2.5 py-0.5 text-xs font-bold text-[var(--ink)]">
              {stats.totalInWindow} {stats.totalInWindow === 1 ? t('tripF').toLowerCase() : t('tripsE').toLowerCase()}
            </span>
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {isEmployer ? t('statsDesc') : t('statsDescDriver')}
          </p>
        </button>

        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={isOpen}
          className="btn btn-ghost shrink-0 whitespace-nowrap"
        >
          <span>{isOpen ? t('statsCollapse') : t('statsExpand')}</span>
          <ChevronDown
            size={17}
            className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {isOpen && (
        <div className="mt-4 border-t border-[var(--line)] pt-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* Periode keuze */}
            <div
              role="group"
              aria-label={t('statsPeriodLabel')}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-1"
            >
            {([4, 8, 12] as const).map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => {
                  setWeekCount(cnt);
                  setActiveWeekKey(null);
                }}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap transition-colors ${
                  weekCount === cnt
                    ? 'bg-[var(--ink)] text-white'
                    : 'text-[var(--ink)] hover:bg-white'
                }`}
              >
                {cnt} {t('statsWeeksShort')}
              </button>
            ))}
          </div>

          {/* Alle ritten vs alleen afgehandeld */}
          <div
            role="group"
            aria-label={t('statsFilterLabel')}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-1"
          >
            <button
              type="button"
              onClick={() => setStatusMode('all')}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap transition-colors ${
                statusMode === 'all'
                  ? 'bg-[var(--ink)] text-white'
                  : 'text-[var(--ink)] hover:bg-white'
              }`}
            >
              {t('statsAllTrips')}
            </button>
            <button
              type="button"
              onClick={() => setStatusMode('completed')}
              className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap transition-colors ${
                statusMode === 'completed'
                  ? 'bg-[var(--ink)] text-white'
                  : 'text-[var(--ink)] hover:bg-white'
              }`}
            >
              {t('statsCompletedOnly')}
            </button>
          </div>

          {/* Grafiekweergave voor werkgever */}
          {isEmployer && (
            <div
              role="group"
              aria-label={t('statsChartType')}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-1"
            >
              <button
                type="button"
                onClick={() => setChartMode('stacked')}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap transition-colors ${
                  chartMode === 'stacked'
                    ? 'bg-[var(--ink)] text-white'
                    : 'text-[var(--ink)] hover:bg-white'
                }`}
              >
                {t('statsStacked')}
              </button>
              <button
                type="button"
                onClick={() => setChartMode('grouped')}
                className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap transition-colors ${
                  chartMode === 'grouped'
                    ? 'bg-[var(--ink)] text-white'
                    : 'text-[var(--ink)] hover:bg-white'
                }`}
              >
                {t('statsGrouped')}
              </button>
            </div>
          )}

          {/* Weeknavigatie */}
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              className="btn btn-ghost !min-h-[38px] !px-2.5 !py-1.5 text-xs"
              onClick={() => {
                setWeekOffset((o) => o - 1);
                setActiveWeekKey(null);
              }}
              aria-label={t('statsPrevWeek')}
              title={t('statsPrevWeek')}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="btn btn-ghost !min-h-[38px] !px-3 !py-1.5 text-xs whitespace-nowrap"
              onClick={() => {
                setWeekOffset(0);
                setActiveWeekKey(null);
              }}
              disabled={weekOffset === 0}
            >
              {t('statsCurrentPeriod')}
            </button>
            <button
              type="button"
              className="btn btn-ghost !min-h-[38px] !px-2.5 !py-1.5 text-xs"
              onClick={() => {
                setWeekOffset((o) => o + 1);
                setActiveWeekKey(null);
              }}
              aria-label={t('statsNextWeek')}
              title={t('statsNextWeek')}
            >
              <ChevronRight size={16} />
            </button>
            </div>
          </div>

          {/* KPI Strip */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec]/65 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
            {t('statsTotalPeriod')}
          </p>
          <p className="mono mt-1 text-2xl font-semibold text-[var(--ink)]">{stats.totalInWindow}</p>
          <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
            {stats.prevTotal > 0 || stats.totalInWindow > 0
              ? `${delta >= 0 ? `+${delta}` : delta} ${t('statsVsPrev')}`
              : `${weeks[0]?.shortLabel} – ${weeks[weeks.length - 1]?.shortLabel}`}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec]/65 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
            {t('statsCompletedLabel')}
          </p>
          <p className="mono mt-1 text-2xl font-semibold text-[#0a6a33]">{stats.completedInWindow}</p>
          <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
            {completedPct}% {t('statsOfTotal')}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec]/65 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
            {t('statsAvgWeek')}
          </p>
          <p className="mono mt-1 text-2xl font-semibold text-[var(--ink)]">
            {avgPerWeek.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
            {weekCount} {t('statsWeeksShort')} · {weeks.filter((w) => (stats.weekTotals[w.key] ?? 0) > 0).length}{' '}
            {t('statsActiveWeeks')}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[#f7f4ec]/65 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">
            {isEmployer ? t('statsTopDriver') : t('statsBestWeek')}
          </p>
          {isEmployer ? (
            stats.topDriver ? (
              <>
                <p className="mt-1 truncate text-lg font-extrabold text-[var(--ink)]">
                  {stats.topDriver.name}
                </p>
                <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
                  {stats.topDriver.total} {stats.topDriver.total === 1 ? t('tripF').toLowerCase() : t('tripsE').toLowerCase()} ·{' '}
                  {stats.activeDrivers.length} {t('statsActiveDrivers')}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-[var(--muted)]">—</p>
            )
          ) : stats.bestWeek && stats.bestWeek.count > 0 ? (
            <>
              <p className="mono mt-1 text-2xl font-semibold text-[var(--accent-dark)]">
                {stats.bestWeek.count}
              </p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                {stats.bestWeek.week.shortLabel} · {stats.bestWeek.week.rangeLabel}
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-[var(--muted)]">—</p>
          )}
        </div>
      </div>

      {/* Grafiekgedeelte of Lege Staat */}
      {stats.totalInWindow === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-[var(--line)] bg-[#f7f4ec]/50 px-5 py-8 text-center">
          <p className="text-base font-bold text-[var(--ink)]">{t('statsEmpty')}</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {weeks[0]?.fullRangeLabel} — {weeks[weeks.length - 1]?.fullRangeLabel}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {statusMode === 'completed' && (
              <button type="button" className="btn btn-dark" onClick={() => setStatusMode('all')}>
                {t('statsAllTrips')}
              </button>
            )}
            {latestTripMonday && (
              <button type="button" className="btn btn-ghost" onClick={jumpToLatestTripWeek}>
                {t('statsJumpLatest')}
              </button>
            )}
            {onCreateTrip && (
              <button type="button" className="btn btn-primary" onClick={onCreateTrip}>
                <Plus size={16} /> {t('newTrip')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-5 border-t border-[var(--line)] pt-4">
          {/* Interactieve legenda voor werkgever */}
          {isEmployer && stats.activeDrivers.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {spotlightDriver && (
                  <button
                    type="button"
                    onClick={() => setSpotlightDriver('')}
                    className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1 text-xs font-bold text-[var(--ink)] hover:bg-[#f7f4ec]"
                  >
                    {t('allDrivers')}
                  </button>
                )}
                {stats.activeDrivers.map((d) => {
                  const color = stats.colorByNorm.get(d.norm) ?? '#171713';
                  const isSpot = spotlightDriver === d.norm;
                  const dimmed = Boolean(spotlightDriver) && !isSpot;
                  return (
                    <button
                      key={d.norm}
                      type="button"
                      onClick={() => setSpotlightDriver((prev) => (prev === d.norm ? '' : d.norm))}
                      aria-pressed={isSpot}
                      className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-bold transition-opacity ${
                        isSpot
                          ? 'border-[var(--ink)] bg-white text-[var(--ink)]'
                          : 'border-[var(--line)] bg-[#f7f4ec]/70 text-[var(--ink)] hover:bg-white'
                      } ${dimmed ? 'opacity-45' : 'opacity-100'}`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <span className="max-w-[160px] truncate">{d.name}</span>
                      <span className="mono text-[var(--muted)]">{d.total}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[var(--muted)]">{t('statsLegendHint')}</p>
            </div>
          )}

          {/* SVG Grafiek */}
          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="min-w-[560px] w-full select-none"
              role="img"
              aria-label={isEmployer ? t('statsTitle') : t('statsTitleDriver')}
            >
              {/* Horizontale rasterlijnen + Y-as ticks */}
              {ticks.map((tick) => {
                const y = padT + plotH - (tick / yMax) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke={tick === 0 ? '#b7af9e' : '#e6e0d2'}
                      strokeDasharray={tick === 0 ? undefined : '4 4'}
                      strokeWidth={1}
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="mono"
                      fontSize="11"
                      fill="#6d6a61"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* Weekkolommen + staven */}
              {weeks.map((w, wIdx) => {
                const slotX = padL + wIdx * slotW;
                const isInspected = inspectedWeek?.key === w.key;
                const weekTotal = visibleChartDrivers.reduce(
                  (acc, d) => acc + (d.weekCounts[w.key] ?? 0),
                  0
                );

                // Stacked bar layout
                const stackBarW = Math.min(48, Math.max(20, slotW * 0.54));
                const stackBarX = slotX + (slotW - stackBarW) / 2;

                // Grouped bar layout
                const drvCount = Math.max(1, visibleChartDrivers.length);
                const innerPad = Math.min(18, slotW * 0.16);
                const availW = Math.max(16, slotW - innerPad);
                const gapBetweenBars = drvCount > 4 ? 2 : 4;
                const groupBarW = Math.min(
                  26,
                  Math.max(5, (availW - gapBetweenBars * (drvCount - 1)) / drvCount)
                );
                const totalGroupW = groupBarW * drvCount + gapBetweenBars * (drvCount - 1);
                const groupStartX = slotX + (slotW - totalGroupW) / 2;

                let stackOffsetPx = 0;
                const nonZeroDrivers = visibleChartDrivers.filter((d) => (d.weekCounts[w.key] ?? 0) > 0);

                return (
                  <g
                    key={w.key}
                    tabIndex={0}
                    role="button"
                    aria-label={`${w.shortLabel} (${w.rangeLabel}): ${weekTotal}`}
                    onMouseEnter={() => setActiveWeekKey(w.key)}
                    onFocus={() => setActiveWeekKey(w.key)}
                    onClick={() => setActiveWeekKey(w.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveWeekKey(w.key);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={slotX + 2}
                      y={padT - 6}
                      width={Math.max(4, slotW - 4)}
                      height={plotH + 10}
                      rx={8}
                      fill={isInspected ? 'rgba(23, 23, 19, 0.05)' : 'transparent'}
                    />

                    {chartMode === 'stacked' || !isEmployer ? (
                      <>
                        {nonZeroDrivers.map((d, dIdx) => {
                          const count = d.weekCounts[w.key] ?? 0;
                          const segH = (count / yMax) * plotH;
                          const segY = padT + plotH - stackOffsetPx - segH;
                          stackOffsetPx += segH;
                          const isTop = dIdx === nonZeroDrivers.length - 1;
                          const color = stats.colorByNorm.get(d.norm) ?? '#e85d04';
                          return (
                            <rect
                              key={d.norm}
                              x={stackBarX}
                              y={segY}
                              width={stackBarW}
                              height={Math.max(2, segH)}
                              rx={isTop ? 4 : 0}
                              fill={color}
                              stroke="#fffdf8"
                              strokeWidth={nonZeroDrivers.length > 1 ? 1 : 0}
                            />
                          );
                        })}
                        {weekTotal > 0 && (
                          <text
                            x={slotX + slotW / 2}
                            y={padT + plotH - stackOffsetPx - 6}
                            textAnchor="middle"
                            className="mono"
                            fontSize="11"
                            fontWeight="600"
                            fill="#171713"
                          >
                            {weekTotal}
                          </text>
                        )}
                      </>
                    ) : (
                      <>
                        {visibleChartDrivers.map((d, dIdx) => {
                          const count = d.weekCounts[w.key] ?? 0;
                          if (count <= 0) return null;
                          const barH = (count / yMax) * plotH;
                          const barX = groupStartX + dIdx * (groupBarW + gapBetweenBars);
                          const barY = padT + plotH - barH;
                          const color = stats.colorByNorm.get(d.norm) ?? '#e85d04';
                          return (
                            <g key={d.norm}>
                              <rect
                                x={barX}
                                y={barY}
                                width={groupBarW}
                                height={Math.max(2, barH)}
                                rx={3}
                                fill={color}
                              />
                              {groupBarW >= 14 && (
                                <text
                                  x={barX + groupBarW / 2}
                                  y={barY - 5}
                                  textAnchor="middle"
                                  className="mono"
                                  fontSize="10"
                                  fontWeight="600"
                                  fill="#171713"
                                >
                                  {count}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </>
                    )}

                    {/* X-as weeklabel + datumbereik */}
                    <text
                      x={slotX + slotW / 2}
                      y={padT + plotH + 18}
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight={isInspected ? '800' : '600'}
                      fill={isInspected ? '#171713' : '#3a3832'}
                    >
                      {w.shortLabel}
                    </text>
                    {weeks.length <= 8 || wIdx % 2 === 0 || isInspected ? (
                      <text
                        x={slotX + slotW / 2}
                        y={padT + plotH + 34}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#6d6a61"
                      >
                        {w.rangeLabel}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Geselecteerde weekdetail */}
          {inspectedWeek && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[#f7f4ec]/70 px-4 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-[var(--ink)]">{inspectedWeek.shortLabel}</span>
                <span aria-hidden="true" className="text-[var(--muted)]">·</span>
                <span className="text-[var(--muted)]">{inspectedWeek.fullRangeLabel}</span>
                <span aria-hidden="true" className="text-[var(--muted)]">·</span>
                <span className="mono font-semibold text-[var(--ink)]">
                  {visibleChartDrivers.reduce((acc, d) => acc + (d.weekCounts[inspectedWeek.key] ?? 0), 0)}{' '}
                  {t('tripsE').toLowerCase()}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                {visibleChartDrivers
                  .filter((d) => (d.weekCounts[inspectedWeek.key] ?? 0) > 0)
                  .sort((a, b) => (b.weekCounts[inspectedWeek.key] ?? 0) - (a.weekCounts[inspectedWeek.key] ?? 0))
                  .map((d) => {
                    const cnt = d.weekCounts[inspectedWeek.key] ?? 0;
                    const color = stats.colorByNorm.get(d.norm) ?? '#171713';
                    return (
                      <span key={d.norm} className="inline-flex items-center gap-1.5 font-semibold">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                          style={{ backgroundColor: color }}
                          aria-hidden="true"
                        />
                        <span>{d.name}:</span>
                        <span className="mono font-bold">{cnt}</span>
                      </span>
                    );
                  })}
                {visibleChartDrivers.every((d) => (d.weekCounts[inspectedWeek.key] ?? 0) === 0) && (
                  <span className="text-[var(--muted)]">{t('statsNoTripsInWeek')}</span>
                )}
              </div>
            </div>
          )}

          {/* Overzichtstabel per chauffeur per week */}
          {isEmployer && stats.allDrivers.length > 0 && (
            <div className="mt-4 overflow-x-auto border-t border-[var(--line)] pt-4">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--line)] text-left text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    <th className="py-2 pr-4">{t('driver')}</th>
                    {weeks.map((w) => (
                      <th
                        key={w.key}
                        className={`px-2 py-2 text-right whitespace-nowrap ${
                          inspectedWeek?.key === w.key ? 'text-[var(--ink)]' : ''
                        }`}
                        title={w.fullRangeLabel}
                      >
                        {w.shortLabel}
                      </th>
                    ))}
                    <th className="px-2 py-2 text-right whitespace-nowrap text-[var(--ink)]">
                      {t('statsTotalCol')}
                    </th>
                    <th className="pl-2 py-2 text-right whitespace-nowrap">{t('statsDoneCol')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]/60">
                  {stats.allDrivers.map((d) => {
                    const color = stats.colorByNorm.get(d.norm) ?? '#171713';
                    const donePct = d.total > 0 ? Math.round((d.completed / d.total) * 100) : 0;
                    const dimmed = Boolean(spotlightDriver) && spotlightDriver !== d.norm;
                    return (
                      <tr
                        key={d.norm}
                        className={`transition-colors hover:bg-[#f7f4ec]/70 ${dimmed ? 'opacity-45' : ''}`}
                      >
                        <td className="py-2.5 pr-4 font-bold">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                              style={{ backgroundColor: d.total > 0 ? color : '#d9d2c3' }}
                              aria-hidden="true"
                            />
                            {onSelectDriver ? (
                              <button
                                type="button"
                                onClick={() => onSelectDriver(d.name)}
                                className="text-left hover:underline"
                                title={t('viewTripsFor')}
                              >
                                {d.name}
                              </button>
                            ) : (
                              <span>{d.name}</span>
                            )}
                          </div>
                        </td>
                        {weeks.map((w) => {
                          const cnt = d.weekCounts[w.key] ?? 0;
                          return (
                            <td
                              key={w.key}
                              className={`mono px-2 py-2.5 text-right ${
                                cnt > 0 ? 'font-semibold text-[var(--ink)]' : 'text-[var(--muted)]/60'
                              } ${inspectedWeek?.key === w.key ? 'bg-[#f7f4ec]/50' : ''}`}
                            >
                              {cnt > 0 ? cnt : '–'}
                            </td>
                          );
                        })}
                        <td className="mono px-2 py-2.5 text-right font-bold text-[var(--ink)]">
                          {d.total}
                        </td>
                        <td className="mono pl-2 py-2.5 text-right text-xs text-[var(--muted)] whitespace-nowrap">
                          {d.total > 0 ? `${d.completed} (${donePct}%)` : '–'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[var(--line)] font-bold">
                    <td className="py-2.5 pr-4 text-[var(--ink)]">{t('statsTotalCol')}</td>
                    {weeks.map((w) => (
                      <td key={w.key} className="mono px-2 py-2.5 text-right text-[var(--ink)]">
                        {stats.weekTotals[w.key] ?? 0}
                      </td>
                    ))}
                    <td className="mono px-2 py-2.5 text-right text-[var(--accent-dark)]">
                      {stats.totalInWindow}
                    </td>
                    <td className="mono pl-2 py-2.5 text-right text-xs text-[#0a6a33] whitespace-nowrap">
                      {stats.completedInWindow} ({completedPct}%)
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}
        </div>
      )}
    </section>
  );
}
