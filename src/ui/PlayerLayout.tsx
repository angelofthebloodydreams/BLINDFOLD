import {OrbitalLayers} from './OrbitalLayers';
import {Fragment, type ReactNode} from 'react';
import {resolveLayout, type LayoutPreset, type LayoutSlot} from './layouts';
import type {BlindfoldState} from './blindfoldMode';

export function PlayerLayout({preset, slots, status, motionPaused, vistaLayers, blindfold, blindfoldOverlay}: {
  preset: LayoutPreset;
  slots: Record<LayoutSlot, ReactNode>;
  status: ReactNode;
  motionPaused?: boolean;
  vistaLayers?: ReactNode;
  blindfold?: BlindfoldState;
  blindfoldOverlay?: ReactNode;
}) {
  const {className, regions} = resolveLayout(preset);
  const render = (items: readonly LayoutSlot[]) => items.map(slot => <Fragment key={slot}>{slots[slot]}</Fragment>);
  return <main className={vistaLayers ? className+" vista" : className}
    data-motion-paused={motionPaused?true:undefined}
    data-blindfold={blindfold && blindfold !== 'off' ? blindfold : undefined}>
    <header data-tauri-drag-region>{render(regions.header)}</header>
    <div className="workspace">{render(regions.workspace)}</div>
    {status}
    <footer className="dock">{render(regions.dock)}</footer>
    {vistaLayers}
    {preset==='cybercore' && <OrbitalLayers/>}
    {blindfoldOverlay}
  </main>;
}
