import { useCallback, useEffect, useState } from 'react';
import Sheet from './Sheet.jsx';

// In-app confirmation (an action sheet) instead of the browser's grey confirm box.
// Usage: if (!(await confirmAction({ title, message, confirmLabel, danger: true }))) return;
let openConfirm = null;

export function confirmAction(options) {
  if (!openConfirm) return Promise.resolve(window.confirm(options.message || options.title));
  return new Promise((resolve) => openConfirm({ ...options, resolve }));
}

export default function ConfirmHost() {
  const [request, setRequest] = useState(null);
  useEffect(() => {
    openConfirm = setRequest;
    return () => { openConfirm = null; };
  }, []);
  const answer = useCallback((value) => {
    setRequest((current) => { current?.resolve(value); return null; });
  }, []);
  const cancel = useCallback(() => answer(false), [answer]);

  return <Sheet open={Boolean(request)} onClose={cancel} labelledBy="confirm-title" className="confirm-sheet" historyKey="confirm">
    {request && <>
      <h2 id="confirm-title">{request.title}</h2>
      {request.message && <p>{request.message}</p>}
      <div className="confirm-actions">
        <button className={request.danger ? 'danger-button' : 'primary-button'} onClick={() => answer(true)} autoFocus>{request.confirmLabel || 'Confirm'}</button>
        <button className="secondary-button" onClick={cancel}>{request.cancelLabel || 'Not now'}</button>
      </div>
    </>}
  </Sheet>;
}
