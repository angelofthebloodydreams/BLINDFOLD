import {useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent} from 'react';
import {flushSync} from 'react-dom';
import {registry} from '../atmospheres/engine';
import {useAppearanceSettings, useAtmosphere} from '../atmospheres/Provider';
import {tr} from '../language';

function BubbleMotif({id, clipId}: {id: string; clipId: string}) {
  switch (id) {
    case 'aero':
      return (
        <g clipPath={`url(#${clipId})`}>
          <defs>
            <linearGradient id="uni-aero-water" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9cfaff" stopOpacity="0.12"/>
              <stop offset="52%" stopColor="#35dce8" stopOpacity="0.34"/>
              <stop offset="100%" stopColor="#0a7c96" stopOpacity="0.62"/>
            </linearGradient>
          </defs>
          <path d="M8 68 Q34 54 60 66 T112 62 L112 114 L8 114 Z" fill="url(#uni-aero-water)"/>
          <path className="universe-motif-stroke" d="M16 68 Q38 56 60 67 T104 63" fill="none" strokeWidth="2.3" strokeLinecap="round"/>
          <path className="universe-motif-soft" d="M22 79 Q44 69 64 78 T100 74" fill="none" strokeWidth="1.5" strokeLinecap="round"/>
          <circle className="universe-motif-fill" cx="40" cy="44" r="3.4"/>
          <circle className="universe-motif-fill" cx="73" cy="39" r="2.2"/>
          <circle className="universe-motif-soft-fill" cx="82" cy="52" r="1.9"/>
          <circle className="universe-motif-soft-fill" cx="54" cy="87" r="2.3"/>
        </g>
      );
    case 'cybercore':
      return (
        <g clipPath={`url(#${clipId})`}>
          <defs>
            <linearGradient id="uni-cyber-chrome" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#eef5ff" stopOpacity="0.65"/>
              <stop offset="50%" stopColor="#7588a8" stopOpacity="0.3"/>
              <stop offset="100%" stopColor="#1b2b4a" stopOpacity="0.5"/>
            </linearGradient>
            <linearGradient id="uni-cyber-lcd" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0e338a" stopOpacity="0.88"/>
              <stop offset="100%" stopColor="#041133" stopOpacity="0.95"/>
            </linearGradient>
          </defs>
          <path d="M10 34 H110 V46 H10 Z" fill="url(#uni-cyber-chrome)"/>
          <rect x="24" y="40" width="72" height="44" rx="8" fill="url(#uni-cyber-lcd)" stroke="#92c2ff" strokeOpacity="0.72" strokeWidth="1.4"/>
          <path d="M25 48 H95 M25 56 H95 M25 64 H95 M25 72 H95" stroke="#53a4ff" strokeOpacity="0.18" strokeWidth="0.9"/>
          <rect className="universe-motif-fill" x="35" y="61" width="4.4" height="16" rx="1.8"/>
          <rect className="universe-motif-fill" x="43" y="53" width="4.4" height="24" rx="1.8"/>
          <rect className="universe-motif-fill" x="51" y="47" width="4.4" height="30" rx="1.8"/>
          <rect className="universe-motif-fill" x="59" y="55" width="4.4" height="22" rx="1.8"/>
          <rect className="universe-motif-fill" x="67" y="50" width="4.4" height="27" rx="1.8"/>
          <rect className="universe-motif-fill" x="75" y="58" width="4.4" height="19" rx="1.8"/>
          <rect className="universe-motif-fill" x="83" y="65" width="4.4" height="12" rx="1.8"/>
        </g>
      );
    case 'terminal':
      return (
        <g clipPath={`url(#${clipId})`}>
          <rect x="14" y="28" width="92" height="64" rx="10" fill="#06160b" fillOpacity="0.78" stroke="#65ff88" strokeOpacity="0.45" strokeWidth="1.2"/>
          <path className="universe-motif-soft" d="M18 40 H102 M18 50 H102 M18 60 H102 M18 70 H102 M18 80 H102" fill="none" strokeWidth="0.9"/>
          <path className="universe-motif-stroke" d="M35 47 L48 56 L35 65" fill="none" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round"/>
          <path className="universe-motif-stroke" d="M55 65 H75" fill="none" strokeWidth="3.1" strokeLinecap="round"/>
          <rect className="universe-motif-fill" x="34" y="75" width="6" height="3.2" rx="0.8"/>
          <rect className="universe-motif-soft-fill" x="43" y="75" width="12" height="3.2" rx="0.8"/>
          <rect className="universe-motif-fill" x="58" y="75" width="8" height="3.2" rx="0.8"/>
          <rect className="universe-motif-soft-fill" x="69" y="75" width="15" height="3.2" rx="0.8"/>
        </g>
      );
    case 'tracker-94':
      return (
        <g clipPath={`url(#${clipId})`}>
          <rect x="16" y="28" width="88" height="64" rx="5" fill="#13171f" fillOpacity="0.92" stroke="#8eb2d8" strokeOpacity="0.72" strokeWidth="1.4"/>
          <rect x="20" y="34" width="80" height="14" rx="2" fill="#273549"/>
          <line x1="20" y1="49" x2="100" y2="49" stroke="#2b3240" strokeWidth="1"/>
          <line x1="20" y1="64" x2="100" y2="64" stroke="#2b3240" strokeWidth="1"/>
          <text x="26" y="45" fill="#eef4fb" fontFamily="Consolas, monospace" fontSize="11" fontWeight="700">01 C-4</text>
          <text x="26" y="60" fill="#7c8da4" fontFamily="Consolas, monospace" fontSize="11" fontWeight="700">02 ...</text>
          <text x="26" y="75" fill="#b5c4d6" fontFamily="Consolas, monospace" fontSize="11" fontWeight="700">03 G-4</text>
          <rect x="26" y="83" width="11" height="4" fill="#d96b73"/>
          <rect x="40" y="81" width="11" height="6" fill="#d8be62"/>
          <rect x="54" y="79" width="11" height="8" fill="#6ec27e"/>
          <rect x="68" y="82" width="11" height="5" fill="#56b7c7"/>
          <rect x="82" y="84" width="11" height="3" fill="#a57cd6"/>
        </g>
      );
    case 'custom':
      return (
        <g clipPath={`url(#${clipId})`}>
          <defs>
            <linearGradient id="uni-custom-prism" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ff9ce6" stopOpacity="0.48"/>
              <stop offset="50%" stopColor="#84e8ff" stopOpacity="0.42"/>
              <stop offset="100%" stopColor="#a79cff" stopOpacity="0.52"/>
            </linearGradient>
          </defs>
          <path d="M14 78 C32 48, 56 38, 106 54 L106 106 L14 106 Z" fill="url(#uni-custom-prism)"/>
          <polygon className="universe-motif-stroke" points="60,34 82,68 38,68" fill="none" strokeWidth="2.1" strokeLinejoin="round"/>
          <path className="universe-motif-soft" d="M44 77 H76 M50 84 H70" fill="none" strokeWidth="1.8" strokeLinecap="round"/>
          <circle className="universe-motif-fill" cx="60" cy="57" r="3.4"/>
        </g>
      );
    default:
      return (
        <g clipPath={`url(#${clipId})`}>
          <path d="M12 72 L46 44 L76 62 L108 42 L108 108 L12 108 Z" fill="#465260" fillOpacity="0.5"/>
          <circle className="universe-motif-soft" cx="60" cy="60" r="24" fill="none" strokeWidth="1.6"/>
          <rect className="universe-motif-stroke" x="48" y="48" width="24" height="24" rx="5" transform="rotate(45 60 60)" fill="none" strokeWidth="2"/>
          <circle className="universe-motif-fill" cx="60" cy="60" r="3.2"/>
        </g>
      );
  }
}

type WaveState = { id: string; x: number; y: number; radius: number };

export function AtmosphereUniverse({open, onClose, motionPaused = false}: {
  open: boolean;
  onClose: () => void;
  motionPaused?: boolean;
}) {
  const active = useAtmosphere();
  const {select, finishTransition} = useAppearanceSettings();
  const activeId = active.manifest.identity.id;
  const [popping, setPopping] = useState<WaveState | null>(null);
  const [clearing, setClearing] = useState(false);
  const [wave, setWave] = useState<WaveState | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const activeCall = useRef(false);
  const popTimerRef = useRef<number | null>(null);

  const items = useMemo(() => {
    const list = Array.from(registry.values(), manifest => manifest.identity);
    const total = Math.max(list.length, 1);
    return list.map((identity, index) => {
      const rad = ((-90 + (index * 360) / total) * Math.PI) / 180;
      return {
        ...identity,
        index,
        x: Number(Math.cos(rad).toFixed(4)),
        y: Number(Math.sin(rad).toFixed(4)),
      };
    });
  }, []);

  useEffect(() => () => {
    if (popTimerRef.current !== null) {
      window.clearTimeout(popTimerRef.current);
      popTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
        popTimerRef.current = null;
      }
      activeCall.current = false;
      setPopping(null);
      setClearing(false);
      setWave(null);
      return;
    }
    const id = requestAnimationFrame(() => closeButtonRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    if (!open && wave === null && popping === null && !clearing) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (popTimerRef.current !== null) {
        window.clearTimeout(popTimerRef.current);
        popTimerRef.current = null;
      }
      if (wave !== null || clearing) {
        finishTransition();
      }
      activeCall.current = false;
      setPopping(null);
      setClearing(false);
      setWave(null);
      onClose();
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, wave, popping, clearing, finishTransition, onClose]);

  if (!open && wave === null && popping === null && !clearing) return null;

  function pickAtmosphere(id: string, e: MouseEvent<HTMLButtonElement>) {
    if (wave !== null || popping !== null || clearing || activeCall.current || id === activeId) return;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || motionPaused || document.hidden) {
      select(id);
      onClose();
      return;
    }
    const orb = e.currentTarget.querySelector<HTMLElement>('.universe-orb-shell') ?? e.currentTarget;
    const rect = orb.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);
    const radius = Math.ceil(Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))) + 16;

    activeCall.current = true;
    setPopping({id, x, y, radius});
    popTimerRef.current = window.setTimeout(() => {
      popTimerRef.current = null;
      // Clear all overlay DOM before ViewTransition snapshots the old frame.
      flushSync(() => {
        setPopping(null);
        setClearing(true);
      });
      select(id, undefined, {
        wave: {x, y, radius},
        onBeforeSwap: () => {
          setClearing(false);
          setWave({id, x, y, radius});
        },
        onFinished: () => {
          activeCall.current = false;
          setClearing(false);
          setWave(null);
          onClose();
        },
      });
    }, 75);
  }

  const phase = wave ? 'wave' : clearing ? 'clearing' : popping ? 'pop' : 'idle';

  return (
    <div
      className="universe-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Вселенная атмосфер')}
      data-phase={phase}
      data-motion-paused={motionPaused ? 'true' : 'false'}
    >
      {wave ? (
        <div
          className="universe-wave-layer"
          style={{
            '--wave-x': `${wave.x}px`,
            '--wave-y': `${wave.y}px`,
            '--wave-r': `${wave.radius}px`,
          } as CSSProperties}
          aria-hidden="true"
        >
          <span className="universe-wave-rim"/>
        </div>
      ) : (
        <div className="universe-scrim">
          <button
            ref={closeButtonRef}
            type="button"
            className="universe-close"
            aria-label={tr('Закрыть')}
            title={tr('Закрыть')}
            onClick={onClose}
          >
            ×
          </button>

          <div className="universe-stage">
            <svg className="universe-orbit-ring" viewBox="0 0 400 400" aria-hidden="true">
              <circle cx="200" cy="200" r="154" className="universe-ring-main"/>
            </svg>

            <div className="universe-orbit">
              {items.map(item => {
                const isActive = item.id === activeId;
                const nodeStyle = {
                  '--slot-x': item.x,
                  '--slot-y': item.y,
                  '--breath-delay': `${-item.index * 1.6}s`,
                  '--breath-duration': `${7.2 + (item.index % 3) * 0.85}s`,
                } as CSSProperties;

                return (
                  <div key={item.id} className="universe-node" style={nodeStyle}>
                    <button
                      type="button"
                      className="universe-bubble"
                      data-atmosphere={item.id}
                      data-active={isActive ? 'true' : 'false'}
                      data-popping={popping ? (popping.id === item.id ? 'true' : 'false') : undefined}
                      aria-pressed={isActive}
                      onClick={e => pickAtmosphere(item.id, e)}
                    >
                      <span className="universe-orb-shell" aria-hidden="true">
                        <span className="universe-orb">
                          <svg className="universe-glass-svg" viewBox="0 0 120 120">
                            <defs>
                              <clipPath id={`uni-clip-${item.id}`}>
                                <circle cx="60" cy="60" r="52"/>
                              </clipPath>
                            </defs>
                            <BubbleMotif id={item.id} clipId={`uni-clip-${item.id}`}/>
                            <path
                              className="universe-glass-specular"
                              d="M23 50 C25 27, 45 15, 70 16"
                              fill="none"
                              strokeWidth="4.4"
                              strokeLinecap="round"
                            />
                            <circle className="universe-glass-glint" cx="81" cy="20" r="2.7"/>
                            <path
                              className="universe-glass-caustic"
                              d="M42 100 C62 107, 86 99, 97 80"
                              fill="none"
                              strokeWidth="2.8"
                              strokeLinecap="round"
                            />
                          </svg>
                        </span>
                      </span>
                      <span className="universe-caption">
                        <span className="universe-name">{item.name}</span>
                        {isActive && (
                          <span className="universe-active-badge">
                            <span aria-hidden="true">✓</span> {tr('Активна')}
                          </span>
                        )}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
