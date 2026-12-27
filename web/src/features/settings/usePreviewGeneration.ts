import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';

interface PreviewJob {
  id: string;
  channelId: string | null;
  state: 'running' | 'cancelling' | 'cancelled' | 'complete';
  processed: number;
  remaining: number;
  failed: number;
}

const endpoint = '/api/channels/previews';
type Response = { job: PreviewJob | null };

export function usePreviewGeneration() {
  const [job, setJob] = useState<PreviewJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      let delay = 1500;
      try {
        const result = await api.get<Response>(endpoint, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setJob(result.job);
        setLoadError(false);
        if (result.job?.state !== 'running' && result.job?.state !== 'cancelling') delay = 5000;
      } catch {
        if (controller.signal.aborted) return;
        setLoadError(true);
      }
      timer = window.setTimeout(poll, delay);
    }
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [busy]);

  async function perform(request: Promise<Response>) {
    setBusy(true);
    setError(false);
    try {
      setJob((await request).job);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return {
    job, busy, error: error || loadError,
    active: job?.state === 'running' || job?.state === 'cancelling',
    start: (channelId?: string) => perform(api.post<Response>(endpoint, { channelId })),
    cancel: () => job && perform(api.del<Response>(endpoint + '/' + job.id)),
  };
}
