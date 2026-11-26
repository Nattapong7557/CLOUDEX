import { useEffect } from 'react';

const APP_NAME = 'CLOUDEX';

/** Sets the browser tab title — also what screen readers announce on navigation. */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
  }, [title]);
}
