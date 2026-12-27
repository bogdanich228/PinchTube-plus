import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import { ApiError } from '../../shared/api/errors';
import type { ChannelIndexDiagnostics, HomeChannelDto, IndexDiagnosticFile, IndexProbeReport, IndexReason, IndexStatus } from '../../shared/api/types';
import { useI18n } from '../../shared/i18n';
import { Dialog } from '../../shared/ui/Common';
import { copyText } from '../../shared/utils/clipboard';
import { formatBytes } from '../../shared/utils/format';

const tabs = ['all', 'library', 'outside'] as const;
const reasonKeys = {
  staticImage: 'index.reason.staticImage',
  invalidMedia: 'index.reason.invalidMedia',
  hiddenPath: 'index.reason.hiddenPath',
  depth: 'index.reason.depth',
  partial: 'index.reason.partial',
  symlink: 'index.reason.symlink',
  hiddenWatched: 'index.reason.hiddenWatched',
  scan: 'index.reason.scan',
  unknown: 'index.reason.unknown',
} as const satisfies Partial<Record<IndexReason, string>>;
const reasons: Partial<Record<IndexReason, (typeof reasonKeys)[keyof typeof reasonKeys]>> = reasonKeys;

const statuses: IndexStatus[] = ['indexed', 'excluded', 'pending', 'metadata', 'access', 'unsupported', 'unindexed', 'missing', 'unknown'];

export function ChannelIndexDialog({ channel, onClose }: { channel: HomeChannelDto; onClose: () => void }) {
  const { t, formatDate, formatNumber } = useI18n();
  const id = useId();
  const endpoint = `/api/channels/${encodeURIComponent(channel.id)}/index-diagnostics`;
  const [tab, setTab] = useState<(typeof tabs)[number]>('all');
  const [query, setQuery] = useState('');
  const [extension, setExtension] = useState('all');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ChannelIndexDiagnostics | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<'busy' | 'failed' | 'copyFailed' | null>(null);
  const [action, setAction] = useState<'scan' | 'probe' | null>(null);
  const [probe, setProbe] = useState<{ file: string; report: IndexProbeReport } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const forceRefresh = useRef(true);
  const cancelAction = useRef<AbortController | null>(null);

  useEffect(() => () => cancelAction.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ tab, q: query, status, page: String(page) });
    if (extension !== 'all') params.set('extension', extension);
    let poll: number | undefined;
    const load = async () => {
      if (forceRefresh.current) params.set('refresh', '1');
      try {
        const result = await api.get<ChannelIndexDiagnostics>(`${endpoint}?${params}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        forceRefresh.current = false;
        params.delete('refresh');
        setData(result);
        setLoadError(false);
        if (result.running) poll = window.setTimeout(() => void load(), 1800);
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    setLoading(true);
    const debounce = window.setTimeout(() => void load(), 160);
    return () => {
      controller.abort();
      window.clearTimeout(debounce);
      window.clearTimeout(poll);
    };
  }, [endpoint, extension, page, query, revision, status, tab]);

  const runAction = async (kind: 'scan' | 'probe', file?: IndexDiagnosticFile) => {
    if (cancelAction.current) return;
    const controller = new AbortController();
    cancelAction.current = controller;
    setAction(kind);
    setActionError(null);
    setCopied(null);
    setProbe(null);
    try {
      const body = file ? { relativePath: file.relativePath } : undefined;
      if (kind === 'scan') {
        await api.post(`${endpoint}/rescan`, body, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setData((current) => current && { ...current, running: true, scanError: null });
        setRevision((value) => value + 1);
      } else if (file) {
        const report = await api.post<IndexProbeReport>(`${endpoint}/probe`, body, { signal: controller.signal });
        if (!controller.signal.aborted) setProbe({ file: file.relativePath, report });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setActionError(error instanceof ApiError && error.status === 409 ? 'busy' : 'failed');
      }
    } finally {
      cancelAction.current = null;
      if (!controller.signal.aborted) setAction(null);
    }
  };

  const reportFor = (file: IndexDiagnosticFile) => probe?.file === file.relativePath ? probe.report : null;
  const copyReport = async (file: IndexDiagnosticFile) => {
    const report = reportFor(file);
    const text = JSON.stringify({
      channel: data?.title, directory: data?.directory, lastChannelScan: data?.scannedAt ? new Date(data.scannedAt).toISOString() : null,
      file: file.relativePath, sizeBytes: file.size, extension: file.extension,
      status: file.status, reason: file.reason, error: file.detail, inLibrary: file.inLibrary, ffprobe: report,
    }, null, 2);
    setActionError(null);
    if (await copyText(text)) setCopied(file.relativePath);
    else setActionError('copyFailed');
  };

  const selectTab = (value: (typeof tabs)[number]) => {
    setTab(value);
    setPage(1);
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const busy = action !== null || data?.running;

  return (
    <Dialog title={t('index.title', { channel: data?.title ?? channel.title })} onClose={onClose} width={880}>
      <div className="index-diagnostics">
        {data && (
          <>
            <dl className="index-summary">
              <div className="index-directory"><dt>{t('index.directory')}</dt><dd>{data.directory}</dd></div>
              <div><dt>{t('index.detected')}</dt><dd>{formatNumber(data.detected)}</dd></div>
              <div><dt>{t('index.displayed')}</dt><dd>{formatNumber(data.displayed)}</dd></div>
              <div><dt>{t('index.unaccounted')}</dt><dd>{formatNumber(data.unaccounted)}</dd></div>
              <div><dt>{t('index.scannedAt')}</dt><dd>{data.scannedAt ? formatDate(data.scannedAt, { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</dd></div>
            </dl>
            {data.directories.length > 0 && (
              <details className="notice error">
                <summary>{t('index.directoryErrors', { count: data.directoryErrorCount })}</summary>
                <ul>{data.directories.map((issue) => <li key={issue.relativePath}><strong>{issue.relativePath || data.directory}</strong><div>{issue.detail}</div></li>)}</ul>
              </details>
            )}
          </>
        )}

        <div className="index-controls">
          <button className="btn" type="button" disabled={loading} onClick={() => {
            forceRefresh.current = true;
            setRevision((value) => value + 1);
          }}>{t('index.refresh')}</button>
          {data && <button className="btn" type="button" disabled={busy} onClick={() => void runAction('scan')}>{t('index.rescanChannel')}</button>}
        </div>
        {(data?.running || action === 'scan') && <p role="status">{t('index.scanning')}</p>}
        {data?.scanError && <p className="notice error" role="alert">{data.scanError}</p>}
        {loadError && <p className="notice error" role="alert">{t('index.loadFailed')}</p>}
        {actionError && <p className="notice error" role="alert">{t(`index.${actionError}`)}</p>}
        {!data && loading && <p role="status">{t('common.loading')}</p>}

        {data && (
          <>
            <div className="index-controls" role="tablist" aria-label={t('index.files')}>
              {tabs.map((value, index) => (
                <button key={value} id={`${id}-${value}`} role="tab" type="button" aria-selected={tab === value}
                  aria-controls={`${id}-panel`} tabIndex={tab === value ? 0 : -1}
                  className={`btn${tab === value ? ' primary' : ''}`}
                  onClick={() => selectTab(value)}
                  onKeyDown={(event) => {
                    let next: (typeof tabs)[number];
                    switch (event.key) {
                      case 'ArrowLeft': next = tabs[(index + tabs.length - 1) % tabs.length]; break;
                      case 'ArrowRight': next = tabs[(index + 1) % tabs.length]; break;
                      case 'Home': next = tabs[0]; break;
                      case 'End': next = tabs[tabs.length - 1]; break;
                      default: return;
                    }
                    event.preventDefault();
                    selectTab(next);
                    document.getElementById(`${id}-${next}`)?.focus();
                  }}>{t(`index.tab.${value}`)}</button>
              ))}
            </div>

            <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} aria-busy={loading}>
              <div className="index-filters">
                <div>
                  <label htmlFor={`${id}-search`}>{t('index.search')}</label>
                  <input id={`${id}-search`} className="input" type="search" value={query} maxLength={250}
                    onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
                </div>
                <div>
                  <label htmlFor={`${id}-extension`}>{t('index.extension')}</label>
                  <select id={`${id}-extension`} className="input" value={extension}
                    onChange={(event) => { setExtension(event.target.value); setPage(1); }}>
                    <option value="all">{t('index.any')}</option>
                    {extension !== 'all' && !data.extensions.includes(extension) && <option value={extension}>{extension || t('index.noExtension')}</option>}
                    {data.extensions.map((ext) => <option value={ext} key={ext}>{ext || t('index.noExtension')}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${id}-status`}>{t('index.status')}</label>
                  <select id={`${id}-status`} className="input" value={status}
                    onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
                    <option value="">{t('index.any')}</option>
                    {statuses.map((value) => <option value={value} key={value}>{t(`index.state.${value}`)}</option>)}
                  </select>
                </div>
              </div>

              {loading ? <p role="status">{t('common.loading')}</p> : data.items.length === 0 ? <p>{t('index.empty')}</p> : (
                <ul className="index-files">
                  {data.items.map((file) => {
                    const report = reportFor(file);
                    const reason = file.reason ? reasons[file.reason] : undefined;
                    return (
                      <li key={file.relativePath}>
                        <strong>{file.name}</strong>
                        <div className="muted">{file.relativePath}</div>
                        <div className="muted">{file.extension || t('index.noExtension')} · {formatBytes(file.size)}</div>
                        <div><strong>{t(`index.state.${file.status}`)}</strong></div>
                        {reason && <div>{t(reason)}</div>}
                        {file.detail && <pre className="index-technical">{file.detail}</pre>}
                        <div className="index-controls">
                          {file.canRescan && <button className="btn" type="button" disabled={busy} onClick={() => void runAction('scan', file)}>{t('index.rescanFile')}</button>}
                          {file.canInspect && <button className="btn" type="button" disabled={action !== null}
                            aria-expanded={report !== null} onClick={() => report ? setProbe(null) : void runAction('probe', file)}>{t('index.ffprobe')}</button>}
                          <button className="btn" type="button" onClick={() => void copyReport(file)}>{copied === file.relativePath ? t('diagnostics.copied') : t('diagnostics.copy')}</button>
                        </div>
                        {report && <pre className="index-technical">{report.error ?? JSON.stringify(report, null, 2)}</pre>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {action === 'probe' && <p role="status">{t('index.probing')}</p>}
              {pages > 1 && (
                <div className="index-controls index-pagination">
                  <button className="btn" type="button" disabled={loading || data.page <= 1} onClick={() => setPage(data.page - 1)}>{t('index.previous')}</button>
                  <span>{t('index.page', { page: formatNumber(data.page), total: formatNumber(pages) })}</span>
                  <button className="btn" type="button" disabled={loading || data.page >= pages} onClick={() => setPage(data.page + 1)}>{t('index.next')}</button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
