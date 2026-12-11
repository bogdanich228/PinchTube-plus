import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../shared/api/client';
import { errorMessage } from '../../shared/api/errors';
import { urls, type ProducerDto } from '../../shared/api/types';
import { Dialog, EmptyState, Spinner } from '../../shared/ui/Common';
import { IconPlus, IconTrash } from '../../shared/ui/Icons';
import { useApp } from '../auth/app-context';
import { VideoBrowser } from '../library/VideoBrowser';
import { useI18n } from '../../shared/i18n';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function ProducerDialog({ producer, onSaved, onClose }: { producer?: ProducerDto; onSaved: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(producer?.name ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const result = producer
        ? await api.put<{ producer: ProducerDto }>(`/api/producers/${producer.id}`, { name })
        : await api.post<{ producer: ProducerDto }>('/api/producers', { name });
      if (file) await api.putFile(`/api/producers/${result.producer.id}/image`, file);
      onSaved(); onClose();
    } catch (err: unknown) { setError(errorMessage(err, t('catalog.people.saveFailed', { type: t('nav.producers') }))); }
    finally { setBusy(false); }
  };
  return <Dialog title={producer ? t('catalog.people.editTitle', { type: t('nav.producers').toLowerCase() }) : t('catalog.people.create', { type: t('nav.producers').toLowerCase() })} onClose={onClose} width={480}>
    {error ? <div className="notice error">{error}</div> : null}
    <div className="field"><label htmlFor="producer-name">{t('catalog.people.name')}</label><input id="producer-name" className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></div>
    <div className="field"><label htmlFor="producer-image">{t('catalog.people.image')}</label><input id="producer-image" type="file" accept={IMAGE_TYPES.join(',')} onChange={(e) => {
      const next = e.target.files?.[0] ?? null; if (next && !IMAGE_TYPES.includes(next.type)) { setError(t('catalog.people.invalidImage')); return; } setFile(next);
    }} /><div className="hint">{t('catalog.people.imageHint')}</div></div>
    <div className="download-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn" onClick={onClose}>{t('common.cancel')}</button><button className="btn primary" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? t('common.loading') : t('common.save')}</button></div>
  </Dialog>;
}

export function Producers() {
  const { t } = useI18n();
  const { user } = useApp();
  const [producers, setProducers] = useState<ProducerDto[] | null>(null);
  const [editing, setEditing] = useState<ProducerDto | null | undefined>(undefined);
  const load = () => api.get<{ items: ProducerDto[] }>('/api/producers').then((data) => setProducers(data.items));
  useEffect(() => { void load(); }, []);
  const remove = async (producer: ProducerDto) => { if (!window.confirm(t('catalog.people.deleteConfirm', { name: producer.name }))) return; await api.del(`/api/producers/${producer.id}`); await load(); };
  if (!producers) return <Spinner center />;
  return <div className="page producers-page">
    <div className="section-head"><h1 className="page-title">{t('nav.producers')}</h1><div className="catalog-actions"><Link className="btn" to="/producers/unassigned">{t('catalog.people.withoutProducers')}</Link>{user?.isAdmin ? <button className="btn primary" onClick={() => setEditing(null)}><IconPlus /> {t('catalog.people.addProducer')}</button> : null}</div></div>
    {!producers.length ? <EmptyState title={t('catalog.people.noProducers')} message={user?.isAdmin ? t('catalog.people.empty.admin', { type: t('nav.producers').toLowerCase() }) : t('catalog.people.noneAdded', { type: t('nav.producers').toLowerCase() })} /> : <div className="producer-grid">{producers.map((producer) => <article className="producer-card" key={producer.id}>
      <Link className="producer-card-link" to={`/producer/${producer.id}`}><img src={urls.producerImage(producer.id, producer.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} /><div><h2>{producer.name}</h2><p>{t('common.videos', { count: producer.videoCount ?? 0 })}</p></div></Link>
      {user?.isAdmin ? <div className="producer-card-actions"><button className="btn" onClick={() => setEditing(producer)}>{t('catalog.people.edit')}</button><button className="icon-btn danger" title={t('catalog.people.deleteProducer')} aria-label={t('catalog.people.deleteProducer')} onClick={() => void remove(producer)}><IconTrash /></button></div> : null}
    </article>)}</div>}
    {editing !== undefined ? <ProducerDialog producer={editing ?? undefined} onSaved={() => void load()} onClose={() => setEditing(undefined)} /> : null}
  </div>;
}

export function VideosWithoutProducers() {
  const { t } = useI18n();
  return <div><section className="producer-hero"><div><h1>{t('catalog.people.withoutProducers')}</h1><p>{t('catalog.people.withoutProducersDescription')}</p></div></section><VideoBrowser withoutProducers emptyTitle={t('catalog.people.noVideosWithoutProducers')} emptyMessage={t('catalog.people.allHaveProducers')} /></div>;
}

export function Producer() {
  const { t } = useI18n();
  const { id = '' } = useParams();
  const [producer, setProducer] = useState<ProducerDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.get<{ producer: ProducerDto }>(`/api/producers/${id}`).then((data) => { if (!cancelled) setProducer(data.producer); }).catch((err) => {
      if (!cancelled) setError(err?.message ?? 'Producer not found');
    });
    return () => { cancelled = true; };
  }, [id]);
  if (error) return <EmptyState title={t('catalog.people.unavailable', { type: t('nav.producers') })} message={error} />;
  if (!producer) return <Spinner center />;
  return <div>
    <section className="producer-hero">
      <img src={urls.producerImage(producer.id, producer.imageVersion)} alt="" onError={(event) => { event.currentTarget.style.opacity = '0'; }} />
      <div><h1>{producer.name}</h1><p>{t('common.videos', { count: producer.videoCount ?? 0 })}</p></div>
    </section>
    <VideoBrowser producerId={producer.id} emptyTitle={t('catalog.people.noVideos', { type: t('nav.producers').toLowerCase() })} emptyMessage={t('catalog.people.assign', { type: t('nav.producers').toLowerCase() })} />
  </div>;
}
