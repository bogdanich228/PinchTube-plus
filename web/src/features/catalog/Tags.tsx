import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../shared/api/client';
import { errorMessage } from '../../shared/api/errors';
import type { TagDto } from '../../shared/api/types';
import { EmptyState, Spinner } from '../../shared/ui/Common';
import { IconClose, IconPlus } from '../../shared/ui/Icons';
import { useApp } from '../auth/app-context';
import { VideoBrowser } from '../library/VideoBrowser';
import { useI18n } from '../../shared/i18n';

export function Tags() {
  const { t } = useI18n();
  const { user } = useApp();
  const [tags, setTags] = useState<TagDto[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const load = () => api.get<{ items: TagDto[] }>('/api/tags').then((data) => setTags(data.items));
  useEffect(() => { void load(); }, []);
  const add = async () => { try { setError(null); await api.post('/api/tags', { name }); setName(''); await load(); } catch (err: unknown) { setError(errorMessage(err, 'Tag could not be created')); } };
  const remove = async (tag: TagDto) => { if (!window.confirm(`Delete #${tag.name}?`)) return; await api.del(`/api/tags/${tag.id}`); await load(); };
  if (!tags) return <Spinner center />;
  return <div className="page tags-page"><h1 className="page-title">{t('catalog.tags.title')}</h1>
    <div className="tag-create">{user?.isAdmin ? <><input className="input" value={name} placeholder={t('catalog.tags.name')} aria-label={t('catalog.tags.name')} maxLength={80} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void add(); }} /><button className="btn primary" disabled={!name.trim()} onClick={() => void add()}><IconPlus /> {t('catalog.tags.add')}</button></> : null}<Link className="btn" to="/tags/untagged">{t('catalog.tags.untagged')}</Link></div>
    {error ? <div className="notice error">{error}</div> : null}
    {!tags.length ? <EmptyState title={t('catalog.tags.empty.title')} message={user?.isAdmin ? t('catalog.tags.empty.admin') : t('catalog.tags.empty.user')} /> : <div className="tag-manager">{tags.map((tag) => <div className="tag-manager-row" key={tag.id}><Link className="tag-chip" to={`/tag/${tag.id}`}>#{tag.name}</Link>{user?.isAdmin ? <button className="icon-btn danger" title={t('catalog.tags.delete')} aria-label={t('catalog.tags.delete')} onClick={() => void remove(tag)}><IconClose /></button> : null}</div>)}</div>}
  </div>;
}

export function Tag() {
  const { t } = useI18n();
  const { id = '' } = useParams();
  const [tag, setTag] = useState<TagDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.get<{ tag: TagDto }>(`/api/tags/${id}`).then((data) => { if (!cancelled) setTag(data.tag); }).catch((err) => { if (!cancelled) setError(err?.message ?? 'Tag not found'); });
    return () => { cancelled = true; };
  }, [id]);
  if (error) return <EmptyState title={t('catalog.tags.unavailable')} message={error} />;
  if (!tag) return <Spinner center />;
  return <div><section className="tag-hero"><h1>#{tag.name}</h1><p>{t('common.videos', { count: tag.videoCount ?? 0 })}</p></section><VideoBrowser tagId={tag.id} emptyTitle={t('catalog.tags.noVideos')} emptyMessage={t('catalog.tags.assign')} /></div>;
}

export function UntaggedVideos() {
  const { t } = useI18n();
  return <div><section className="tag-hero"><h1>{t('catalog.tags.untagged')}</h1><p>{t('catalog.tags.withoutDescription')}</p></section><VideoBrowser untagged emptyTitle={t('catalog.tags.noUntagged')} emptyMessage={t('catalog.tags.allTagged')} /></div>;
}
