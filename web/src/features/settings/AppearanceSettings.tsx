import type { AppSettings } from '../../shared/api/types';
import { ACCENT_PRESETS, SPONSOR_PRESETS } from '../../shared/theme/accent';
import type { UpdateSettingsDraft } from './settings.types';
import { Choice, ColourPicker, NumberField, Row, Toggle } from './ui/SettingsControls';
import { useI18n } from '../../shared/i18n';

export function AppearanceSettings({ draft, update, setVisibleSections }: {
  draft: AppSettings;
  update: UpdateSettingsDraft;
  setVisibleSections: (sections: AppSettings['appearance']['visibleSections']) => Promise<void>;
}) {
  const { t } = useI18n();
  const updateSection = (section: keyof AppSettings['appearance']['visibleSections'], value: boolean) => {
    const visibleSections = { ...draft.appearance.visibleSections, [section]: value };
    update((current) => {
      current.appearance.visibleSections = visibleSections;
      return current;
    });
    void setVisibleSections(visibleSections).catch(() => {});
  };
  const resetSections = () => {
    const visibleSections = { channels: true, tags: true, actors: true, producers: true };
    update((current) => {
      current.appearance.visibleSections = visibleSections;
      return current;
    });
    void setVisibleSections(visibleSections).catch(() => {});
  };
  return <>
<section className="panel">
        <h2>Interface</h2>
        <p className="panel-sub">How lists look and behave across the app.</p>

        <Row label="Theme" hint="Follows your phone or computer when set to System.">
          <Choice
            value={draft.appearance.theme}
            options={[
              { value: 'system', label: 'System' },
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
            ]}
            onChange={(value) =>
              update((current) => {
                current.appearance.theme = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Accent colour"
          hint="Used for buttons, switches, progress bars and highlights. Very light or very dark custom colours can be hard to see in one of the themes."
        >
          <ColourPicker
            label="Accent colour"
            presets={ACCENT_PRESETS}
            fallback="red"
            value={draft.appearance.accent}
            onChange={(value) =>
              update((current) => {
                current.appearance.accent = value;
                return current;
              })
            }
          />
        </Row>

        <div className="settings-subsection">
          <div className="section-head">
            <div><h2>{t('settings.sections.title')}</h2><p className="panel-sub">{t('settings.sections.hint')}</p></div>
            <button className="btn" type="button" onClick={resetSections}>{t('settings.sections.reset')}</button>
          </div>
          <Row label={t('nav.channels')} hint={t('settings.sections.channelsHint')}>
            <Toggle checked={draft.appearance.visibleSections.channels} onChange={(value) => updateSection('channels', value)} />
          </Row>
          <Row label={t('nav.tags')}>
            <Toggle checked={draft.appearance.visibleSections.tags} onChange={(value) => updateSection('tags', value)} />
          </Row>
          <Row label={t('nav.actors')}>
            <Toggle checked={draft.appearance.visibleSections.actors} onChange={(value) => updateSection('actors', value)} />
          </Row>
          <Row label={t('nav.producers')}>
            <Toggle checked={draft.appearance.visibleSections.producers} onChange={(value) => updateSection('producers', value)} />
          </Row>
        </div>

        <Row
          label="SponsorBlock colour"
          hint="Marks sponsor segments on the progress bar and in the chapter list. Pick one that stands out from your accent colour."
        >
          <ColourPicker
            label="SponsorBlock colour"
            presets={SPONSOR_PRESETS}
            fallback="green"
            value={draft.appearance.sponsorColor}
            onChange={(value) =>
              update((current) => {
                current.appearance.sponsorColor = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Card size"
          hint="Applies to every grid and to the rows on the home page. Smaller sizes fit two or more columns on a phone."
        >
          <Choice
            value={draft.appearance.cardSize}
            options={[
              { value: 'xs', label: 'Extra small' },
              { value: 'sm', label: 'Small' },
              { value: 'md', label: 'Medium' },
              { value: 'lg', label: 'Large' },
              { value: 'xl', label: 'Extra large' },
            ]}
            onChange={(value) =>
              update((current) => {
                current.appearance.cardSize = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Fade watched thumbnails"
          hint="Dims the thumbnail of anything you have finished, on top of the watched badge."
        >
          <Toggle
            checked={draft.appearance.dimWatched}
            onChange={(value) =>
              update((current) => {
                current.appearance.dimWatched = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Channels page layout"
          hint="Automatic uses the poster grid on a wide screen and a compact list on a phone."
        >
          <Choice
            value={draft.appearance.channelLayout}
            options={[
              { value: 'auto', label: 'Automatic' },
              { value: 'grid', label: 'Poster grid' },
              { value: 'list', label: 'Compact list' },
            ]}
            onChange={(value) =>
              update((current) => {
                current.appearance.channelLayout = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Animate the side menu"
          hint="In theater mode, slide the menu in from the left when the ☰ button opens it, instead of it just appearing."
        >
          <Toggle
            checked={draft.appearance.animateMenu !== false}
            onChange={(value) =>
              update((current) => {
                current.appearance.animateMenu = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Default sort order" hint="Used by the all-videos and channel pages.">
          <Choice
            value={draft.ui.defaultSort}
            options={[
              { value: 'date_desc', label: 'Newest first' },
              { value: 'date_asc', label: 'Oldest first' },
              { value: 'added_desc', label: 'Recently added' },
              { value: 'title_asc', label: 'Title A–Z' },
              { value: 'title_desc', label: 'Title Z–A' },
            ]}
            onChange={(value) =>
              update((current) => {
                current.ui.defaultSort = value;
                return current;
              })
            }
          />
        </Row>

        <Row label="Hide watched videos by default" hint="You can still switch the filter off on any page.">
          <Toggle
            checked={draft.ui.hideWatched}
            onChange={(value) =>
              update((current) => {
                current.ui.hideWatched = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Organise downloads by channel"
          hint="The Downloads page shows the channels you have downloaded from; open one to see its videos."
        >
          <Toggle
            checked={draft.ui.downloadsByChannel === true}
            onChange={(value) =>
              update((current) => {
                current.ui.downloadsByChannel = value;
                return current;
              })
            }
          />
        </Row>

        <Row
          label="Delete downloads once watched"
          hint="Removes a video from the browser cache after it is marked as watched, once you leave its page. Anything watched before you turn this on, or before it was downloaded, is kept."
        >
          <Toggle
            checked={draft.ui.autoDeleteWatchedDownloads === true}
            onChange={(value) =>
              update((current) => {
                current.ui.autoDeleteWatchedDownloads = value;
                if (value) current.ui.autoDeleteSince = Date.now();
                return current;
              })
            }
          />
        </Row>

        <Row label="Videos per page" hint="Applies to the all-videos, channel and search pages.">
          <NumberField
            value={draft.ui.pageSize}
            min={12}
            max={200}
            onChange={(value) =>
              update((current) => {
                current.ui.pageSize = value;
                return current;
              })
            }
          />
        </Row>
      </section>
  </>;
}
