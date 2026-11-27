import {
  AlertLogEntry,
  BuildChecklistState,
  CustomEmergencyNumber,
  EmergencyContact,
  MedicalProfile,
  ThemePreference,
} from '../types/safety';
import { sanitizePhoneNumber, sanitizePlainText } from './security';

const KEYS = {
  contacts: 'roadguard_contacts_v1',
  customNumbers: 'roadguard_custom_numbers_v1',
  medical: 'roadguard_medical_v1',
  logs: 'roadguard_alert_logs_v1',
  checklist: 'roadguard_build_checklist_v1',
  theme: 'roadguard_theme_v1',
  onboardingDone: 'roadguard_onboarding_done_v1',
  deviceId: 'roadguard_device_id_v1',
};

const DEVICE_ID_RE = /^[a-zA-Z0-9_-]{12,64}$/;

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(KEYS.deviceId);
    if (existing && DEVICE_ID_RE.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `rg_${crypto.randomUUID().replace(/-/g, '')}`
        : `rg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(KEYS.deviceId, generated);
    return generated;
  } catch {
    return `rg_mem_${Date.now().toString(36)}`;
  }
}

const VALID_BLOOD_GROUPS: ReadonlySet<MedicalProfile['bloodGroup']> = new Set([
  'O+',
  'O-',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'Unknown',
]);

export const DEFAULT_CUSTOM_NUMBERS: CustomEmergencyNumber[] = [
  {
    id: 'india-112',
    label: 'National Emergency (India)',
    number: '112',
    worksWithoutRecharge: true,
  },
  {
    id: 'india-108',
    label: 'Ambulance / Medical Emergency',
    number: '108',
    worksWithoutRecharge: true,
  },
  {
    id: 'india-100',
    label: 'Police Control Room',
    number: '100',
    worksWithoutRecharge: true,
  },
  {
    id: 'india-1033',
    label: 'National Highway Helpline',
    number: '1033',
    worksWithoutRecharge: true,
  },
];

export const EMPTY_MEDICAL_PROFILE: MedicalProfile = {
  fullName: '',
  bloodGroup: 'Unknown',
  allergies: '',
  medications: '',
  conditions: '',
  organDonor: false,
  emergencyNotes: '',
};

export function loadThemePreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(KEYS.theme);
    if (saved === 'dark' || saved === 'light') return saved;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveThemePreference(theme: ThemePreference): void {
  try {
    localStorage.setItem(KEYS.theme, theme);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOnboardingDone(): boolean {
  try {
    return localStorage.getItem(KEYS.onboardingDone) === 'true';
  } catch {
    return false;
  }
}

export function saveOnboardingDone(done: boolean): void {
  try {
    localStorage.setItem(KEYS.onboardingDone, done ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function loadContacts(): EmergencyContact[] {
  try {
    const raw = localStorage.getItem(KEYS.contacts);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const sanitized: EmergencyContact[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<EmergencyContact>;
      const safeName = sanitizePlainText(obj.name, 80);
      const safePhone = sanitizePhoneNumber(obj.phone);
      if (!safeName || !safePhone) continue;
      sanitized.push({
        id: sanitizePlainText(obj.id, 64) || `contact-${sanitized.length + 1}`,
        name: safeName,
        relation: sanitizePlainText(obj.relation, 40) || 'Emergency Contact',
        phone: sanitizePlainText(obj.phone, 24),
        smsEnabled: Boolean(obj.smsEnabled),
        isPrimary: Boolean(obj.isPrimary),
      });
    }
    return sanitized;
  } catch {
    return [];
  }
}

export function saveContacts(contacts: EmergencyContact[]): void {
  try {
    localStorage.setItem(KEYS.contacts, JSON.stringify(contacts.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCustomNumbers(): CustomEmergencyNumber[] {
  try {
    const raw = localStorage.getItem(KEYS.customNumbers);
    if (!raw) return DEFAULT_CUSTOM_NUMBERS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_CUSTOM_NUMBERS;
    const sanitized: CustomEmergencyNumber[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<CustomEmergencyNumber>;
      const safeLabel = sanitizePlainText(obj.label, 80);
      const safeNum = sanitizePhoneNumber(obj.number);
      if (!safeLabel || !safeNum) continue;
      sanitized.push({
        id: sanitizePlainText(obj.id, 64) || `num-${sanitized.length + 1}`,
        label: safeLabel,
        number: safeNum,
        worksWithoutRecharge: Boolean(obj.worksWithoutRecharge),
      });
    }
    return sanitized.length > 0 ? sanitized : DEFAULT_CUSTOM_NUMBERS;
  } catch {
    return DEFAULT_CUSTOM_NUMBERS;
  }
}

export function saveCustomNumbers(numbers: CustomEmergencyNumber[]): void {
  try {
    localStorage.setItem(KEYS.customNumbers, JSON.stringify(numbers.slice(0, 20)));
  } catch {
    // Ignore
  }
}

/**
 * Medical profile stays strictly on-device in browser localStorage and is never persisted on the server.
 */
export function loadMedicalProfile(): MedicalProfile {
  try {
    const raw = localStorage.getItem(KEYS.medical);
    if (!raw) return EMPTY_MEDICAL_PROFILE;
    const obj = JSON.parse(raw) as Partial<MedicalProfile>;
    if (!obj || typeof obj !== 'object') return EMPTY_MEDICAL_PROFILE;
    return {
      fullName: sanitizePlainText(obj.fullName, 80),
      bloodGroup: VALID_BLOOD_GROUPS.has(obj.bloodGroup as MedicalProfile['bloodGroup'])
        ? (obj.bloodGroup as MedicalProfile['bloodGroup'])
        : 'Unknown',
      allergies: sanitizePlainText(obj.allergies, 120),
      medications: sanitizePlainText(obj.medications, 120),
      conditions: sanitizePlainText(obj.conditions, 120),
      organDonor: Boolean(obj.organDonor),
      emergencyNotes: sanitizePlainText(obj.emergencyNotes, 240),
    };
  } catch {
    return EMPTY_MEDICAL_PROFILE;
  }
}

export function saveMedicalProfile(profile: MedicalProfile): void {
  try {
    const sanitized: MedicalProfile = {
      fullName: sanitizePlainText(profile.fullName, 80),
      bloodGroup: VALID_BLOOD_GROUPS.has(profile.bloodGroup) ? profile.bloodGroup : 'Unknown',
      allergies: sanitizePlainText(profile.allergies, 120),
      medications: sanitizePlainText(profile.medications, 120),
      conditions: sanitizePlainText(profile.conditions, 120),
      organDonor: Boolean(profile.organDonor),
      emergencyNotes: sanitizePlainText(profile.emergencyNotes, 240),
    };
    localStorage.setItem(KEYS.medical, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAlertLogs(): AlertLogEntry[] {
  try {
    const raw = localStorage.getItem(KEYS.logs);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is AlertLogEntry => Boolean(item && typeof item === 'object'))
      .slice(0, 25);
  } catch {
    return [];
  }
}

export function saveAlertLogs(logs: AlertLogEntry[]): void {
  try {
    localStorage.setItem(KEYS.logs, JSON.stringify(logs.slice(0, 25)));
  } catch {
    // Ignore
  }
}

export function loadBuildChecklist(): BuildChecklistState {
  try {
    const raw = localStorage.getItem(KEYS.checklist);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as BuildChecklistState;
  } catch {
    return {};
  }
}

export function saveBuildChecklist(state: BuildChecklistState): void {
  try {
    localStorage.setItem(KEYS.checklist, JSON.stringify(state));
  } catch {
    // Ignore
  }
}
