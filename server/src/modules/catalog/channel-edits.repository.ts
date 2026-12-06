import { db } from '../../db/index.js';

export interface ChannelEditRow { title: string | null; plot: string | null; }
export function find(channelId: string): ChannelEditRow | undefined { return db.prepare('SELECT title, plot FROM channel_edits WHERE channel_id = ?').get(channelId) as ChannelEditRow | undefined; }
export function save(channelId: string, edit: ChannelEditRow, artVersion?: number): void {
  db.prepare('INSERT INTO channel_edits (channel_id, title, plot, art_version) VALUES (@channelId, @title, @plot, COALESCE(@artVersion, 0)) ON CONFLICT(channel_id) DO UPDATE SET title = excluded.title, plot = excluded.plot, art_version = COALESCE(@artVersion, channel_edits.art_version)').run({ channelId, title: edit.title, plot: edit.plot, artVersion: artVersion ?? null });
}
