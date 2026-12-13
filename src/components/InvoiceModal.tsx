import { Download, Mail, Printer, X } from 'lucide-react';
import { fmtMoney } from '../i18n';
import type { Trip } from '../types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function InvoiceModal({
  trip,
  amountCents,
  vatPercent,
  reference,
  customerEmail,
  invoiceNote,
  dueDate,
  fmtDate,
  onMarkSent,
  onClose,
}: {
  trip: Trip;
  amountCents: number;
  vatPercent: number;
  reference: string;
  customerEmail: string;
  invoiceNote: string;
  dueDate: string;
  fmtDate: (value: string) => string;
  onMarkSent: () => Promise<void>;
  onClose: () => void;
}) {
  const vatCents = Math.round((amountCents * vatPercent) / 100);
  const totalInclCents = amountCents + vatCents;
  const invoiceNo = reference || `FAC-${trip.tripDate.slice(0, 4)}-${String(trip.tripNumber).padStart(4, '0')}`;
  const todayStr = new Date().toISOString().slice(0, 10);

  const handleDownloadHtml = () => {
    const html = `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8" />
<title>Factuur ${escapeHtml(invoiceNo)} - AZexpress</title>
<style>
  body { font-family: Arial, sans-serif; color: #171713; margin: 40px; line-height: 1.5; }
  .head { display: flex; justify-content: space-between; border-bottom: 2px solid #171713; padding-bottom: 16px; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; margin-top: 20px; }
  th, td { border-bottom: 1px solid #d9d2c3; padding: 10px 6px; text-align: left; }
  .right { text-align: right; }
  .total { font-weight: bold; font-size: 1.15em; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>AZexpress Transport</h1>
      <p>Factuurnummer: <strong>${escapeHtml(invoiceNo)}</strong></p>
      <p>Ritcode: ${escapeHtml(trip.tripCode || `Rit ${trip.tripNumber}`)}</p>
    </div>
    <div class="right">
      <p>Factuurdatum: ${escapeHtml(fmtDate(todayStr))}</p>
      ${dueDate ? `<p>Vervaldatum: ${escapeHtml(fmtDate(dueDate))}</p>` : ''}
      <p>Opdrachtgever: <strong>${escapeHtml(trip.client || '—')}</strong></p>
      ${customerEmail ? `<p>${escapeHtml(customerEmail)}</p>` : ''}
    </div>
  </div>
  <p><strong>Chauffeur:</strong> ${escapeHtml(trip.assignedDriver || trip.driver || '—')} · <strong>Kenteken:</strong> ${escapeHtml(trip.plate || '—')}</p>
  ${trip.loadingAddress ? `<p><strong>Laadadres:</strong> ${escapeHtml(trip.loadingAddress)} (${escapeHtml(trip.loadingDate || trip.tripDate)} ${escapeHtml(trip.loadingTime)})</p>` : ''}
  ${trip.unloadingAddress ? `<p><strong>Losadres:</strong> ${escapeHtml(trip.unloadingAddress)} (${escapeHtml(trip.unloadingDate || trip.tripDate)} ${escapeHtml(trip.unloadingTime)})</p>` : ''}
  <table>
    <thead>
      <tr><th>Omschrijving</th><th class="right">Bedrag excl. BTW</th></tr>
    </thead>
    <tbody>
      <tr>
        <td>${escapeHtml(invoiceNote || `Transportdienst rit ${trip.tripNumber}${trip.cargoDescription ? ` — ${trip.cargoDescription}` : ''}`)}</td>
        <td class="right">${escapeHtml(fmtMoney(amountCents))}</td>
      </tr>
      <tr>
        <td>BTW (${vatPercent}%)</td>
        <td class="right">${escapeHtml(fmtMoney(vatCents))}</td>
      </tr>
      <tr class="total">
        <td>Totaal te voldoen incl. BTW</td>
        <td class="right">${escapeHtml(fmtMoney(totalInclCents))}</td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${invoiceNo}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const mailtoSubject = encodeURIComponent(`Factuur ${invoiceNo} — AZexpress Transport (Rit ${trip.tripNumber})`);
  const mailtoBody = encodeURIComponent(
    `Beste ${trip.contactName || trip.client || 'relatie'},\n\nHierbij ontvangt u de factuurgegevens voor rit ${trip.tripNumber}${trip.tripCode ? ` (${trip.tripCode})` : ''}.\n\nFactuurnummer: ${invoiceNo}\nOmschrijving: ${invoiceNote || trip.cargoDescription || `Transportdienst rit ${trip.tripNumber}`}\nSubtotaal excl. BTW: ${fmtMoney(amountCents)}\nBTW (${vatPercent}%): ${fmtMoney(vatCents)}\nTotaal incl. BTW: ${fmtMoney(totalInclCents)}${dueDate ? `\nVervaldatum: ${fmtDate(dueDate)}` : ''}\n\nMet vriendelijke groet,\nAZexpress Transport`
  );
  const mailtoHref = `mailto:${encodeURIComponent(customerEmail)}?subject=${mailtoSubject}&body=${mailtoBody}`;

  return (
    <div
      className="invoice-print-overlay fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-4"
      onClick={onClose}
    >
      <div
        className="invoice-print-sheet card w-full max-w-2xl bg-white p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
          <h3 className="text-lg font-extrabold">Factuurvoorbeeld · {invoiceNo}</h3>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-dark text-xs" onClick={() => window.print()}>
              <Printer size={15} /> Afdrukken / PDF
            </button>
            <button type="button" className="btn btn-ghost text-xs" onClick={handleDownloadHtml}>
              <Download size={15} /> Opslaan (.html)
            </button>
            <a
              href={mailtoHref}
              className="btn btn-primary text-xs"
              onClick={() => {
                void onMarkSent();
              }}
            >
              <Mail size={15} /> Versturen & markeer verstuurd
            </a>
            <button type="button" className="btn btn-ghost text-xs" onClick={onClose} aria-label="Sluiten">
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap justify-between gap-4 border-b-2 border-[var(--ink)] pb-4">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight">AZexpress Transport</h2>
              <p className="mono mt-1 font-bold">Factuur: {invoiceNo}</p>
              <p className="mono text-xs text-[var(--muted)]">
                Rit {trip.tripNumber} {trip.tripCode ? `· ${trip.tripCode}` : ''}
              </p>
            </div>
            <div className="text-right">
              <p className="font-extrabold">{trip.client || 'Opdrachtgever'}</p>
              {trip.contactName && <p className="text-xs text-[var(--muted)]">T.a.v. {trip.contactName}</p>}
              {customerEmail && <p className="text-xs text-[var(--muted)]">{customerEmail}</p>}
              <p className="mt-1 text-xs">Factuurdatum: {fmtDate(todayStr)}</p>
              {dueDate && <p className="text-xs font-bold">Vervaldatum: {fmtDate(dueDate)}</p>}
            </div>
          </div>

          <div className="grid gap-3 rounded-xl bg-[#f7f4ec] p-3 text-xs sm:grid-cols-2">
            <div>
              <p className="font-bold uppercase tracking-wider text-[var(--muted)]">Ritgegevens</p>
              <p className="mt-1">Datum: {fmtDate(trip.tripDate)}</p>
              <p>Chauffeur: {trip.assignedDriver || trip.driver || '—'}</p>
              <p>Kenteken: {trip.plate || '—'}</p>
            </div>
            <div>
              <p className="font-bold uppercase tracking-wider text-[var(--muted)]">Traject</p>
              <p className="mt-1">Laden: {trip.loadingAddress || '—'}</p>
              <p>Lossen: {trip.unloadingAddress || '—'}</p>
            </div>
          </div>

          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--ink)] text-left text-xs uppercase tracking-wider text-[var(--muted)]">
                <th className="py-2">Omschrijving</th>
                <th className="py-2 text-right">Bedrag</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-[var(--line)]">
                <td className="py-3">
                  {invoiceNote ||
                    `Transportopdracht rit ${trip.tripNumber}${trip.cargoDescription ? ` — ${trip.cargoDescription}` : ''}`}
                </td>
                <td className="mono py-3 text-right font-semibold">{fmtMoney(amountCents)}</td>
              </tr>
              <tr className="border-b border-[var(--line)]">
                <td className="py-2 text-[var(--muted)]">BTW ({vatPercent}%)</td>
                <td className="mono py-2 text-right">{fmtMoney(vatCents)}</td>
              </tr>
              <tr>
                <td className="py-3 text-base font-extrabold">Totaal te voldoen (incl. BTW)</td>
                <td className="mono py-3 text-right text-lg font-extrabold">{fmtMoney(totalInclCents)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
