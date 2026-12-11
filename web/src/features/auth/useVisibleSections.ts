import { useApp } from './app-context';

/**
 * The navigation preferences also control catalogue metadata everywhere it is
 * displayed. The values deliberately only affect rendering: API payloads and
 * metadata editor state remain intact while a section is hidden.
 */
export function useVisibleSections() {
  const { settings } = useApp();
  const sections = settings?.appearance.visibleSections;
  return {
    channels: sections?.channels !== false,
    tags: sections?.tags !== false,
    actors: sections?.actors !== false,
    producers: sections?.producers !== false,
    shorts: sections?.shorts !== false,
  };
}
