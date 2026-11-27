import React, { useState } from 'react';
import {
  Check,
  Copy,
  HeartPulse,
  MessageSquare,
  PhoneCall,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { COUNTDOWN_SECONDS, MEDICAL_SAFETY_DISCLAIMER } from '../constants/safety';
import {
  CustomEmergencyNumber,
  EmergencyContact,
  GeoLocationState,
  MedicalProfile,
} from '../types/safety';
import { buildEmergencySmsText, buildSmsHref } from '../utils/crashEngine';
import { sanitizePhoneNumber, sanitizePlainText } from '../utils/security';

interface ContactsMedicalViewProps {
  contacts: EmergencyContact[];
  onSaveContacts: (contacts: EmergencyContact[]) => void;
  customNumbers: CustomEmergencyNumber[];
  onSaveCustomNumbers: (numbers: CustomEmergencyNumber[]) => void;
  medicalProfile: MedicalProfile;
  onSaveMedicalProfile: (profile: MedicalProfile) => void;
  location: GeoLocationState;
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

export const ContactsMedicalView: React.FC<ContactsMedicalViewProps> = ({
  contacts,
  onSaveContacts,
  customNumbers,
  onSaveCustomNumbers,
  medicalProfile,
  onSaveMedicalProfile,
  location,
}) => {
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [phone, setPhone] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);

  const [customLabel, setCustomLabel] = useState('');
  const [customPhone, setCustomPhone] = useState('');
  const [worksNoRecharge, setWorksNoRecharge] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const [copiedPreview, setCopiedPreview] = useState(false);

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    const cleanName = sanitizePlainText(name, 80);
    const cleanPhone = sanitizePhoneNumber(phone);
    if (!cleanName) {
      setContactError('Enter a valid contact name.');
      return;
    }
    if (!cleanPhone) {
      setContactError('Enter a valid phone number (3–15 digits, no * or # codes).');
      return;
    }

    const newContact: EmergencyContact = {
      id: `contact-${Date.now()}`,
      name: cleanName,
      relation: sanitizePlainText(relation, 40) || 'Emergency Contact',
      phone: sanitizePlainText(phone, 24),
      smsEnabled: true,
      isPrimary: contacts.length === 0,
    };

    onSaveContacts([...contacts, newContact]);
    setName('');
    setRelation('');
    setPhone('');
  };

  const handleAddCustomNumber = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);
    const cleanLabel = sanitizePlainText(customLabel, 80);
    const cleanNum = sanitizePhoneNumber(customPhone);
    if (!cleanLabel) {
      setCustomError('Enter a clear label for this number.');
      return;
    }
    if (!cleanNum) {
      setCustomError('Enter a valid helpline number (3–15 digits, no * or # codes).');
      return;
    }

    const nextEntry: CustomEmergencyNumber = {
      id: `num-${Date.now()}`,
      label: cleanLabel,
      number: cleanNum,
      worksWithoutRecharge: worksNoRecharge,
    };

    onSaveCustomNumbers([...customNumbers, nextEntry]);
    setCustomLabel('');
    setCustomPhone('');
    setWorksNoRecharge(false);
  };

  const deleteCustomNumber = (id: string) => {
    onSaveCustomNumbers(customNumbers.filter((n) => n.id !== id));
  };

  const toggleSms = (id: string) => {
    onSaveContacts(
      contacts.map((c) => (c.id === id ? { ...c, smsEnabled: !c.smsEnabled } : c))
    );
  };

  const setPrimary = (id: string) => {
    onSaveContacts(
      contacts.map((c) => ({ ...c, isPrimary: c.id === id }))
    );
  };

  const deleteContact = (id: string) => {
    const remaining = contacts.filter((c) => c.id !== id);
    if (remaining.length > 0 && !remaining.some((c) => c.isPrimary)) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }
    onSaveContacts(remaining);
  };

  const previewSms = buildEmergencySmsText({
    profile: medicalProfile,
    lat: location.lat,
    lng: location.lng,
    triggerLabel: 'Crash Sensor',
  });
  const smsHref = buildSmsHref(contacts, previewSms);

  const copyPreview = async () => {
    try {
      await navigator.clipboard.writeText(previewSms);
      setCopiedPreview(true);
      window.setTimeout(() => setCopiedPreview(false), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Emergency Contacts + Manual Emergency Numbers */}
      <div className="lg:col-span-6 space-y-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Phase 1 · Saved Locally on Device</div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Emergency Contacts
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Contacts enabled for SMS receive your live Google Maps coordinates and blood group when the {COUNTDOWN_SECONDS}-second countdown expires.
            </p>
          </div>

          {contacts.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-500 dark:text-slate-400">
              No emergency contacts saved yet. Add at least one trusted contact below.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {contact.name}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">· {contact.relation}</span>
                      {contact.isPrimary && (
                        <span className="text-xs font-semibold text-red-700 dark:text-red-400">· Primary</span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {contact.phone}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPrimary(contact.id)}
                      title="Set as primary contact"
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                        contact.isPrimary
                          ? 'border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" />
                      Primary
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleSms(contact.id)}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                        contact.smsEnabled
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      SMS {contact.smsEnabled ? 'On' : 'Off'}
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteContact(contact.id)}
                      aria-label={`Remove ${contact.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add Contact Form */}
          <form onSubmit={handleAddContact} className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              Add New Contact (Use your own or a friend&apos;s number for safe testing)
            </div>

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
                placeholder="Full name"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
              />
              <input
                type="text"
                maxLength={40}
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="Relation (e.g. Parent, Friend)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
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
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Save Contact
              </button>
            </div>
          </form>
        </section>

        {/* Manual Emergency & India Toll-Free Numbers Section */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Auto-Dial Fallback &amp; Zero-Balance Helplines
            </div>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-red-600" />
              Manual Emergency Numbers
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Add local police, highway patrol, hospital ER, or backup numbers manually. India emergency numbers (<span className="font-mono font-semibold">112</span>, <span className="font-mono font-semibold">108</span>, <span className="font-mono font-semibold">100</span>) work even without active SIM recharge.
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {customNumbers.map((item) => {
              const safeDial = sanitizePhoneNumber(item.number);
              return (
                <div
                  key={item.id}
                  className="p-3.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">{item.label}</span>
                      {item.worksWithoutRecharge && (
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          · Works with ₹0 balance
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {safeDial || item.number}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {safeDial && (
                      <a
                        href={`tel:${safeDial}`}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        Call
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteCustomNumber(item.id)}
                      aria-label={`Delete ${item.label}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleAddCustomNumber} className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">Add Custom Emergency Number</div>

            {customError && (
              <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
                {customError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                maxLength={80}
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Label (e.g. Local Trauma Center)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
              />
              <input
                type="tel"
                required
                maxLength={24}
                value={customPhone}
                onChange={(e) => setCustomPhone(e.target.value)}
                placeholder="Number (e.g. 112 or +91 ...)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={worksNoRecharge}
                  onChange={(e) => setWorksNoRecharge(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-slate-900 focus:ring-slate-900"
                />
                Toll-free / works without SIM recharge
              </label>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Emergency Number
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Right Column: Medical ID + Live SMS Preview */}
      <div className="lg:col-span-6 space-y-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">First-Responder Summary</div>
              <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <HeartPulse className="w-5 h-5 text-red-600" />
                Medical ID Profile
              </h2>
            </div>
            <span className="font-display text-lg font-bold text-red-700 dark:text-red-400">
              {medicalProfile.bloodGroup}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Driver / Rider Name
              </label>
              <input
                type="text"
                maxLength={80}
                value={medicalProfile.fullName}
                onChange={(e) =>
                  onSaveMedicalProfile({ ...medicalProfile, fullName: e.target.value })
                }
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
                Allergies
              </label>
              <input
                type="text"
                maxLength={120}
                value={medicalProfile.allergies}
                onChange={(e) =>
                  onSaveMedicalProfile({ ...medicalProfile, allergies: e.target.value })
                }
                placeholder="e.g. Penicillin, Sulfa drugs"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Medications / Conditions
              </label>
              <input
                type="text"
                maxLength={120}
                value={medicalProfile.medications}
                onChange={(e) =>
                  onSaveMedicalProfile({ ...medicalProfile, medications: e.target.value })
                }
                placeholder="e.g. Insulin, Asthma"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Emergency Responder Notes
            </label>
            <textarea
              rows={2}
              maxLength={240}
              value={medicalProfile.emergencyNotes}
              onChange={(e) =>
                onSaveMedicalProfile({ ...medicalProfile, emergencyNotes: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-400"
            />
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={medicalProfile.organDonor}
              onChange={(e) =>
                onSaveMedicalProfile({ ...medicalProfile, organDonor: e.target.checked })
              }
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-slate-900 focus:ring-slate-900"
            />
            Registered Organ Donor
          </label>
        </section>

        {/* Live SMS Payload Preview + Device Security Safeguards */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Generated SMS Alert Preview</h3>
            <button
              type="button"
              onClick={copyPreview}
              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedPreview ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPreview ? 'Copied' : 'Copy Text'}
            </button>
          </div>
          <p className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-xs text-slate-700 dark:text-slate-200 leading-relaxed break-words">
            {previewSms}
          </p>
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Recipients: {contacts.filter((c) => c.smsEnabled).map((c) => c.name).join(', ') || 'None selected'}
            </span>
            <a
              href={smsHref}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Test SMS Draft
            </a>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Phone &amp; Privacy Safeguards Enabled
            </div>
            <p>
              Contacts and medical data remain strictly on your device, phone numbers block hidden dial-code characters (<code className="font-mono">*</code> / <code className="font-mono">#</code>), and all external map links require verified HTTPS URLs. {MEDICAL_SAFETY_DISCLAIMER}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
