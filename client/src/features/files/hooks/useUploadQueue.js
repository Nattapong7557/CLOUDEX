import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { driveKeys } from '../../drives/hooks/useDrives.js';
import { fileOperationsApi } from '../api/fileOperationsApi.js';
import { UploadQueue } from '../uploadQueue.js';
import { fileKeys } from './useFiles.js';

/**
 * Connects an UploadQueue to React. `useSyncExternalStore` is React's official way to read state
 * that lives outside React, and it is safe with concurrent rendering and StrictMode.
 */
export function useUploadQueue() {
  const queryClient = useQueryClient();
  const [queue] = useState(
    () =>
      new UploadQueue({
        upload: fileOperationsApi.upload,
        onUploaded: () => {
          queryClient.invalidateQueries({ queryKey: fileKeys.all });
          queryClient.invalidateQueries({ queryKey: driveKeys.accounts });
          queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          queryClient.invalidateQueries({ queryKey: ['notifications'] });
        },
      }),
  );

  // Leaving the page cancels uploads that are still running.
  useEffect(() => () => queue.dispose(), [queue]);

  const items = useSyncExternalStore(queue.subscribe, queue.getSnapshot);
  return { items, queue };
}
