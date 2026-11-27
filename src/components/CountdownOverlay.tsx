import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FlaskConical,
  HeartPulse,
  Hospital,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { COUNTDOWN_SECONDS, MEDICAL_SAFETY_DISCLAIMER } from '../constants/safety';
import {
  CrashDetectionSignals,
  CrashMatrixDecision,
  CustomEmergencyNumber,
  EmergencyContact,
  GeoLocationState,
  MedicalProfile,
} from '../types/safety';
import { emergencyAlarm } from '../utils/alarmAudio';
import { buildSmsHref, buildEmergencySmsText, buildImOkFollowUpText, buildWhatsAppFallbackHref } from '../utils/crashEngine';
import { sanitizePhoneNumber } from '../utils/security';
import { getOrCreateDeviceId } from '../utils/storage';

const MAX_RECIPIENTS_PER_SOS = 5;

interface CountdownOverlayProps {
  triggerLabel: string;
  initialDispatched?: boolean;
  isTestMode?: boolean;
  signals: CrashDetectionSignals | null;
  matrixDecision: CrashMatrixDecision | null;
  contacts: EmergencyContact[];
  customNumbers: CustomEmergencyNumber[];
  medicalProfile: MedicalProfile;
  location: GeoLocationState;
  isOnline: boolean;
  onCancelOk: () => void;
  onAlertDispatched: (summaryNote: string) => void;
  onImOkFollowUpSent: (summaryNote: string) => void;
  onOpenHospitals: () => void;
}

type SequenceStepState = 'pending' | 'running' | 'done' | 'needs-tap' | 'simulated';

export const CountdownOverlay: React.FC<CountdownOverlayProps> = ({
  triggerLabel,
  initialDispatched = false,
  isTestMode = false,
  signals,
  matrixDecision,
  contacts,
  customNumbers,
  medicalProfile,
  location,
  isOnline,
  onCancelOk,
  onAlertDispatched,
  onImOkFollowUpSent,
  onOpenHospitals,
}) => {
  const totalCountdownSeconds = matrixDecision?.countdownSeconds ?? COUNTDOWN_SECONDS;

  const [secondsLeft, setSecondsLeft] = useState(
    initialDispatched ? 0 : totalCountdownSeconds
  );
  const [dispatched, setDispatched] = useState(initialDispatched);
  const [notifiedContacts, setNotifiedContacts] = useState(initialDispatched);
  const [followUpStatus, setFollowUpStatus] = useState<'idle' | 'sending' | 'sent' | 'fallback'>(
    'idle'
  );
  const [muted, setMuted] = useState(false);
  const [copiedSms, setCopiedSms] = useState(false);
  const [allowReal112, setAllowReal112] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [serverSmsStatus, setServerSmsStatus] = useState<string | null>(null);

  const [sequenceStatus, setSequenceStatus] = useState<{
    gpsPacket: SequenceStepState;
    smsLaunch: SequenceStepState;
    voiceCall: SequenceStepState;
    hospitalReady: SequenceStepState;
  }>({
    gpsPacket: 'pending',
    smsLaunch: 'pending',
    voiceCall: 'pending',
    hospitalReady: 'pending',
  });

  const smsLinkRef = useRef<HTMLAnchorElement | null>(null);
  const imOkSmsLinkRef = useRef<HTMLAnchorElement | null>(null);
  const sequenceStartedRef = useRef(false);
  const deviceIdRef = useRef<string>(getOrCreateDeviceId());
  const dispatchTokenPromiseRef = useRef<Promise<string | null> | null>(null);

  const smsText = buildEmergencySmsText({
    profile: medicalProfile,
    lat: location.lat,
    lng: location.lng,
    triggerLabel,
    decisionLabel: matrixDecision?.decisionLabel,
    lastHeartRate: matrixDecision?.lastHeartRate ?? null,
    unconfirmedLabel: matrixDecision?.unconfirmedLabel,
  });

  const imOkText = buildImOkFollowUpText({
    profile: medicalProfile,
    lat: location.lat,
    lng: location.lng,
  });

  const smsHref = buildSmsHref(contacts, smsText);
  const imOkSmsHref = buildSmsHref(contacts, imOkText);
  const whatsappHref = buildWhatsAppFallbackHref(contacts, smsText);

  // Prioritize primary contact first, cap server SMS recipients at MAX_RECIPIENTS_PER_SOS (5)
  const activeRecipients = [...contacts]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    .filter((c) => c.smsEnabled && sanitizePhoneNumber(c.phone).length > 0);
  const recipientPhones = activeRecipients
    .map((c) => sanitizePhoneNumber(c.phone))
    .filter((p) => p.length >= 7)
    .slice(0, MAX_RECIPIENTS_PER_SOS);

  const primaryContact =
    contacts.find((c) => c.isPrimary && sanitizePhoneNumber(c.phone).length > 0) ??
    activeRecipients[0] ??
    null;

  const primaryPhoneSafe = primaryContact ? sanitizePhoneNumber(primaryContact.phone) : '';
  const indiaFallbackNumbers = customNumbers.filter(
    (n) => n.worksWithoutRecharge && sanitizePhoneNumber(n.number).length > 0
  );

  // Register this active countdown with the backend so POST /api/sos can verify dispatch origin
  useEffect(() => {
    if (isTestMode || !isOnline) {
      dispatchTokenPromiseRef.current = Promise.resolve(null);
      return;
    }

    dispatchTokenPromiseRef.current = (async () => {
      try {
        const res = await fetch('/api/sos/start-countdown', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: deviceIdRef.current,
            countdownSeconds: totalCountdownSeconds,
            isTestMode: false,
          }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { ok?: boolean; dispatchToken?: string };
        return data.ok && typeof data.dispatchToken === 'string' ? data.dispatchToken : null;
      } catch {
        return null;
      }
    })();
  }, [isOnline, isTestMode, totalCountdownSeconds]);

  // Sequential automated emergency workflow
  const runSequentialEmergencyTasks = useCallback(async () => {
    if (sequenceStartedRef.current) return;
    sequenceStartedRef.current = true;

    setSequenceStatus({
      gpsPacket: 'running',
      smsLaunch: 'pending',
      voiceCall: 'pending',
      hospitalReady: 'pending',
    });

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(smsText);
        setCopiedSms(true);
      }
    } catch {
      // Clipboard may require focus
    }

    // HARD RULE (A6): TEST MODE NEVER dispatches real SMS or real voice calls
    if (isTestMode) {
      setServerSmsStatus(
        'TEST MODE active: Real Express /api/sos SMS and emergency calls were blocked safely.'
      );
      setSequenceStatus({
        gpsPacket: 'simulated',
        smsLaunch: 'simulated',
        voiceCall: 'simulated',
        hospitalReady: 'done',
      });
      setNotifiedContacts(true);
      onAlertDispatched(
        `[TEST MODE] Simulated dispatch (${matrixDecision?.decisionLabel || 'MANUAL'}) for ${activeRecipients.length} contact(s). No real SMS or call sent.`
      );
      return;
    }

    setSequenceStatus((prev) => ({
      ...prev,
      gpsPacket: 'done',
      smsLaunch: 'running',
    }));

    // Step 2: Dispatch via Express /api/sos when online, recipients exist, and active token is present
    let apiSent = false;
    if (isOnline && recipientPhones.length > 0) {
      try {
        const dispatchToken = dispatchTokenPromiseRef.current
          ? await dispatchTokenPromiseRef.current
          : null;

        if (dispatchToken) {
          const res = await fetch('/api/sos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kind: 'sos',
              isTestMode: false,
              deviceId: deviceIdRef.current,
              dispatchToken,
              recipients: recipientPhones,
              message: smsText,
            }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            skipped?: boolean;
            fallbackRequired?: boolean;
            provider?: string;
            deliveredCount?: number;
            message?: string;
            error?: string;
          };
          if (res.ok && data.ok) {
            apiSent = true;
            setServerSmsStatus(
              `Real SMS sent via server (${data.provider}) to ${data.deliveredCount ?? recipientPhones.length} contact(s).`
            );
          } else {
            setServerSmsStatus(
              data.skipped
                ? 'Using device SMS composer fallback (no server SMS provider configured).'
                : data.message || data.error || 'Using device SMS composer fallback.'
            );
          }
        } else {
          setServerSmsStatus('Using device SMS composer fallback.');
        }
      } catch {
        setServerSmsStatus('Using device SMS composer fallback.');
      }
    } else if (!isOnline) {
      setServerSmsStatus('Device offline; launched cellular sms: composer fallback.');
    } else {
      setServerSmsStatus('No SMS-enabled recipients configured; prepared SOS packet.');
    }

    if (!apiSent) {
      await new Promise((r) => window.setTimeout(r, 300));
      try {
        if (smsLinkRef.current) {
          smsLinkRef.current.click();
        }
      } catch {
        // Fallback link remains visible on screen
      }
    }

    setNotifiedContacts(true);
    setSequenceStatus((prev) => ({
      ...prev,
      smsLaunch: apiSent ? 'done' : 'needs-tap',
      voiceCall: 'running',
    }));

    onAlertDispatched(
      apiSent
        ? `Dispatched SMS via backend API (${matrixDecision?.decisionLabel || 'MANUAL'}) to ${recipientPhones.length} contact(s).`
        : `Prepared sms: composer fallback (${matrixDecision?.decisionLabel || 'MANUAL'}) for ${activeRecipients.length} contact(s).`
    );

    // Step 3: Voice call escalation only when user unlocked emergency dialing
    await new Promise((r) => window.setTimeout(r, 600));
    if (allowReal112) {
      const target = primaryPhoneSafe || '112';
      try {
        window.location.href = `tel:${target}`;
      } catch {
        // Browser prevented automatic dialer jump
      }
    }

    setSequenceStatus((prev) => ({
      ...prev,
      voiceCall: 'needs-tap',
      hospitalReady: 'done',
    }));
  }, [
    activeRecipients.length,
    allowReal112,
    isOnline,
    isTestMode,
    matrixDecision?.decisionLabel,
    onAlertDispatched,
    primaryPhoneSafe,
    recipientPhones,
    smsText,
  ]);

  useEffect(() => {
    if (initialDispatched) {
      void runSequentialEmergencyTasks();
      return;
    }
    emergencyAlarm.start(muted);
    return () => {
      emergencyAlarm.stop();
    };
  }, []);

  useEffect(() => {
    if (!dispatched) {
      emergencyAlarm.setMuted(muted);
    }
  }, [muted, dispatched]);

  useEffect(() => {
    if (dispatched) {
      emergencyAlarm.stop();
      return;
    }

    if (secondsLeft <= 0) {
      setDispatched(true);
      void runSequentialEmergencyTasks();
      return;
    }

    const timer = window.setTimeout(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [secondsLeft, dispatched, runSequentialEmergencyTasks]);

  const handleDispatchNow = () => {
    setDispatched(true);
    emergencyAlarm.stop();
    void runSequentialEmergencyTasks();
  };

  const handleSendImOkFollowUp = async () => {
    setFollowUpStatus('sending');

    if (isTestMode) {
      setFollowUpStatus('sent');
      onImOkFollowUpSent(
        '[TEST MODE] Simulated "I\'m OK" follow-up message logged without sending real SMS.'
      );
      window.setTimeout(() => onCancelOk(), 900);
      return;
    }

    let apiSent = false;
    if (isOnline && recipientPhones.length > 0) {
      try {
        const dispatchToken = dispatchTokenPromiseRef.current
          ? await dispatchTokenPromiseRef.current
          : null;
        if (dispatchToken) {
          const res = await fetch('/api/sos', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kind: 'im_ok',
              isTestMode: false,
              deviceId: deviceIdRef.current,
              dispatchToken,
              recipients: recipientPhones,
              message: imOkText,
            }),
          });
          const data = (await res.json()) as { ok?: boolean };
          if (res.ok && data.ok) {
            apiSent = true;
          }
        }
      } catch {
        apiSent = false;
      }
    }

    if (apiSent) {
      setFollowUpStatus('sent');
      onImOkFollowUpSent(
        `Sent "I'm OK" follow-up SMS via backend to ${recipientPhones.length} contact(s).`
      );
      window.setTimeout(() => onCancelOk(), 900);
    } else {
      setFollowUpStatus('fallback');
      try {
        imOkSmsLinkRef.current?.click();
      } catch {
        // User can also tap the visible button
      }
      onImOkFollowUpSent(
        `Prepared "I'm OK" follow-up SMS draft for ${activeRecipients.length} contact(s).`
      );
    }
  };

  const handleCopySms = async () => {
    try {
      await navigator.clipboard.writeText(smsText);
      setCopiedSms(true);
      window.setTimeout(() => setCopiedSms(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const progress = Math.max(0, (secondsLeft / Math.max(1, totalCountdownSeconds)) * 100);
  const radius = 78;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress / 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Emergency Crash Countdown"
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md text-white flex items-center justify-center p-4 overflow-y-auto"
    >
      {/* Hidden safe SMS intent anchors used by non-test sequential dispatch & follow-up */}
      {!isTestMode && (
        <>
          <a ref={smsLinkRef} href={smsHref} className="hidden" aria-hidden="true" tabIndex={-1}>
            SMS Intent
          </a>
          <a
            ref={imOkSmsLinkRef}
            href={imOkSmsHref}
            className="hidden"
            aria-hidden="true"
            tabIndex={-1}
          >
            I am OK SMS Intent
          </a>
        </>
      )}

      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl my-auto">
        {isTestMode && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-amber-950/80 border border-amber-700/70 text-amber-200 text-xs font-semibold flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              TEST MODE ACTIVE — Simulation only. Real SMS dispatch and 112 calling are completely disabled.
            </span>
          </div>
        )}

        {!dispatched ? (
          <div className="flex flex-col items-center text-center">
            <div className="w-full flex items-center justify-between gap-4">
              <span className="text-xs font-medium text-red-400">
                {triggerLabel}
                {matrixDecision ? ` · ${matrixDecision.decisionLabel}` : ''} ·{' '}
                {totalCountdownSeconds}s Countdown Active
              </span>
              <button
                type="button"
                onClick={() => setMuted(!muted)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                {muted ? 'Unmute Alarm' : 'Mute Alarm'}
              </button>
            </div>

            {/* Countdown Ring */}
            <div className="relative mt-6 mb-5 w-48 h-48 flex items-center justify-center">
              <svg className="w-48 h-48 -rotate-90" viewBox="0 0 180 180">
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  stroke="#1e293b"
                  strokeWidth="10"
                  fill="none"
                />
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  stroke={matrixDecision?.decision === 'PHONE_ONLY_EVENT' ? '#f59e0b' : '#dc2626'}
                  strokeWidth="10"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-700 ease-linear"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-6xl font-bold tabular-nums text-white">
                  {secondsLeft}
                </span>
                <span className="text-xs text-slate-400 mt-1">seconds</span>
              </div>
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              {matrixDecision?.promptHeadline || 'Are you okay? Crash impact detected.'}
            </h2>
            <p className="mt-2 text-sm text-slate-300 max-w-lg">
              {matrixDecision?.reason ||
                signals?.reason ||
                `If you do not cancel within ${totalCountdownSeconds} seconds, RoadGuard SOS will dispatch your live location and emergency alert.`}
            </p>

            {matrixDecision?.lastHeartRate !== null &&
              matrixDecision?.lastHeartRate !== undefined && (
                <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 text-xs text-slate-200 font-mono">
                  <HeartPulse className="w-3.5 h-3.5 text-red-400" />
                  Last Watch HR: {matrixDecision.lastHeartRate} bpm · Decision:{' '}
                  {matrixDecision.decisionLabel}
                </div>
              )}

            {/* Primary Safe Cancel CTA (Only user tapping I'm OK can cancel) */}
            <div className="mt-7 w-full space-y-3">
              <button
                type="button"
                onClick={() => {
                  emergencyAlarm.stop();
                  onCancelOk();
                }}
                className="w-full min-h-[60px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-display font-bold text-lg flex items-center justify-center gap-2.5 transition-all cursor-pointer"
              >
                <ShieldCheck className="w-5 h-5" />
                I&apos;m OK — Cancel Alert
              </button>

              <button
                type="button"
                onClick={handleDispatchNow}
                className="w-full min-h-[48px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isTestMode ? 'Simulate Dispatch Now (Test Mode)' : 'Send Emergency Alert Now'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-red-400">
                  {triggerLabel}
                  {matrixDecision ? ` · ${matrixDecision.decisionLabel}` : ''} ·{' '}
                  {isTestMode ? 'Simulated Pipeline' : 'Sequential Emergency Pipeline'}
                </div>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
                  {isTestMode
                    ? 'Simulated SOS Packet Ready (No Real Alert Sent)'
                    : 'SOS Location & Alert Dispatched'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onCancelOk}
                aria-label="Close emergency panel"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Stage A7: Follow-up "I'm OK" message after contacts were already notified */}
            {notifiedContacts && (
              <div className="p-4 rounded-2xl bg-emerald-950/60 border border-emerald-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-emerald-100 space-y-1">
                  <div className="font-bold text-sm text-emerald-300">
                    False alarm or safe now?
                  </div>
                  <p>
                    Since contacts were already notified, send an &ldquo;I&apos;m OK&rdquo; follow-up update to stand them down.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={followUpStatus === 'sending' || followUpStatus === 'sent'}
                    onClick={() => void handleSendImOkFollowUp()}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {followUpStatus === 'sending'
                      ? 'Sending Update…'
                      : followUpStatus === 'sent'
                      ? "I'm OK Update Sent"
                      : "I'm OK — Send Follow-Up"}
                  </button>
                  {followUpStatus === 'fallback' && !isTestMode && (
                    <a
                      href={imOkSmsHref}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <MessageSquare className="w-4 h-4" />
                      Open I&apos;m OK SMS
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Sequential Automated Task Tracker */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-300 mb-1">
                Automated Sequential Execution
              </div>
              {serverSmsStatus && (
                <div className="text-xs text-amber-300 pb-2 border-b border-slate-800">
                  {serverSmsStatus}
                </div>
              )}
              {[
                {
                  label: '1. Lock live GPS coordinates & alert payload',
                  state: sequenceStatus.gpsPacket,
                  detail: isTestMode ? 'Simulated safely' : 'Completed automatically',
                },
                {
                  label: `2. Dispatch SMS alert to ${activeRecipients.length} saved contact(s)`,
                  state: sequenceStatus.smsLaunch,
                  detail: isTestMode
                    ? 'Blocked in Test Mode (no real SMS sent)'
                    : sequenceStatus.smsLaunch === 'done'
                    ? 'Delivered via /api/sos backend'
                    : 'Fallback sms: composer ready',
                },
                {
                  label: `3. Voice Call escalation (${primaryContact?.name || 'Primary'} / 112 fallback)`,
                  state: sequenceStatus.voiceCall,
                  detail: isTestMode
                    ? 'Blocked in Test Mode (no real call placed)'
                    : allowReal112
                    ? 'Dialer launched — tap Call'
                    : 'Unlock Dialer below or tap Call directly',
                },
                {
                  label: '4. Nearest hospitals & ER directions',
                  state: sequenceStatus.hospitalReady,
                  detail: 'Ready',
                },
              ].map((step) => (
                <div
                  key={step.label}
                  className="flex items-start justify-between gap-3 py-1.5 border-b last:border-b-0 border-slate-800/80 text-xs"
                >
                  <div className="flex items-start gap-2">
                    <CheckCircle2
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        step.state === 'done'
                          ? 'text-emerald-400'
                          : step.state === 'simulated'
                          ? 'text-sky-400'
                          : step.state === 'needs-tap'
                          ? 'text-amber-400'
                          : 'text-slate-500'
                      }`}
                    />
                    <div>
                      <div className="font-medium text-slate-100">{step.label}</div>
                      <div className="text-[11px] text-slate-400">{step.detail}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {!isOnline && !isTestMode && (
              <div className="p-3.5 rounded-xl bg-amber-950/70 border border-amber-700/60 text-amber-200 text-xs flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>
                    Device appears offline. Cellular SMS link fallback and 112 calling remain ready.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRetryCount((c) => c + 1)}
                  className="px-2.5 py-1 rounded-lg bg-amber-900 hover:bg-amber-800 text-white font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry ({retryCount})
                </button>
              </div>
            )}

            {/* Primary & Fallback Alert Channels */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-300">
                  Alert Payload ({activeRecipients.length} SMS{' '}
                  {activeRecipients.length === 1 ? 'contact' : 'contacts'})
                </span>
                <button
                  type="button"
                  onClick={handleCopySms}
                  className="text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  {copiedSms ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedSms ? 'Copied' : 'Copy Packet'}
                </button>
              </div>

              <p className="font-mono text-xs text-slate-200 leading-relaxed break-words">
                {smsText}
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {!isTestMode ? (
                  <>
                    <a
                      href={smsHref}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-2"
                    >
                      <MessageSquare className="w-4 h-4" />
                      SMS Fallback ({activeRecipients.length})
                    </a>

                    {whatsappHref && (
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-2"
                      >
                        <ExternalLink className="w-4 h-4" />
                        WhatsApp Fallback
                      </a>
                    )}

                    {primaryContact && primaryPhoneSafe && (
                      <a
                        href={`tel:${primaryPhoneSafe}`}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-2"
                      >
                        <PhoneCall className="w-4 h-4" />
                        Call {primaryContact.name.split(' ')[0]}
                      </a>
                    )}
                  </>
                ) : (
                  <span className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 text-amber-300 text-xs font-semibold inline-flex items-center gap-2">
                    <FlaskConical className="w-4 h-4" />
                    Test Mode: Real SMS / WhatsApp / Call links suppressed
                  </span>
                )}

                <button
                  type="button"
                  onClick={onOpenHospitals}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Hospital className="w-4 h-4" />
                  Nearby Hospitals
                </button>
              </div>
            </div>

            {/* Medical ID Quick Responder Summary (Device-Only) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Driver / Rider</div>
                <div className="mt-0.5 text-sm font-semibold text-white">
                  {medicalProfile.fullName || 'Not set'}
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Blood Group</div>
                <div className="mt-0.5 text-sm font-bold text-red-400">
                  {medicalProfile.bloodGroup}
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-xs text-slate-400">Allergies</div>
                <div className="mt-0.5 text-sm font-medium text-white truncate">
                  {medicalProfile.allergies || 'None listed'}
                </div>
              </div>
            </div>

            {/* Call Escalation & India Toll-Free Fallback (Locked in Test Mode) */}
            {!isTestMode && (
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-amber-400">
                      Call Escalation &amp; India Zero-Balance Fallback
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      India emergency numbers (<span className="font-mono text-slate-200">112 / 108 / 100</span>) connect toll-free even with zero balance.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAllowReal112((v) => !v)}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    {allowReal112 ? 'Lock Safe Mode' : 'Unlock Emergency Dial'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {allowReal112 ? (
                    indiaFallbackNumbers.map((item) => {
                      const safeNum = sanitizePhoneNumber(item.number);
                      return (
                        <a
                          key={item.id}
                          href={`tel:${safeNum}`}
                          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          {safeNum} · {item.label.split(' ')[0]}
                        </a>
                      );
                    })
                  ) : (
                    <span className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 text-slate-400 text-xs font-semibold inline-flex items-center gap-1.5">
                      <PhoneCall className="w-4 h-4" />
                      112 / 108 / 100 Dialer Locked (Unlock above for real emergencies)
                    </span>
                  )}
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500 text-center">{MEDICAL_SAFETY_DISCLAIMER}</p>
          </div>
        )}
      </div>
    </div>
  );
};
