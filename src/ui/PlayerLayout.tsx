import {Fragment, type ReactNode} from 'react';
import {resolveLayout, type LayoutPreset, type LayoutSlot} from './layouts';

export function PlayerLayout({preset, slots, status}: {
  preset: LayoutPreset;
  slots: Record<LayoutSlot, ReactNode>;
  status: ReactNode;
}) {
  const {className, regions} = resolveLayout(preset);
  const render = (items: readonly LayoutSlot[]) => items.map(slot => <Fragment key={slot}>{slots[slot]}</Fragment>);
  return <main className={className}>
    <header data-tauri-drag-region>{render(regions.header)}</header>
    <div className="workspace">{render(regions.workspace)}</div>
    {status}
    <footer className="dock">{render(regions.dock)}</footer>
  </main>;
}
