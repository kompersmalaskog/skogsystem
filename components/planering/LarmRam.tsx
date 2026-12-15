// Ramen runt hela fönstret medan ett larm gäller (se lib/larm/ram). `fixed` = hela skärmen i stora kartan och hela minifönstret (portalad till fönstrets body). Ingen animation, inga tryck.
import React from 'react';
import { LARM_RAM_PX } from '@/lib/larm/ram';

export function LarmRam({ farg }: { farg: string }) {
  return (
    <div data-larm-ram data-testid="larm-ram" aria-hidden="true"
      style={{ position: 'fixed', inset: 0, zIndex: 570, pointerEvents: 'none', boxSizing: 'border-box', border: `${LARM_RAM_PX}px solid ${farg}` }} />
  );
}
