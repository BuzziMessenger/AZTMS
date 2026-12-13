import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ t }: { t: (key: string) => string }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="btn btn-ghost !border-white/30 !text-white w-full sm:w-auto whitespace-nowrap"
      >
        <Download size={16} /> {t('installApp')}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="btn btn-ghost !border-white/30 !text-white w-full sm:w-auto whitespace-nowrap"
        >
          <Smartphone size={16} /> {t('installAppIOS')}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 text-[var(--ink)]">
            <div className="card w-full max-w-sm p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-lg font-black">{t('installAppIOSTitle')}</h3>
                <button
                  type="button"
                  className="rounded-full border border-[var(--line)] p-1.5"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={t('previewClose')}
                >
                  <X size={16} />
                </button>
              </div>
              <p className="mt-3 text-sm text-[var(--muted)]">{t('installAppIOSStep1')}</p>
              <p className="mt-2 text-sm text-[var(--muted)]">{t('installAppIOSStep2')}</p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="btn btn-dark mt-4 w-full"
              >
                {t('previewClose')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator({ t }: { t: (key: string) => string }) {
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" aria-hidden="true" />
      {t('offlineBanner')}
    </div>
  );
}
