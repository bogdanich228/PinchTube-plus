import { describe, expect, it } from 'vitest';
import { chaptersFromDescription, chaptersFromProbe, isYoutubeId, youtubeIdFromName } from './chapters.js';

describe('chapter discovery', () => {
  it('reads a valid YouTube-style chapter list from a description', () => {
    expect(chaptersFromDescription('0:00 Intro\n1:00 Main section\n2:30 Outro', 240)).toEqual([
      { start: 0, end: 60, title: 'Intro', kind: 'chapter' },
      { start: 60, end: 150, title: 'Main section', kind: 'chapter' },
      { start: 150, end: 240, title: 'Outro', kind: 'chapter' },
    ]);
  });

  it('rejects incomplete chapter lists', () => {
    expect(chaptersFromDescription('0:10 Intro\n1:00 Main section\n2:30 Outro', 240)).toEqual([]);
    expect(chaptersFromDescription('0:00 Intro\n1:00 Main section', 240)).toEqual([]);
  });

  it('preserves SponsorBlock chapters reported by ffprobe', () => {
    expect(
      chaptersFromProbe(
        [
          { start_time: '0', end_time: '60', tags: { title: 'Intro' } },
          { start_time: '60', end_time: '90', tags: { title: '[SponsorBlock]: Sponsor' } },
        ],
        120,
      ),
    ).toEqual([
      { start: 0, end: 60, title: 'Intro', kind: 'chapter' },
      { start: 60, end: 90, title: 'Sponsor', kind: 'sponsor' },
    ]);
  });

  it('recognises YouTube IDs in filenames', () => {
    expect(youtubeIdFromName('A title [dQw4w9WgXcQ].mp4')).toBe('dQw4w9WgXcQ');
    expect(youtubeIdFromName('A title.mp4')).toBeNull();
    expect(isYoutubeId('dQw4w9WgXcQ')).toBe(true);
    expect(isYoutubeId('not-an-id')).toBe(false);
  });
});
