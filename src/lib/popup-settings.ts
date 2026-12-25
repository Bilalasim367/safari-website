import { readSiteJson, writeSiteJson } from './site-json'

export interface PopupSettings {
  enabled: boolean
  whatsappNumber: string
  names: string[]
  cities: string[]
}

export const DEFAULT_POPUP_SETTINGS: PopupSettings = {
  enabled: true,
  whatsappNumber: '923107435020',
  names: [
    'Ahmed', 'Bilal', 'Usman', 'Fatima', 'Ayesha', 'Zainab',
    'Hamza', 'Ali', 'Hassan', 'Umar', 'Sana', 'Maryam', 'Junaid', 'Kashif',
  ],
  cities: [
    'Lahore', 'Karachi', 'Islamabad', 'Faisalabad', 'Multan',
    'Peshawar', 'Sialkot', 'Rawalpindi', 'Quetta', 'Gujranwala',
  ],
}

const KEY = 'popup_settings'

export async function readPopupSettings(): Promise<PopupSettings> {
  try {
    const raw = (await readSiteJson(KEY, 'popup-settings.json')) as Partial<PopupSettings> | null
    if (!raw) return DEFAULT_POPUP_SETTINGS
    return {
      enabled: raw.enabled !== false,
      whatsappNumber: raw.whatsappNumber || DEFAULT_POPUP_SETTINGS.whatsappNumber,
      names: Array.isArray(raw.names) && raw.names.length ? raw.names : DEFAULT_POPUP_SETTINGS.names,
      cities: Array.isArray(raw.cities) && raw.cities.length ? raw.cities : DEFAULT_POPUP_SETTINGS.cities,
    }
  } catch {
    return DEFAULT_POPUP_SETTINGS
  }
}

export function writePopupSettings(settings: PopupSettings): Promise<void> {
  return writeSiteJson(KEY, settings)
}
