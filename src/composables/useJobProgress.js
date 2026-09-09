import { ref, onUnmounted } from 'vue';

export function useJobProgress() {
  const progress = ref(0);
  const stage = ref('');
  const message = ref('');
  const status = ref('');
  let source = null;

  const stop = () => {
    if (source) {
      source.close();
      source = null;
    }
  };

  const start = (jobId) => {
    stop();
    progress.value = 0;
    stage.value = '';
    message.value = '';
    status.value = 'pending';
    source = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/events`);
    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        progress.value = Math.round(Math.max(0, Math.min(1, data.progress || 0)) * 100);
        stage.value = data.stage || '';
        message.value = data.message || '';
        status.value = data.status || '';
        if (data.status === 'done' || data.status === 'error') stop();
      } catch {
        // ignore malformed events
      }
    };
    source.onerror = () => {
      // The browser retries EventSource; leave it unless we already finished.
      if (status.value === 'done' || status.value === 'error') stop();
    };
    return jobId;
  };

  onUnmounted(stop);

  return { progress, stage, message, status, start, stop };
}
