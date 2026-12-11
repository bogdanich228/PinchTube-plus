import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readChannelNfo, readVideoNfo, writeVideoNfo } from './nfo.js';

let temporaryRoot = '';

beforeAll(() => {
  temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pinchtube-nfo-test-'));
});

afterAll(() => {
  if (temporaryRoot) fs.rmSync(temporaryRoot, { recursive: true, force: true });
});

describe('NFO metadata persistence', () => {
  it('reads Kodi fields and decoded Unicode entities from existing video and channel NFO files', () => {
    const video = path.join(temporaryRoot, 'source.nfo');
    const channel = path.join(temporaryRoot, 'tvshow.nfo');
    fs.writeFileSync(video, `<?xml version="1.0"?><episodedetails>
      <title>Привет &amp;#39;世界&amp;#39;</title><plot>Текст &amp; &lt;tag&gt;</plot>
      <aired>2026-04-05</aired><uniqueid type="youtube">dQw4w9WgXcQ</uniqueid>
      <pinchtube-actor-id>actor-α</pinchtube-actor-id><pinchtube-actor-id>actor-β</pinchtube-actor-id>
      <pinchtube-producer-id>producer-1</pinchtube-producer-id><pinchtube-tag-id>тег</pinchtube-tag-id>
    </episodedetails>`);
    fs.writeFileSync(channel, '<tvshow><title>Канал 世界</title><outline>Описание</outline><id>channel-id</id></tvshow>');

    expect(readVideoNfo(video)).toMatchObject({
      title: "Привет '世界'",
      plot: 'Текст & <tag>',
      aired: Date.UTC(2026, 3, 5),
      youtubeId: 'dQw4w9WgXcQ',
      actorIds: ['actor-α', 'actor-β'],
      producerIds: ['producer-1'],
      tagIds: ['тег'],
    });
    expect(readChannelNfo(channel)).toEqual({ title: 'Канал 世界', plot: 'Описание', youtubeId: 'channel-id' });
  });

  it('serialises an editable mirror atomically and preserves relationships on reread', () => {
    const mirror = path.join(temporaryRoot, 'INFO_DIR', 'Канал', 'episode.nfo');
    writeVideoNfo(mirror, {
      title: 'Название <&>', plot: 'Описание "quotes"', credits: 'Автор', aired: Date.UTC(2024, 0, 2),
      showTitle: 'Канал', youtubeId: 'dQw4w9WgXcQ', sourceUrl: 'https://example.test/видео', season: '01', episode: '02',
      actorIds: ['actor-1', 'актёр-2'], producerIds: ['producer-1', 'producer-2'], tagIds: ['tag-1', 'тег'],
      actorNames: ['Actor One', 'Актёр два'], producerNames: ['Producer One', 'Producer Two'], tagNames: ['tag one', 'тег'],
    });

    expect(fs.readFileSync(mirror, 'utf8')).toContain('<title>Название &lt;&amp;&gt;</title>');
    expect(readVideoNfo(mirror)).toEqual({
      title: 'Название <&>', plot: 'Описание "quotes"', credits: 'Автор', aired: Date.UTC(2024, 0, 2),
      showTitle: 'Канал', youtubeId: 'dQw4w9WgXcQ', sourceUrl: 'https://example.test/видео', season: '01', episode: '02',
      actorIds: ['actor-1', 'актёр-2'], producerIds: ['producer-1', 'producer-2'], tagIds: ['tag-1', 'тег'],
      actorNames: ['Actor One', 'Актёр два'], producerNames: ['Producer One', 'Producer Two'], tagNames: ['tag one', 'тег'],
    });
    expect(fs.readdirSync(path.dirname(mirror)).some((name) => name.endsWith('.tmp'))).toBe(false);
  });

  it('preserves an explicit Shorts classification in the editable mirror', () => {
    const mirror = path.join(temporaryRoot, 'INFO_DIR', 'short.nfo');
    writeVideoNfo(mirror, {
      title: 'Vertical clip', plot: null, credits: null, aired: null, showTitle: null,
      youtubeId: null, sourceUrl: null, season: null, episode: null, shortMode: 'short',
    });
    expect(readVideoNfo(mirror)?.shortMode).toBe('short');
  });

  it('keeps old ID-only NFO compatible while accepting portable relation names', () => {
    const portable = path.join(temporaryRoot, 'portable.nfo');
    fs.writeFileSync(portable, `<?xml version="1.0"?><episodedetails>
      <pinchtube-producer-id>foreign-id</pinchtube-producer-id>
      <pinchtube-producer-name>Studio One</pinchtube-producer-name>
      <pinchtube-producer-id>foreign-id-2</pinchtube-producer-id>
      <pinchtube-producer-name>Studio Two</pinchtube-producer-name>
    </episodedetails>`);
    expect(readVideoNfo(portable)).toMatchObject({
      producerIds: ['foreign-id', 'foreign-id-2'],
      producerNames: ['Studio One', 'Studio Two'],
    });

    const legacy = path.join(temporaryRoot, 'legacy.nfo');
    fs.writeFileSync(legacy, '<episodedetails><pinchtube-producer-id>local-id</pinchtube-producer-id></episodedetails>');
    expect(readVideoNfo(legacy)).toMatchObject({ producerIds: ['local-id'], producerNames: undefined });
  });

  it('returns null for missing or damaged NFO without making the scanner depend on a fixture format', () => {
    expect(readVideoNfo(path.join(temporaryRoot, 'missing.nfo'))).toBeNull();
    const damaged = path.join(temporaryRoot, 'damaged.nfo');
    fs.writeFileSync(damaged, 'this is not XML metadata');
    expect(readVideoNfo(damaged)).toBeNull();
    expect(readChannelNfo(damaged)).toBeNull();
  });
});
