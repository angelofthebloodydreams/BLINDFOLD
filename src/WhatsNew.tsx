import {memo, useLayoutEffect, useRef} from 'react';
import {createPortal} from 'react-dom';
import Markdown from 'react-markdown';
import {tr} from './language';

const Notes = memo(function Notes({text}: {text: string}) {
  return <Markdown skipHtml unwrapDisallowed
    allowedElements={['p','h1','h2','h3','h4','h5','h6','ul','ol','li','strong','em','code','pre','blockquote','hr','br']}>
    {text}
  </Markdown>;
});

export function WhatsNew({current, latest, notes, onClose, onDownload}: {
  current: string; latest: string; notes: string | null;
  onClose: () => void; onDownload?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  function dismiss() {
    dialog.current?.close();
    onClose();
  }

  return createPortal(<dialog ref={dialog} onCancel={event => {
    event.preventDefault();
    dismiss();
  }}
    className="theme-dialog player-settings whats-new" aria-labelledby="whats-new-title">
    <h2 id="whats-new-title">{tr('Что нового?')}</h2>
    <dl className="whats-new-versions">
      <dt>{tr('Установленная версия')}</dt><dd>{current}</dd>
      <dt>{tr('Новая версия')}</dt><dd>{latest}</dd>
    </dl>
    <div className="whats-new-notes" role="region" aria-label={tr('Список изменений')} tabIndex={0}>
      {notes?.trim() ? <Notes text={notes}/> : <p>{tr('Описание выпуска недоступно.')}</p>}
    </div>
    <div className="whats-new-actions">
      <button type="button" disabled={!onDownload} onClick={() => {
        dismiss();
        onDownload?.();
      }}>{tr('Скачать обновление')}</button>
      <button type="button" autoFocus onClick={dismiss}>{tr('Позже')}</button>
    </div>
  </dialog>, document.body);
}
