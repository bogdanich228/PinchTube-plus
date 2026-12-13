/** Ephemeral, allowlisted player diagnostics. It is never persisted or sent. */
export interface PlaybackDiagnostics { mode: string | null; quality: string | null; playerErrors: string[]; hlsErrors: string[]; previewErrors: string[]; httpStatuses: number[]; networkTimings: number[]; }
const reports = new Map<string, PlaybackDiagnostics>();
function report(videoId: string): PlaybackDiagnostics { const value = reports.get(videoId) ?? { mode: null, quality: null, playerErrors: [], hlsErrors: [], previewErrors: [], httpStatuses: [], networkTimings: [] }; reports.set(videoId, value); return value; }
function keep(list: (string | number)[], value: string | number) { list.push(value); if (list.length > 8) list.shift(); }
export function setPlaybackDiagnostics(videoId: string, mode: string, quality: string): void { const value = report(videoId); value.mode = mode; value.quality = quality; }
export function addPlayerDiagnostic(videoId: string, kind: 'playerErrors' | 'hlsErrors' | 'previewErrors', value: string): void { keep(report(videoId)[kind], value); }
export function addNetworkDiagnostic(videoId: string, status?: number, timing?: number): void { const value = report(videoId); if (status !== undefined) keep(value.httpStatuses, status); if (timing !== undefined && Number.isFinite(timing)) keep(value.networkTimings, Math.round(timing)); }
export function playbackDiagnostics(videoId: string): PlaybackDiagnostics | null { return reports.get(videoId) ?? null; }
