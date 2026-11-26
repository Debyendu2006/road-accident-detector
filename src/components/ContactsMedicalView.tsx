import React, { useState } from 'react';
import {
  Check,
  Copy,
  HeartPulse,
  MessageSquare,
  PhoneCall,
  Plus,
  Star,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  CustomEmergencyNumber,
  EmergencyContact,
  GeoLocationState,
  MedicalProfile,
} from '../types/safety';
import { buildEmergencySmsText, buildSmsHref } from '../utils/crashEngine';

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

  const [customLabel, setCustomLabel] = useState('');
  const [customPhone, setCustomPhone] = useState('');
  const [worksNoRecharge, setWorksNoRecharge] = useState(false);

  const [copiedPreview, setCopiedPreview] = useState(false);

  const handleAddContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;

    const newContact: EmergencyContact = {
      id: `contact-${Date.now()}`,
      name: name.trim(),
      relation: relation.trim() || 'Emergency Contact',
      phone: phone.trim(),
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
    if (!customLabel.trim() || !customPhone.trim()) return;

    const nextEntry: CustomEmergencyNumber = {
      id: `num-${Date.now()}`,
      label: customLabel.trim(),
      number: customPhone.trim(),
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
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div>
            <div className="text-xs font-medium text-slate-500">Phase 1 · Saved Locally on Device</div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Emergency Contacts
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Contacts enabled for SMS receive your live Google Maps coordinates and blood group when the 30-second countdown expires.
            </p>
          </div>

          {contacts.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
              No emergency contacts saved yet. Add at least one trusted contact below.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {contact.name}
                      </span>
                      <span className="text-xs text-slate-500">· {contact.relation}</span>
                      {contact.isPrimary && (
                        <span className="text-xs font-semibold text-red-700">· Primary</span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-600">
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
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 text-slate-600 hover:text-slate-900'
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
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      SMS {contact.smsEnabled ? 'On' : 'Off'}
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteContact(contact.id)}
                      aria-label={`Remove ${contact.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add Contact Form */}
          <form onSubmit={handleAddContact} className="pt-4 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-slate-600" />
              Add New Contact (Use your own or a friend&apos;s number for safe testing)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <input
                type="text"
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="Relation (e.g. Parent, Friend)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 00000"
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Save Contact
              </button>
            </div>
          </form>
        </section>

        {/* Manual Emergency & India Toll-Free Numbers Section */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div>
            <div className="text-xs font-medium text-slate-500">
              Auto-Dial Fallback &amp; Zero-Balance Helplines
            </div>
            <h2 className="mt-1 text-xl font-bold text-slate-900 flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-red-600" />
              Manual Emergency Numbers
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Add local police, highway patrol, hospital ER, or backup numbers manually. India emergency numbers (<span className="font-mono font-semibold">112</span>, <span className="font-mono font-semibold">108</span>, <span className="font-mono font-semibold">100</span>) work even without active SIM recharge.
            </p>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {customNumbers.map((item) => (
              <div
                key={item.id}
                className="p-3.5 flex items-center justify-between gap-3 bg-white hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{item.label}</span>
                    {item.worksWithoutRecharge && (
                      <span className="text-xs font-medium text-emerald-700">
                        · Works with ₹0 balance
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-600">
                    {item.number}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`tel:${item.number}`}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    Call
                  </a>
                  <button
                    type="button"
                    onClick={() => deleteCustomNumber(item.id)}
                    aria-label={`Delete ${item.label}`}
                    className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleAddCustomNumber} className="pt-3 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-slate-800">Add Custom Emergency Number</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Label (e.g. Local Trauma Center)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <input
                type="tel"
                required
                value={customPhone}
                onChange={(e) => setCustomPhone(e.target.value)}
                placeholder="Number (e.g. 112 or +91 ...)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={worksNoRecharge}
                  onChange={(e) => setWorksNoRecharge(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                Toll-free / works without SIM recharge
              </label>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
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
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-slate-500">First-Responder Summary</div>
              <h2 className="mt-1 text-xl font-bold text-slate-900 flex items-center gap-2">
                <HeartPulse className="w-5 h-5 text-red-600" />
                Medical ID Profile
              </h2>
            </div>
            <span className="font-display text-lg font-bold text-red-700">
              {medicalProfile.bloodGroup}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Driver / Rider Name
              </label>
              <input
                type="text"
                value={medicalProfile.fullName}
                onChange={(e) =>
                  onSaveMedicalProfile({ ...medicalProfile, fullName: e.target.value })
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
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
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Allergies
              </label>
              <input
                type="text"
                value={medicalProfile.allergies}
                onChange={(e) =>
                  onSaveMedicalProfile({ ...medicalProfile, allergies: e.target.value })
                }
                placeholder="e.g. Penicillin, Sulfa drugs"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Medications / Conditions
              </label>
              <input
                type="text"
                value={medicalProfile.medications}
                onChange={(e) =>
                  onSaveMedicalProfile({ ...medicalProfile, medications: e.target.value })
                }
                placeholder="e.g. Insulin, Asthma"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Emergency Responder Notes
            </label>
            <textarea
              rows={2}
              value={medicalProfile.emergencyNotes}
              onChange={(e) =>
                onSaveMedicalProfile({ ...medicalProfile, emergencyNotes: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={medicalProfile.organDonor}
              onChange={(e) =>
                onSaveMedicalProfile({ ...medicalProfile, organDonor: e.target.checked })
              }
              className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            Registered Organ Donor
          </label>
        </section>

        {/* Live SMS Payload Preview */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Generated SMS Alert Preview</h3>
            <button
              type="button"
              onClick={copyPreview}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedPreview ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPreview ? 'Copied' : 'Copy Text'}
            </button>
          </div>
          <p className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs text-slate-700 leading-relaxed break-words">
            {previewSms}
          </p>
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500">
              Recipients: {contacts.filter((c) => c.smsEnabled).map((c) => c.name).join(', ') || 'None selected'}
            </span>
            <a
              href={smsHref}
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Test SMS Draft
            </a>
          </div>

          <p className="pt-3 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
            Privacy guarantee: Contacts, manual emergency numbers, blood group, and medical notes remain stored locally on your device (<code className="font-mono">localStorage</code>) and are only shared when you open SMS, WhatsApp, or 112.
          </p>
        </section>
      </div>
    </div>
  );
};
