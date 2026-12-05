import {Channel, invoke} from '@tauri-apps/api/core';
import {useEffect, useRef, useState} from 'react';
import {ProgressBar} from './ui/ProgressBar';
import {errorText, language, tr} from './language';
import {WhatsNew} from './WhatsNew';

type Info = {current: string; configured: boolean};
type Offer = {latest: string | null; available: boolean; notes: string | null};
type Transfer = {received: number; total: number | null; verifying: boolean};
const labels = {
  idle: '', checking: 'Проверяем обновления…', available: 'Доступно обновление.',
  current: 'Новых версий нет.', downloading: 'Скачивание установщика…',
  verifying: 'Проверка подписи…', ready: 'Подпись проверена. Обновление готово.',
  installing: 'Запуск установщика…', error: 'Ошибка обновления'
};

function bytes(value: number) {
  return new Intl.NumberFormat(language(), {style:'unit', unit:'megabyte', maximumFractionDigits:2}).format(value / 1e6);
}

export function UpdateSettings({paused, install, showUpdates}: {
  paused: boolean; install: (version: string) => Promise<void>; showUpdates: () => void;
}) {
  const [info, setInfo] = useState<Info | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [phase, setPhase] = useState<keyof typeof labels>('idle');
  const [automatic, setAutomatic] = useState(() => localStorage.getItem('blindfold.update.auto') !== 'off');
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const announced = useRef<string | null>(null);
  const running = useRef(false);

  async function run(job: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setError('');
    try { await job(); }
    catch (e) { setPhase('error'); setError(String(e).replace(/^Error: /,'')); }
    finally { running.current = false; }
  }
  function check() {
    return run(async () => {
      setConfirm(false); setReady(false); setOffer(null); setTransfer(null); setPhase('checking');
      const result = await invoke<Offer>('check_update');
      setOffer(result);
      setPhase(result.available ? 'available' : 'current');
      if (result.available && result.latest && announced.current !== result.latest) {
        announced.current = result.latest;
        setShowNotes(true);
      }
    });
  }
  useEffect(() => {
    void invoke<Info>('update_info').then(setInfo).catch(e => { setError(String(e)); setPhase('error'); });
    if (localStorage.getItem('blindfold.update.auto') !== 'off') void check();
  }, []);

  function download() {
    return run(async () => {
      setTransfer({received: 0, total: null, verifying: false}); setPhase('downloading');
      const progress = new Channel<Transfer>();
      let active = true;
      progress.onmessage = event => {
        if (!active) return;
        setTransfer(event);
        if (event.verifying) setPhase('verifying');
      };
      try { await invoke('download_update', {progress}); }
      finally { active = false; }
      setReady(true); setPhase('ready');
    });
  }
  const busy = ['checking','downloading','verifying','installing'].includes(phase);
  const percent = transfer?.total ? Math.min(100, Math.floor(100 * transfer.received / transfer.total)) : undefined;
  return <div className="update-settings">
    <dl>
      <dt>{tr('Установленная версия')}</dt><dd>{info?.current ?? '—'}</dd>
      <dt>{tr('Последняя версия')}</dt><dd>{offer?.latest ?? '—'}</dd>
    </dl>
    <label><input type="checkbox" checked={automatic} onChange={e => {
      const on = e.target.checked;
      localStorage.setItem('blindfold.update.auto', on ? 'on' : 'off'); setAutomatic(on);
    }}/>{tr('Проверять обновления при запуске')}</label>
    <button disabled={busy} onClick={check}>{tr('Проверить обновления')}</button>
    {phase !== 'idle' && <p role="status">{tr(labels[phase])}{error && ' · ' + errorText(error)}</p>}
    {info && !info.configured && <p>{tr('Ключ подписи обновлений ещё не настроен.')}</p>}
    {offer?.available && <button aria-haspopup="dialog" onClick={() => setShowNotes(true)}>{tr('Что нового?')}</button>}
    {showNotes && offer?.latest && info && <WhatsNew current={info.current} latest={offer.latest} notes={offer.notes}
      onClose={() => setShowNotes(false)} onDownload={!busy && !ready && info.configured ? () => {
        showUpdates();
        void download();
      } : undefined}/>}
    {transfer && ['downloading','verifying'].includes(phase) && <>
      <ProgressBar label={tr(labels[phase])} percent={percent} paused={paused}/>
      <small>{bytes(transfer.received)}{transfer.total !== null && ' / ' + bytes(transfer.total)}{percent !== undefined && ' · ' + percent + '%'}</small>
    </>}
    {offer?.available && !ready && <button disabled={busy || !info?.configured} onClick={download}>{tr('Скачать обновление')}</button>}
    {ready && !confirm && <button disabled={busy} onClick={() => setConfirm(true)}>{tr('Установить обновление…')}</button>}
    {confirm && <div>
      <p>{tr('Сохранить позицию, установить обновление и перезапустить Blindfold?')}</p>
      <button disabled={busy} onClick={() => run(async () => {
        setConfirm(false); setPhase('installing'); await install(offer!.latest!);
      })}>{tr('Установить и перезапустить')}</button>
      <button disabled={busy} onClick={() => setConfirm(false)}>{tr('Отмена')}</button>
    </div>}
  </div>;
}
