import {
  AlertLogEntry,
  BuildChecklistState,
  CustomEmergencyNumber,
  EmergencyContact,
  MedicalProfile,
} from '../types/safety';

const KEYS = {
  contacts: 'roadguard_contacts_v1',
  customNumbers: 'roadguard_custom_numbers_v1',
  medical: 'roadguard_medical_v1',
  logs: 'roadguard_alert_logs_v1',
  checklist: 'roadguard_build_checklist_v1',
};

export const DEFAULT_CONTACTS: EmergencyContact[] = [
  {
    id: 'contact-1',
    name: 'Aarav Sharma',
    relation: 'Brother',
    phone: '+91 98765 43210',
    smsEnabled: true,
    isPrimary: true,
  },
  {
    id: 'contact-2',
    name: 'Meera Nair',
    relation: 'Spouse',
    phone: '+91 98111 22334',
    smsEnabled: true,
    isPrimary: false,
  },
];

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

export const DEFAULT_MEDICAL_PROFILE: MedicalProfile = {
  fullName: 'Rohan Kulkarni',
  bloodGroup: 'O+',
  allergies: 'Penicillin',
  medications: 'None',
  conditions: 'None',
  organDonor: true,
  emergencyNotes: 'Call primary contact first if unresponsive.',
};

export function loadContacts(): EmergencyContact[] {
  try {
    const raw = localStorage.getItem(KEYS.contacts);
    if (!raw) return DEFAULT_CONTACTS;
    const parsed = JSON.parse(raw) as EmergencyContact[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_CONTACTS;
  } catch {
    return DEFAULT_CONTACTS;
  }
}

export function saveContacts(contacts: EmergencyContact[]): void {
  try {
    localStorage.setItem(KEYS.contacts, JSON.stringify(contacts));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCustomNumbers(): CustomEmergencyNumber[] {
  try {
    const raw = localStorage.getItem(KEYS.customNumbers);
    if (!raw) return DEFAULT_CUSTOM_NUMBERS;
    const parsed = JSON.parse(raw) as CustomEmergencyNumber[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_CUSTOM_NUMBERS;
  } catch {
    return DEFAULT_CUSTOM_NUMBERS;
  }
}

export function saveCustomNumbers(numbers: CustomEmergencyNumber[]): void {
  try {
    localStorage.setItem(KEYS.customNumbers, JSON.stringify(numbers));
  } catch {
    // Ignore
  }
}

export function loadMedicalProfile(): MedicalProfile {
  try {
    const raw = localStorage.getItem(KEYS.medical);
    if (!raw) return DEFAULT_MEDICAL_PROFILE;
    return { ...DEFAULT_MEDICAL_PROFILE, ...(JSON.parse(raw) as Partial<MedicalProfile>) };
  } catch {
    return DEFAULT_MEDICAL_PROFILE;
  }
}

export function saveMedicalProfile(profile: MedicalProfile): void {
  try {
    localStorage.setItem(KEYS.medical, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAlertLogs(): AlertLogEntry[] {
  try {
    const raw = localStorage.getItem(KEYS.logs);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AlertLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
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
    return JSON.parse(raw) as BuildChecklistState;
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
