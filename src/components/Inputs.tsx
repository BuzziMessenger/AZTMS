import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export function AzexpressLogo() {
  return (
    <div
      className="flex h-11 shrink-0 flex-col justify-center rounded-[6px] border border-white/15 bg-[#111214] px-2.5 py-1 select-none"
      aria-label="AZexpress Transport Services"
    >
      <span className="text-[13px] font-black tracking-[0.06em] text-[#e8b931] leading-none">
        AZEXPRESS
      </span>
      <span className="mt-1 flex h-[3px] w-full overflow-hidden rounded-full">
        <span className="flex-1 bg-[#0090d8]" />
        <span className="flex-1 bg-[#e30613]" />
        <span className="flex-1 bg-[#009a44]" />
      </span>
      <span className="mt-0.5 text-[7px] font-semibold tracking-[0.12em] text-zinc-400 leading-none uppercase">
        Transport Services
      </span>
    </div>
  );
}

export function NameAutocomplete({
  value,
  onChange,
  names,
  placeholder,
  ariaLabel,
  hint,
  emptyText,
  onSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  names: string[];
  placeholder: string;
  ariaLabel: string;
  hint: string;
  emptyText: string;
  onSubmit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const sorted = useMemo(
    () => [...new Set(names)].sort((a, b) => a.localeCompare(b, 'nl-NL')),
    [names]
  );
  const q = value.trim().toLowerCase();
  const filtered = q ? sorted.filter((n) => n.toLowerCase().includes(q)) : sorted;
  const hasMatch = filtered.length > 0;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <input
          className="field pr-10"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onSubmit) onSubmit();
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'ArrowDown' && filtered[0]) onChange(filtered[0]);
          }}
          placeholder={placeholder}
          autoComplete="off"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="listbox"
          role="combobox"
        />
        <button
          type="button"
          aria-label={ariaLabel}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="absolute inset-y-0 right-0 flex min-h-[44px] w-11 items-center justify-center rounded-r-[10px] text-[var(--muted)]"
        >
          <ChevronDown size={18} className={open ? 'rotate-180 transition-transform' : 'transition-transform'} />
        </button>
      </div>
      {open && (
        <ul
          role="listbox"
          aria-label={ariaLabel}
          className="mt-1 max-h-64 overflow-y-auto rounded-xl border border-[var(--line)] bg-white shadow-lg"
        >
          {filtered.length === 0 ? (
            <li className="px-3 py-3 text-sm text-[var(--muted)]">{emptyText}</li>
          ) : (
            filtered.map((n) => (
              <li key={n}>
                <button
                  type="button"
                  role="option"
                  aria-selected={n === value}
                  onClick={() => {
                    onChange(n);
                    setOpen(false);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-3 text-left text-[15px] font-semibold hover:bg-[#f7f4ec]"
                >
                  <span className="[overflow-wrap:anywhere]">{n}</span>
                  {n === value && <Check size={16} />}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
      <p className="mt-1 text-xs text-[var(--muted)]">{hasMatch ? hint : emptyText}</p>
    </div>
  );
}

export function Dropdown({
  value,
  options,
  onChange,
  ariaLabel,
  buttonClassName,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  ariaLabel: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const current = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative w-full">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className={`${buttonClassName ?? 'field w-full'} flex min-h-[44px] items-center justify-between gap-2 text-left`}
      >
        <span className="min-w-0 truncate">{current?.label ?? value}</span>
        <ChevronDown size={18} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={ariaLabel}
          className="mt-1 max-h-72 overflow-y-auto rounded-xl border border-[var(--line)] bg-white shadow-lg"
        >
          {options.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={o.value === value}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-3 text-left text-[15px] font-semibold text-black hover:bg-[#f7f4ec]"
              >
                <span className="[overflow-wrap:anywhere]">{o.label}</span>
                {o.value === value && <Check size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SignaturePad({
  canvasRef,
  hasStrokeRef,
  onStroke,
  clearLabel,
  drawLabel,
  disabled,
}: {
  canvasRef: { current: HTMLCanvasElement | null };
  hasStrokeRef: { current: boolean };
  onStroke: () => void;
  clearLabel: string;
  drawLabel: string;
  disabled?: boolean;
}) {
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasStrokeRef.current = false;
    onStroke();
  };

  const pos = (e: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  return (
    <div>
      <p className="label">{drawLabel}</p>
      <canvas
        ref={canvasRef}
        width={600}
        height={220}
        aria-label={drawLabel}
        className="h-[140px] w-full touch-none rounded-xl border border-[var(--line)] bg-white"
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drawingRef.current = true;
          lastRef.current = pos(e);
        }}
        onPointerMove={(e) => {
          if (!drawingRef.current) return;
          const canvas = canvasRef.current;
          const ctx = canvas?.getContext('2d');
          const p = pos(e);
          if (!canvas || !ctx || !lastRef.current) return;
          ctx.strokeStyle = '#171713';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(lastRef.current.x, lastRef.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          lastRef.current = p;
          hasStrokeRef.current = true;
          onStroke();
        }}
        onPointerUp={() => {
          drawingRef.current = false;
          lastRef.current = null;
        }}
        onPointerCancel={() => {
          drawingRef.current = false;
          lastRef.current = null;
        }}
      />
      <button type="button" className="btn btn-ghost mt-2" onClick={clear} disabled={disabled}>
        {clearLabel}
      </button>
    </div>
  );
}
