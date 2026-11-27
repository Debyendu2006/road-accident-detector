import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  HeartPulse,
  MapPin,
  PhoneCall,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
} from 'lucide-react';
import { MEDICAL_SAFETY_DISCLAIMER } from '../constants/safety';
import { EmergencyContact, MedicalProfile } from '../types/safety';
import { sanitizePhoneNumber, sanitizePlainText } from '../utils/security';

interface OnboardingWizardProps {
  contacts: EmergencyContact[];
  onSaveContacts: (contacts: EmergencyContact[]) => void;
  medicalProfile: MedicalProfile;
  onSaveMedicalProfile: (profile: MedicalProfile) => void;
  onRequestLocation: () => Promise<{ granted: boolean; message: string }>;
  onComplete: () => void;
}

const BLOOD_GROUPS: MedicalProfile['bloodGroup'][] = [
  'O+',
  'O-',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'Unknown',
];

type PermissionStatus = 'pending' | 'granted' | 'denied';

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  contacts,
  onSaveContacts,
  medicalProfile,
  onSaveMedicalProfile,
  onRequestLocation,
  onComplete,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 2: Emergency contact form state
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [phone, setPhone] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);

  // Step 3: Permission states
  const [locationStatus, setLocationStatus] = useState<PermissionStatus>('pending');
  const [locationMsg, setLocationMsg] = useState<string>('');
  const [motionStatus, setMotionStatus] = useState<PermissionStatus>('pending');
  const [motionMsg, setMotionMsg] = useState<string>('');

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    const cleanName = sanitizePlainText(name, 80);
    const cleanPhone = sanitizePhoneNumber(phone);
    if (!cleanName) {
      setContactError('Enter the contact person’s name.');
      return;
    }
    if (!cleanPhone) {
      setContactError('Enter a valid phone number (7–15 digits preferred, no * or # codes).');
      return;
    }

    const nextContact: EmergencyContact = {
      id: `contact-${Date.now()}`,
      name: cleanName,
      relation: sanitizePlainText(relation, 40) || 'Emergency Contact',
      phone: sanitizePlainText(phone, 24),
      smsEnabled: true,
      isPrimary: contacts.length === 0,
    };

    onSaveContacts([...contacts, nextContact]);
    setName('');
    setRelation('');
    setPhone('');
  };

  const handleRemoveContact = (id: string) => {
    const remaining = contacts.filter((c) => c.id !== id);
    if (remaining.length > 0 && !remaining.some((c) => c.isPrimary)) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }
    onSaveContacts(remaining);
  };

  const handleLocationRequest = async () => {
    const result = await onRequestLocation();
    if (result.granted) {
      setLocationStatus('granted');
      setLocationMsg(result.message);
    } else {
      setLocationStatus('denied');
      setLocationMsg(result.message);
    }
  };

  const handleMotionRequest = async () => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setMotionStatus('denied');
      setMotionMsg(
        'This browser does not expose hardware motion sensors. Bench Test Mode still works on desktop.'
      );
      return;
    }

    const DeviceMotionWithPerm = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof DeviceMotionWithPerm.requestPermission === 'function') {
      try {
        const res = await DeviceMotionWithPerm.requestPermission();
        if (res === 'granted') {
          setMotionStatus('granted');
          setMotionMsg('iOS motion & accelerometer permission granted.');
        } else {
          setMotionStatus('denied');
          setMotionMsg(
            'Motion access was denied. Enable Motion & Orientation Access in browser/iOS Settings to detect impacts.'
          );
        }
      } catch {
        setMotionStatus('denied');
        setMotionMsg(
          'Unable to request iOS motion permission. Open this site over HTTPS and tap Request Motion again.'
        );
      }
      return;
    }

    // Android / standard Chromium check
    try {
      const perms = navigator.permissions as
        | { query?: (desc: { name: string }) => Promise<{ state: string }> }
        | undefined;
      if (perms?.query) {
        const status = await perms.query({ name: 'accelerometer' }).catch(() => null);
        if (status && status.state === 'denied') {
          setMotionStatus('denied');
          setMotionMsg(
            'Motion sensor permission is blocked in browser site settings. Allow Motion sensors for RoadGuard SOS.'
          );
          return;
        }
      }
    } catch {
      // Ignore Permissions API query mismatch across browsers
    }

    setMotionStatus('granted');
    setMotionMsg('Android / device accelerometer & gyroscope sensors are ready.');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="First Launch Safety Setup"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl my-auto space-y-6">
        {/* Header & Step Progress */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-xs font-semibold text-red-600 dark:text-red-400">
              First-Launch Safety Setup · Step {step} of 3
            </div>
            <h2 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {step === 1 && '1. Set Up Your Medical ID'}
              {step === 2 && '2. Add an Emergency Contact'}
              {step === 3 && '3. Enable Location & Motion Sensors'}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`h-2 w-8 rounded-full transition-colors ${
                  step >= n ? 'bg-red-600' : 'bg-slate-200 dark:bg-slate-800'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Step 1: Medical ID */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
              <HeartPulse className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>
                Your Medical ID stays strictly on this device. {MEDICAL_SAFETY_DISCLAIMER}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Driver / Rider Full Name
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={medicalProfile.fullName}
                  onChange={(e) =>
                    onSaveMedicalProfile({
                      ...medicalProfile,
                      fullName: e.target.value,
                    })
                  }
                  placeholder="Enter your name"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Blood Group
                </label>
                <select
                  value={medicalProfile.bloodGroup}
                  onChange={(e) =>
                    onSaveMedicalProfile({
                      ...medicalProfile,
                      bloodGroup: e.target.value as MedicalProfile['bloodGroup'],
                    })
                  }
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Allergies (optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={medicalProfile.allergies}
                  onChange={(e) =>
                    onSaveMedicalProfile({ ...medicalProfile, allergies: e.target.value })
                  }
                  placeholder="e.g. Penicillin, None"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Medications / Notes (optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={medicalProfile.medications}
                  onChange={(e) =>
                    onSaveMedicalProfile({ ...medicalProfile, medications: e.target.value })
                  }
                  placeholder="e.g. Asthma inhaler"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
                />
              </div>
            </div>

            <div className="flex items-center justify-end pt-3">
              <button
                type="button"
                onClick={() => {
                  onSaveMedicalProfile({
                    ...medicalProfile,
                    fullName: sanitizePlainText(medicalProfile.fullName, 80),
                    allergies: sanitizePlainText(medicalProfile.allergies, 120),
                    medications: sanitizePlainText(medicalProfile.medications, 120),
                  });
                  setStep(2);
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                Continue to Emergency Contact
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Emergency Contacts (at least 1 required) */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
              <Users className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                Add at least 1 real emergency contact before Drive Mode can be armed. For safe testing, start with your own or a trusted friend&apos;s number.
              </span>
            </div>

            {contacts.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {contacts.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {c.name}{' '}
                        <span className="text-xs font-normal text-slate-500">· {c.relation}</span>
                      </div>
                      <div className="font-mono text-xs text-slate-600 dark:text-slate-300">
                        {c.phone}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveContact(c.id)}
                      aria-label={`Remove ${c.name}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddContact} className="space-y-3">
              {contactError && (
                <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
                  {contactError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contact full name"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={relation}
                  onChange={(e) => setRelation(e.target.value)}
                  placeholder="Relation (Parent, Spouse, Friend)"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="tel"
                  required
                  maxLength={24}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 00000"
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-mono"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Contact
                </button>
              </div>
            </form>

            <div className="flex items-center justify-between pt-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Back
              </button>

              <button
                type="button"
                disabled={contacts.length === 0}
                onClick={() => setStep(3)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-40 text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                Continue to Permissions
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Permissions (Location + Motion including iOS requestPermission) */}
        {step === 3 && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Grant location and motion sensor access so RoadGuard can track GPS speed, find nearby hospitals, and detect impact spikes.
            </p>

            <div className="space-y-3">
              {/* Location Permission Card */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <MapPin className="w-5 h-5 text-red-600 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        GPS Location Access
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Required for SOS coordinates, speed drops, and hospital map.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLocationRequest()}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                      locationStatus === 'granted'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800'
                    }`}
                  >
                    {locationStatus === 'granted' ? 'Location Granted' : 'Allow Location'}
                  </button>
                </div>
                {locationMsg && (
                  <div
                    className={`text-xs flex items-start gap-1.5 pt-1 ${
                      locationStatus === 'denied'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {locationStatus === 'denied' ? (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{locationMsg}</span>
                  </div>
                )}
              </div>

              {/* Motion Permission Card (handles iOS requestPermission + Android automatic check) */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Smartphone className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Accelerometer &amp; Motion Access
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Auto-enabled on Android; prompts iOS permission if required.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleMotionRequest()}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                      motionStatus === 'granted'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800'
                    }`}
                  >
                    {motionStatus === 'granted' ? 'Motion Ready' : 'Enable Motion Sensors'}
                  </button>
                </div>
                {motionMsg && (
                  <div
                    className={`text-xs flex items-start gap-1.5 pt-1 ${
                      motionStatus === 'denied'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {motionStatus === 'denied' ? (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{motionMsg}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Back
              </button>

              <button
                type="button"
                onClick={onComplete}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                Finish Setup &amp; Open Monitor
              </button>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <PhoneCall className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>India toll-free 112 / 108 / 100 helplines remain ready anytime even without setup.</span>
        </div>
      </div>
    </div>
  );
};
