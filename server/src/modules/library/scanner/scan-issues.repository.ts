import { db } from '../../../db/index.js';

export interface ScanIssue {
  path: string;
  kind: 'access' | 'metadata' | 'scan';
  detail: string;
  size: number | null;
  mtime: number | null;
  directory: number;
}

const save = db.prepare(`
  INSERT INTO scan_issues (path, channel_id, kind, detail, size, mtime, directory)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(path) DO UPDATE SET channel_id = excluded.channel_id, kind = excluded.kind,
    detail = excluded.detail, size = excluded.size, mtime = excluded.mtime, directory = excluded.directory
`);
const clear = db.prepare('DELETE FROM scan_issues WHERE path = ?');
const find = db.prepare('SELECT * FROM scan_issues WHERE path = ?');
const list = db.prepare('SELECT * FROM scan_issues WHERE channel_id = ?');

export function saveScanIssue(channelId: string, file: string, kind: ScanIssue['kind'], detail: string,
  stat?: { size: number; mtimeMs: number }, directory = false): void {
  save.run(file, channelId, kind, detail.slice(0, 4000), stat?.size ?? null, stat ? Math.floor(stat.mtimeMs) : null, Number(directory));
}

export function clearScanIssue(file: string): void {
  clear.run(file);
}

export function scanIssue(file: string): ScanIssue | undefined {
  return find.get(file) as ScanIssue | undefined;
}

export function channelScanIssues(channelId: string): ScanIssue[] {
  return list.all(channelId) as ScanIssue[];
}

export function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
