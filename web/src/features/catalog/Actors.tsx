import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../shared/api/client';
import { ApiError, errorMessage } from '../../shared/api/errors';
import { urls, type ActorDto } from '../../shared/api/types';
import { Dialog, EmptyState, Spinner } from '../../shared/ui/Common';
import { IconPlus, IconTrash } from '../../shared/ui/Icons';
import { useApp } from '../auth/app-context';
import { VideoBrowser } from '../library/VideoBrowser';
import { useI18n } from '../../shared/i18n';
import { ChannelPlot } from './Channels';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function ActorDialog({ actor, onSaved, onClose }: { actor?: ActorDto; onSaved: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(actor?.name ?? '');
  const [savedActor, setSavedActor] = useState(actor);
  const [description, setDescription] = useState(actor?.description ?? '');
  const [banner, setBanner] = useState<File | null>(null);
  const [removeBanner, setRemoveBanner] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectImage = (input: HTMLInputElement, isBanner: boolean) => {
    const next = input.files?.[0] ?? null;
    const invalid = next && (!IMAGE_TYPES.includes(next.type) || next.size > 15 * 1024 * 1024);
    if (invalid) input.value = '';
    setError(invalid ? t('catalog.people.imageRequirements') : null);
    if (isBanner) {
      setBanner(invalid ? null : next);
      setRemoveBanner(false);
    } else setFile(invalid ? null : next);
  };
  const save = async () => {
    let uploading = false;
    setBusy(true); setError(null);
    try {
      const body = { name, description };
      const result = savedActor
        ? await api.put<{ actor: ActorDto }>(`/api/actors/${savedActor.id}`, body)
        : await api.post<{ actor: ActorDto }>('/api/actors', body);
      setSavedActor(result.actor);
      const path = `/api/actors/${result.actor.id}`;
      uploading = Boolean(file || banner);
      if (file) await api.putFile(`${path}/image`, file);
      if (banner) await api.putFile(`${path}/banner`, banner);
      else if (removeBanner) await api.del(`${path}/banner`);
      onSaved(); onClose();
    } catch (err: unknown) {
      const invalidImage = uploading && err instanceof ApiError && [400, 413, 415].includes(err.status);
      setError(invalidImage ? t('catalog.people.imageRequirements') : errorMessage(err, t('catalog.people.saveFailed', { type: t('nav.actors') })));
    }
    finally { setBusy(false); }
  };
  return <Dialog title={actor ? t('catalog.people.editTitle', { type: t('nav.actors').toLowerCase() }) : t('catalog.people.create', { type: t('nav.actors').toLowerCase() })} onClose={onClose} width={480}>
    {error ? <div className="notice error">{error}</div> : null}
    <div className="field"><label htmlFor="actor-name">{t('catalog.people.name')}</label><input id="actor-name" className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></div>
    <div className="field">
      <label htmlFor="actor-description">{t('catalog.people.description')}</label>
      <textarea id="actor-description" className="input" rows={4} maxLength={20000} value={description} onChange={(e) => setDescription(e.target.value)} />
    </div>
    <div className="field">
      <label htmlFor="actor-image">{t('catalog.people.photo')}</label>
      <input id="actor-image" type="file" accept={IMAGE_TYPES.join(',')} onChange={(e) => selectImage(e.currentTarget, false)} />
      <div className="hint">{t('catalog.people.imageHint')}</div>
    </div>
    <div className="field">
      <label htmlFor="actor-banner">{t('catalog.people.banner')}</label>
      <input id="actor-banner" type="file" accept={IMAGE_TYPES.join(',')} onChange={(e) => selectImage(e.currentTarget, true)} />
      <div className="hint">{t('catalog.people.imageRequirements')}</div>
      {actor?.bannerVersion && !banner ? <label>
        <input type="checkbox" checked={removeBanner} onChange={(e) => setRemoveBanner(e.target.checked)} /> {t('catalog.people.removeBanner')}
      </label> : null}
    </div>
    <div className="download-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn" onClick={onClose}>{t('common.cancel')}</button><button className="btn primary" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? t('common.loading') : t('common.save')}</button></div>
  </Dialog>;
}

export function Actors() {
  const { t } = useI18n();
  const { user } = useApp();
  const [actors, setActors] = useState<ActorDto[] | null>(null);
  const [editing, setEditing] = useState<ActorDto | null | undefined>(undefined);
  const load = () => api.get<{ items: ActorDto[] }>('/api/actors').then((data) => setActors(data.items));
  useEffect(() => { void load(); }, []);
  const remove = async (actor: ActorDto) => { if (!window.confirm(t('catalog.people.deleteConfirm', { name: actor.name }))) return; await api.del(`/api/actors/${actor.id}`); await load(); };
  if (!actors) return <Spinner center />;
  return <div className="page actors-page">
    <div className="section-head"><h1 className="page-title">{t('nav.actors')}</h1><div className="catalog-actions"><Link className="btn" to="/actors/unassigned">{t('catalog.people.withoutActors')}</Link>{user?.isAdmin ? <button className="btn primary" onClick={() => setEditing(null)}><IconPlus /> {t('catalog.people.addActor')}</button> : null}</div></div>
    {!actors.length ? <EmptyState title={t('catalog.people.noActors')} message={user?.isAdmin ? t('catalog.people.empty.admin', { type: t('nav.actors').toLowerCase() }) : t('catalog.people.noneAdded', { type: t('nav.actors').toLowerCase() })} /> : <div className="actor-grid">{actors.map((actor) => <article className="actor-card" key={actor.id}>
      <Link className="actor-card-link" to={`/actor/${actor.id}`}><img src={urls.actorImage(actor.id, actor.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} /><div><h2>{actor.name}</h2><p>{t('common.videos', { count: actor.videoCount ?? 0 })}</p></div></Link>
      {user?.isAdmin ? <div className="actor-card-actions"><button className="btn" onClick={() => setEditing(actor)}>{t('catalog.people.edit')}</button><button className="icon-btn danger" title={t('catalog.people.deleteActor')} aria-label={t('catalog.people.deleteActor')} onClick={() => void remove(actor)}><IconTrash /></button></div> : null}
    </article>)}</div>}
    {editing !== undefined ? <ActorDialog actor={editing ?? undefined} onSaved={() => void load()} onClose={() => setEditing(undefined)} /> : null}
  </div>;
}

export function VideosWithoutActors() {
  const { t } = useI18n();
  return <div><section className="actor-hero"><div><h1>{t('catalog.people.withoutActors')}</h1><p>{t('catalog.people.withoutActorsDescription')}</p></div></section><VideoBrowser withoutActors emptyTitle={t('catalog.people.noVideosWithoutActors')} emptyMessage={t('catalog.people.allHaveActors')} /></div>;
}

/** One actor and every video in which they were assigned. */
export function Actor() {
  const { t } = useI18n();
  const { id = '' } = useParams();
  const [actor, setActor] = useState<ActorDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.get<{ actor: ActorDto }>(`/api/actors/${id}`).then((data) => { if (!cancelled) setActor(data.actor); }).catch((err) => {
      if (!cancelled) setError(err?.message ?? 'Actor not found');
    });
    return () => { cancelled = true; };
  }, [id]);
  if (error) return <EmptyState title={t('catalog.people.unavailable', { type: t('nav.actors') })} message={error} />;
  if (!actor) return <Spinner center />;
  return <div>
    <section className={actor.bannerVersion ? 'actor-hero has-banner' : 'actor-hero'}>
      {actor.bannerVersion ? <img key={actor.id} className="actor-banner" src={urls.actorBanner(actor.id, actor.bannerVersion)} alt="" onError={(e) => { e.currentTarget.hidden = true; }} /> : null}
      <img src={urls.actorImage(actor.id, actor.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} />
      <div className="actor-info">
        <h1>{actor.name}</h1>
        <p>{t('common.videos', { count: actor.videoCount ?? 0 })}</p>
        {actor.description ? <ChannelPlot key={actor.id} text={actor.description} /> : null}
      </div>
    </section>
    <VideoBrowser actorId={actor.id} emptyTitle={t('catalog.people.noVideos', { type: t('nav.actors').toLowerCase() })} emptyMessage={t('catalog.people.assign', { type: t('nav.actors').toLowerCase() })} />
  </div>;
}
