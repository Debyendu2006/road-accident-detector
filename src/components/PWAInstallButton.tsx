import React, { useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onOpenApkGuide?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ onOpenApkGuide }) => {
  const { canNativeInstall, isInstalled, isIOS, triggerInstall } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (canNativeInstall) {
      const outcome = await triggerInstall();
      if (outcome !== 'unavailable') {
        return;
      }
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5 text-red-400" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white">
              Install RoadGuard SOS on your Android phone
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              {canNativeInstall
                ? 'Install directly to your Android home screen for full-screen GPS & sensor testing, or check the APK build guide.'
                : 'Open this URL in Android Chrome to install directly as a full-screen mobile app, or build an APK via GitHub Actions.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleClick}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {canNativeInstall ? 'Install App' : 'Mobile Install Steps'}
          </button>
          {onOpenApkGuide && (
            <button
              type="button"
              onClick={onOpenApkGuide}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            >
              APK Build Setup
            </button>
          )}
        </div>
      </div>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 id="pwa-install-guide-title" className="text-lg font-bold text-slate-900">
                  {isIOS ? 'Install on iPhone / iPad' : 'Install on Android Phone'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Runs full-screen with real device GPS, accelerometer, alarm, and SMS/112 dialing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install instructions"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold bg-slate-100 text-slate-900 rounded-md px-2 py-0.5 mt-0.5">
                    1
                  </span>
                  <span>
                    Open this app URL in <strong>Safari</strong>, then tap the{' '}
                    <Share className="inline w-4 h-4 text-slate-900 mx-0.5" /> <strong>Share</strong> button.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold bg-slate-100 text-slate-900 rounded-md px-2 py-0.5 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>, then confirm <strong>Add</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold bg-slate-100 text-slate-900 rounded-md px-2 py-0.5 mt-0.5">
                    1
                  </span>
                  <span>
                    Open the shared app URL directly in <strong>Chrome for Android</strong> (not inside a preview frame).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold bg-slate-100 text-slate-900 rounded-md px-2 py-0.5 mt-0.5">
                    2
                  </span>
                  <span>
                    Tap Chrome&apos;s <MoreVertical className="inline w-4 h-4 text-slate-900" /> menu in the top-right corner and choose{' '}
                    <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-bold bg-slate-100 text-slate-900 rounded-md px-2 py-0.5 mt-0.5">
                    3
                  </span>
                  <span>
                    To generate a standalone <strong>.apk</strong> file instead, open the <strong>Build Guide</strong> tab for the included GitHub Actions Capacitor APK workflow.
                  </span>
                </li>
              </ol>
            )}

            <div className="mt-6 flex items-center justify-end gap-2">
              {onOpenApkGuide && (
                <button
                  type="button"
                  onClick={() => {
                    setShowGuideModal(false);
                    onOpenApkGuide();
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  View APK Build Guide
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
