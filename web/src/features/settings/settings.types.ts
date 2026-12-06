import type { AppSettings } from '../../shared/api/types';

export type SettingsTab = 'media' | 'security' | 'appearance' | 'system';
export type SettingsMessage = { kind: 'ok' | 'error'; text: string } | null;
export type UpdateSettingsDraft = (patch: (current: AppSettings) => AppSettings) => void;
