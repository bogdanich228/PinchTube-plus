import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import { errorMessage } from '../../shared/api/errors';
import { urls, type ActorDto, type ProducerDto, type TagDto, type VideoDto } from '../../shared/api/types';
import { useVisibleSections } from '../auth/useVisibleSections';
import { useI18n } from '../../shared/i18n';

/** Edits the authoritative .nfo copy in /data/inf, never the media mount. */
export function VideoMetadataEditor({ video, actors, producers, tags, onChanged, onCancel, details }: {
  video: VideoDto;
  actors: ActorDto[];
  producers: ProducerDto[];
  tags: TagDto[];
  onChanged: (video: VideoDto, actors: ActorDto[], producers: ProducerDto[], tags: TagDto[]) => void;
  onCancel: () => void;
  details: string;
}) {
  const visible = useVisibleSections();
  const { t } = useI18n();
  const [title, setTitle] = useState(video.title);
  const [plot, setPlot] = useState(video.plot ?? '');
  const [aired, setAired] = useState(video.aired ? new Date(video.aired).toISOString().slice(0, 10) : '');
  const [youtubeId, setYoutubeId] = useState(video.youtubeId ?? '');
  const [sourceUrl, setSourceUrl] = useState(video.sourceUrl ?? (video.youtubeId ? `https://www.youtube.com/watch?v=${video.youtubeId}` : ''));
  const [allActors, setAllActors] = useState<ActorDto[]>(actors);
  const [actorIds, setActorIds] = useState(() => new Set(actors.map((actor) => actor.id)));
  const [actorPickerOpen, setActorPickerOpen] = useState(false);
  const [actorSearch, setActorSearch] = useState('');
  const [allProducers, setAllProducers] = useState<ProducerDto[]>(producers);
  const [producerIds, setProducerIds] = useState(() => new Set(producers.map((producer) => producer.id)));
  const [producerPickerOpen, setProducerPickerOpen] = useState(false);
  const [producerSearch, setProducerSearch] = useState('');
  const [allTags, setAllTags] = useState<TagDto[]>(tags);
  const [tagIds, setTagIds] = useState(() => new Set(tags.map((tag) => tag.id)));
  const [shortMode, setShortMode] = useState<'auto' | 'short' | 'regular'>(video.shortMode);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [tagSearch, setTagSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible.actors) void api.get<{ items: ActorDto[] }>('/api/actors').then((data) => setAllActors(data.items)).catch(() => {});
    if (visible.producers) void api.get<{ items: ProducerDto[] }>('/api/producers').then((data) => setAllProducers(data.items)).catch(() => {});
    if (visible.tags) void api.get<{ items: TagDto[] }>('/api/tags').then((data) => setAllTags(data.items)).catch(() => {});
  }, [visible.actors, visible.producers, visible.tags]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.put<{ video: VideoDto; actors: ActorDto[]; producers: ProducerDto[]; tags: TagDto[] }>(`/api/videos/${video.id}/metadata`, { title, plot, aired, youtubeId, sourceUrl, shortMode, actorIds: [...actorIds], producerIds: [...producerIds], tagIds: [...tagIds] });
      onChanged(result.video, result.actors, result.producers, result.tags);
      onCancel();
    } catch (err: unknown) {
      setError(errorMessage(err, 'Metadata could not be saved'));
    } finally {
      setBusy(false);
    }
  };

  const matchingActors = allActors.filter((actor) => actor.name.toLocaleLowerCase().includes(actorSearch.trim().toLocaleLowerCase()));
  const selectedActors = allActors.filter((actor) => actorIds.has(actor.id));
  const selectedProducers = allProducers.filter((producer) => producerIds.has(producer.id));
  const matchingProducers = allProducers.filter((producer) => producer.name.toLocaleLowerCase().includes(producerSearch.trim().toLocaleLowerCase()));
  const selectedTags = allTags.filter((tag) => tagIds.has(tag.id));
  const matchingTags = allTags.filter((tag) => tag.name.toLocaleLowerCase().includes(tagSearch.trim().toLocaleLowerCase()));

  return (
    <>
      <input id="video-edit-title" className="input watch-title watch-title-input" aria-label="Title" value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />
      <div className="watch-meta watch-metadata-editor-actions">
        <div className="watch-actions">
          <button className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="btn primary" onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save metadata'}</button>
        </div>
      </div>
      {error ? <div className="notice error">{error}</div> : null}
      <div className="watch-desc video-description-editor">
        <div className="stats">{details}</div>
        {video.path ? <div className="filepath" title={video.path}>{video.path}</div> : null}
        <textarea id="video-edit-description" className="input" aria-label="Description" value={plot} maxLength={20000} placeholder="Add a description…" onChange={(event) => setPlot(event.target.value)} />
        <label className="video-source-url"><span>{t('metadata.shortMode')}</span><select className="input" value={shortMode} onChange={(event) => setShortMode(event.target.value as 'auto' | 'short' | 'regular')}><option value="auto">{t('metadata.shortMode.auto')}</option><option value="short">{t('metadata.shortMode.short')}</option><option value="regular">{t('metadata.shortMode.regular')}</option></select></label>
        <label className="video-source-url" htmlFor="video-edit-source-url">
          <span>Source link</span>
          <input
            id="video-edit-source-url"
            className="input"
            type="url"
            inputMode="url"
            value={sourceUrl}
            maxLength={2000}
            placeholder="https://…"
            onChange={(event) => setSourceUrl(event.target.value)}
          />
        </label>
      </div>
      {visible.producers ? <section className="video-producers video-metadata-select-section" aria-label="Producers">
        <div className="actor-select">
          <button type="button" className="input actor-select-toggle" onClick={() => setProducerPickerOpen((open) => !open)} aria-expanded={producerPickerOpen}>
            <span>{selectedProducers.length ? selectedProducers.map((producer) => producer.name).join(', ') : 'Choose producers'}</span><span aria-hidden="true">⌄</span>
          </button>
          {producerPickerOpen ? <div className="actor-select-menu"><input className="input" autoFocus value={producerSearch} placeholder="Search producers" onChange={(event) => setProducerSearch(event.target.value)} /><div className="actor-select-options">{matchingProducers.length ? matchingProducers.map((producer) => <label key={producer.id} className="actor-option"><input type="checkbox" checked={producerIds.has(producer.id)} onChange={() => setProducerIds((current) => { const next = new Set(current); if (next.has(producer.id)) next.delete(producer.id); else next.add(producer.id); return next; })} /><span>{producer.name}</span></label>) : <div className="hint">No producers match the search.</div>}</div></div> : null}
        </div>
        {selectedProducers.length ? <div className="producer-row video-metadata-selection">{selectedProducers.map((producer) => <div className="producer-chip" key={producer.id}><img src={urls.producerImage(producer.id, producer.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} /><span>{producer.name}</span><button type="button" className="icon-btn" aria-label={`Remove ${producer.name}`} title={`Remove ${producer.name}`} onClick={() => setProducerIds((current) => { const next = new Set(current); next.delete(producer.id); return next; })}>×</button></div>)}</div> : null}
      </section> : null}
      {visible.actors ? <section className="video-actors video-metadata-select-section" aria-label="Actors">
        <div className="actor-select">
          <button type="button" className="input actor-select-toggle" onClick={() => setActorPickerOpen((open) => !open)} aria-expanded={actorPickerOpen}>
            <span>{selectedActors.length ? selectedActors.map((actor) => actor.name).join(', ') : 'Choose actors'}</span><span aria-hidden="true">⌄</span>
          </button>
          {actorPickerOpen ? <div className="actor-select-menu"><input className="input" autoFocus value={actorSearch} placeholder="Search actors" onChange={(event) => setActorSearch(event.target.value)} /><div className="actor-select-options">{matchingActors.length ? matchingActors.map((actor) => <label key={actor.id} className="actor-option"><input type="checkbox" checked={actorIds.has(actor.id)} onChange={() => setActorIds((current) => { const next = new Set(current); if (next.has(actor.id)) next.delete(actor.id); else next.add(actor.id); return next; })} /><span>{actor.name}</span></label>) : <div className="hint">No actors match the search.</div>}</div></div> : null}
        </div>
        {selectedActors.length ? <div className="actor-row video-metadata-selection">{selectedActors.map((actor) => <div className="actor-chip" key={actor.id}><img src={urls.actorImage(actor.id, actor.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} /><span>{actor.name}</span></div>)}</div> : null}
      </section> : null}
      {visible.tags ? <section className="video-tags video-metadata-select-section" aria-label="Tags">
        <div className="actor-select">
          <button type="button" className="input actor-select-toggle" onClick={() => setTagPickerOpen((open) => !open)} aria-expanded={tagPickerOpen}>
            <span>{selectedTags.length ? selectedTags.map((tag) => `#${tag.name}`).join(', ') : 'Choose tags'}</span><span aria-hidden="true">⌄</span>
          </button>
          {tagPickerOpen ? <div className="actor-select-menu"><input className="input" autoFocus value={tagSearch} placeholder="Search tags" onChange={(event) => setTagSearch(event.target.value)} /><div className="actor-select-options">{matchingTags.length ? matchingTags.map((tag) => <label key={tag.id} className="actor-option"><input type="checkbox" checked={tagIds.has(tag.id)} onChange={() => setTagIds((current) => { const next = new Set(current); if (next.has(tag.id)) next.delete(tag.id); else next.add(tag.id); return next; })} /><span>#{tag.name}</span></label>) : <div className="hint">No tags match the search.</div>}</div></div> : null}
        </div>
        {selectedTags.length ? <div className="tag-row video-metadata-selection">{selectedTags.map((tag) => <span className="tag-chip" key={tag.id}>#{tag.name}</span>)}</div> : null}
      </section> : null}
    </>
  );
}
