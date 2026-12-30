import chokidar from 'chokidar';

export interface WorkspaceWatchEvent {
  event: 'add' | 'change' | 'unlink';
  path: string;
}

export interface WorkspaceWatcherHandle {
  close: () => Promise<void>;
}

/**
 * Watches a workspace directory for external changes (e.g. OneDrive sync updates)
 * with debouncing to avoid noisy bursts.
 */
export function watchWorkspaceDir(
  dirPath: string,
  onChange: (events: WorkspaceWatchEvent[]) => void,
  debounceMs = 350,
): WorkspaceWatcherHandle {
  const pending = new Map<string, WorkspaceWatchEvent>();
  let timer: NodeJS.Timeout | undefined;

  const flush = () => {
    timer = undefined;
    if (pending.size === 0) return;
    const batch = Array.from(pending.values());
    pending.clear();
    onChange(batch);
  };

  const enqueue = (event: WorkspaceWatchEvent['event'], filePath: string) => {
    if (filePath.endsWith('.tmp')) return;
    pending.set(filePath, { event, path: filePath });
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, debounceMs);
  };

  const watcher = chokidar.watch(dirPath, {
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 200,
      pollInterval: 50,
    },
  });

  watcher
    .on('add', (p) => enqueue('add', p))
    .on('change', (p) => enqueue('change', p))
    .on('unlink', (p) => enqueue('unlink', p));

  return {
    close: async () => {
      if (timer) clearTimeout(timer);
      await watcher.close();
    },
  };
}
