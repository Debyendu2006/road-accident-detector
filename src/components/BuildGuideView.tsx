import React, { useState } from 'react';
import { Check, Copy, Cpu, Printer, ShieldAlert, Smartphone } from 'lucide-react';
import { COUNTDOWN_SECONDS, MEDICAL_SAFETY_DISCLAIMER } from '../constants/safety';
import { BuildChecklistState } from '../types/safety';

interface BuildGuideViewProps {
  checklist: BuildChecklistState;
  onToggleTask: (taskId: string) => void;
}

interface BuildPhase {
  id: string;
  phaseTitle: string;
  subtitle: string;
  kotlinPrompt: string;
  tasks: Array<{ id: string; label: string }>;
}

const PHASES: BuildPhase[] = [
  {
    id: 'phase-1',
    phaseTitle: '01. Phase 1 — SOS Basics',
    subtitle: 'Contacts screen, manual SOS button, GPS coordinates, and SMS map link.',
    kotlinPrompt:
      'In Android Studio (Kotlin + Jetpack Compose), create Phase 1 of RoadGuard SOS: a Contacts screen storing emergency contacts and blood group in Room/DataStore, plus a Home screen with a big SOS button that reads FusedLocationProviderClient GPS coordinates and opens/sends an SMS containing a https://maps.google.com/?q=LAT,LNG link.',
    tasks: [
      { id: 'p1-contacts', label: 'Save emergency contacts and medical ID (blood group, allergies)' },
      { id: 'p1-gps', label: 'Fetch current GPS latitude and longitude on SOS press' },
      { id: 'p1-sms', label: 'Format Google Maps link SMS and test with own phone number' },
    ],
  },
  {
    id: 'phase-2',
    phaseTitle: '02. Phase 2 — Crash Detection',
    subtitle: 'Accelerometer, gyroscope, speed delta fusion, and 12-second alarm countdown.',
    kotlinPrompt:
      'Add Phase 2 to our Kotlin app: register SensorManager listeners for TYPE_ACCELEROMETER and TYPE_GYROSCOPE at SENSOR_DELAY_GAME. Trigger a 12-second full-screen CountdownActivity with ToneGenerator alarm, vibration, and an "I\'m OK" cancel button only when impact > 4G coincides with a sharp GPS speed drop and post-impact stillness.',
    tasks: [
      { id: 'p2-sensors', label: 'Read accelerometer, gyroscope tilt, and GPS speed smoothly' },
      { id: 'p2-fusion', label: 'Combine impact spike + sharp speed drop + bike lean/fall rules' },
      { id: 'p2-countdown', label: 'Build 12s audible countdown screen with large "I\'m OK" cancel button' },
    ],
  },
  {
    id: 'phase-3',
    phaseTitle: '03. Phase 3 — Smart Features & Auto-Dial 112 Fallback',
    subtitle: 'Bluetooth driving mode, hospital finder, ACTION_CALL auto-dialing, and India zero-balance 112 fallback.',
    kotlinPrompt:
      'Implement Phase 3: detect car Bluetooth + ActivityRecognitionClient IN_VEHICLE transitions to start DrivingModeForegroundService. Add Places SDK (New) hospital finder, and use TelecomManager/Intent.ACTION_CALL (CALL_PHONE) to auto-dial the primary emergency contact—if the call disconnects due to no balance/recharge or fails within 8s, automatically fall back to dialing 112 (India toll-free emergency number).',
    tasks: [
      { id: 'p3-bt', label: 'Auto-start driving mode on car Bluetooth + vehicle motion' },
      { id: 'p3-hospitals', label: 'Display nearby hospitals using Google Maps & Places API (New)' },
      { id: 'p3-112', label: 'Auto-dial primary contact with automatic fallback to 112 if SIM has no recharge' },
    ],
  },
  {
    id: 'phase-4',
    phaseTitle: '04. Phase 4 — Polish & Testing',
    subtitle: 'Battery optimization, foreground permissions, false-alarm tuning, and Play policy.',
    kotlinPrompt:
      'Audit RoadGuard SOS for Android 14+ foregroundServiceType="location", runtime permission prompts (Location, Activity Recognition, Notifications), adaptive sensor sampling to cut battery drain, and replace direct SEND_SMS with a backend Twilio/SMS relay endpoint for Google Play compliance.',
    tasks: [
      { id: 'p4-perms', label: 'Verify Android foreground notification and all runtime permissions' },
      { id: 'p4-tuning', label: 'Bench-test dropped phone and speed bump false-alarm rejection' },
      { id: 'p4-policy', label: 'Add Privacy Policy and switch Play Store builds to backend SMS relay' },
    ],
  },
  {
    id: 'phase-5',
    phaseTitle: '05. Hardware Add-On — ESP32 Standalone Node',
    subtitle: 'Vehicle-mounted crash beacon working independently of a smartphone.',
    kotlinPrompt:
      'Write ESP32 Arduino/PlatformIO firmware interfacing an MPU6050 accelerometer/gyro, NEO-6M GPS module, and SIM800L GSM modem to detect > 4G vehicle impacts, wait 12 seconds for a physical cancel push-button, and dispatch an SMS with Google Maps coordinates.',
    tasks: [
      { id: 'p5-wiring', label: 'Wire ESP32 + MPU6050 IMU + NEO-6M GPS + SIM800L GSM + buzzer' },
      { id: 'p5-button', label: 'Add physical dashboard "I\'m OK" cancel button and 12s piezo alarm' },
    ],
  },
];

export const BuildGuideView: React.FC<BuildGuideViewProps> = ({ checklist, onToggleTask }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const totalTasks = PHASES.reduce((acc, p) => acc + p.tasks.length, 0);
  const completedTasks = PHASES.reduce(
    (acc, p) => acc + p.tasks.filter((t) => checklist[t.id]).length,
    0
  );

  const copyPrompt = async (id: string, prompt: string) => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Print Action */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Android Studio · Kotlin</span>
            <span aria-hidden="true">·</span>
            <span>Google Maps &amp; Places API</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {completedTasks}/{totalTasks} tasks complete
            </span>
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Club Build Guide &amp; Architecture Brief
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
            Step-by-step build plan from Phase 1 SOS basics in Android Studio to standalone ESP32 vehicle hardware, plus real-world constraints and security protections.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Print 1-Page Club Doc
        </button>
      </section>

      {/* Install on Mobile & Build Downloadable Android APK */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-red-600" />
              Test on Android Mobile &amp; Generate a Downloadable .APK
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              This web sandbox has no Android SDK installed, so two ready-to-use mobile packaging paths are pre-configured in your project.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              copyPrompt(
                'capacitor-cli',
                'npm install @capacitor/core @capacitor/cli @capacitor/android && npm run build && npx cap add android && npx cap open android'
              )
            }
            className="no-print min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedId === 'capacitor-cli' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedId === 'capacitor-cli' ? 'Copied CLI' : 'Copy Capacitor CLI'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              1. Instant Phone Install (Zero Build Needed — Works Now)
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              RoadGuard SOS is configured as an installable Progressive Web App (PWA). Open the shared app URL in{' '}
              <strong className="text-slate-900 dark:text-white">Android Chrome</strong> and tap{' '}
              <strong className="text-slate-900 dark:text-white">Install App</strong> (or Chrome menu <code className="font-mono">⋮ → Install app</code>) to test real device GPS, motion sensors, offline mode, alarm, and <code className="font-mono">112</code> dialing full-screen.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              2. Cloud .APK Download (GitHub Actions + Capacitor)
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <code className="font-mono">capacitor.config.json</code> and{' '}
              <code className="font-mono">.github/workflows/build-apk.yml</code> are already included. Export/push this repo to GitHub, open the{' '}
              <strong className="text-slate-900 dark:text-white">Actions</strong> tab, run <strong className="text-slate-900 dark:text-white">Build RoadGuard SOS Android APK</strong>, and download <code className="font-mono">roadguard-sos-debug-apk</code> (<code className="font-mono">app-debug.apk</code>) straight to your Android phone.
            </p>
          </div>
        </div>
      </section>

      {/* Architecture Flow Summary */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">End-to-End Crash Response Flow</h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-5 gap-3">
          {[
            { step: '1. Driving Mode', detail: 'Starts automatically via car Bluetooth + motion, or manual toggle.' },
            { step: '2. Sensor Watch', detail: 'Reads accelerometer, gyroscope, and GPS speed automatically.' },
            { step: '3. Crash Fusion', detail: 'Combines impact spike, sharp speed drop, and bike tilt/fall.' },
            { step: `4. ${COUNTDOWN_SECONDS}s Countdown`, detail: 'Vibrates and sounds alarm; tap "I\'m OK" to cancel false alarm.' },
            { step: '5. Sequential Alert', detail: 'Locks GPS, opens SMS location draft, initiates call/112, shows hospitals.' },
          ].map((item) => (
            <div key={item.step} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
              <div className="text-xs font-bold text-slate-900 dark:text-white">{item.step}</div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Phases + Copyable AI Prompts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {PHASES.map((phase) => (
          <section
            key={phase.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{phase.phaseTitle}</h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{phase.subtitle}</p>
                </div>
                {phase.id === 'phase-5' && <Cpu className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />}
              </div>

              <div className="mt-4 space-y-2">
                {phase.tasks.map((task) => {
                  const checked = Boolean(checklist[task.id]);
                  return (
                    <label
                      key={task.id}
                      className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer py-1"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleTask(task.id)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-slate-900 focus:ring-slate-900"
                      />
                      <span className={checked ? 'line-through text-slate-400 dark:text-slate-500' : ''}>
                        {task.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  AI Prompt for Android Studio / Hardware
                </span>
                <button
                  type="button"
                  onClick={() => copyPrompt(phase.id, phase.kotlinPrompt)}
                  className="no-print text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedId === phase.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedId === phase.id ? 'Copied' : 'Copy Prompt'}
                </button>
              </div>
              <p className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                {phase.kotlinPrompt}
              </p>
            </div>
          </section>
        ))}
      </div>

      {/* Hard Parts, Safe Testing & Pre-Release Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Hard Parts to Plan For</h3>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <li>
              <strong className="text-slate-900 dark:text-white">Browser vs Native APK:</strong> Web browsers require 1 user tap to confirm <code className="font-mono">sms:</code> and <code className="font-mono">tel:</code>. Silent <code className="font-mono">ACTION_CALL</code> and background SMS require a native Android APK or backend SMS relay.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">Background limits:</strong> Android requires a visible foreground notification plus Location, Activity, Notification, and SMS permissions.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">SMS rules:</strong> Google Play restricts direct <code className="font-mono">SEND_SMS</code> permission—production Play Store releases should route alerts via a backend SMS API.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">Hospitals:</strong> Apps show nearby hospitals and call 112; direct hospital messaging requires formal ER partnerships.
            </li>
          </ul>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Safe Testing Rules &amp; Costs</h3>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <li>
              <strong className="text-slate-900 dark:text-white">Simulate safely:</strong> Test crash logic by shaking the phone in Test Mode—never by real driving or crashing.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">Protect emergency lines:</strong> Test SMS with your own or a friend&apos;s number and never auto-call 112 during testing.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">Free to start:</strong> Android Studio, phone testing, and Google Maps Platform free usage credit cost $0; later costs are per-SMS provider fees and the one-time Play Store fee.
            </li>
          </ul>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-red-600" />
            Device Security &amp; Pre-Release
          </h3>
          <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <li>
              <strong className="text-slate-900 dark:text-white">Mobile safeguards active:</strong> Blocks hidden dial-code (<code className="font-mono">*</code>/<code className="font-mono">#</code>) injection, enforces HTTPS-only external links, disables WebView debugging, and blocks cleartext HTTP/ADB backups in APK builds.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">Privacy Policy:</strong> Publish a clear policy covering GPS location, sensor telemetry, and saved contacts.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-white">Safety Disclaimer:</strong> {MEDICAL_SAFETY_DISCLAIMER} Does not replace official 112 services.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
};
