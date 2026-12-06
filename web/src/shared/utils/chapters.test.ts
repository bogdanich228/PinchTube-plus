import { describe, expect, it } from 'vitest';
import { chapterOwning, flattenChapters, uniqueChapters } from './chapters';

describe('chapter timeline helpers', () => {
  const chapters = [
    { start: 0, end: 60, title: 'Intro', kind: 'chapter' as const },
    { start: 20, end: 30, title: 'Sponsor', kind: 'sponsor' as const },
  ];

  it('removes duplicate chapters', () => {
    expect(uniqueChapters([...chapters, chapters[0]])).toEqual(chapters);
  });

  it('gives SponsorBlock precedence over an ordinary chapter', () => {
    expect(chapterOwning(chapters, 25)).toEqual(chapters[1]);
    expect(chapterOwning(chapters, 40)).toEqual(chapters[0]);
    expect(chapterOwning(chapters, 60)).toBeNull();
  });

  it('flattens overlaps and uncovered intervals into a full timeline', () => {
    expect(flattenChapters(chapters, 80)).toEqual([
      { start: 0, end: 20, title: 'Intro', kind: 'chapter' },
      { start: 20, end: 30, title: 'Sponsor', kind: 'sponsor' },
      { start: 30, end: 60, title: 'Intro', kind: 'chapter' },
      { start: 60, end: 80, title: '', kind: 'chapter' },
    ]);
  });
});
