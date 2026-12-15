import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LarmRam } from './LarmRam';
import { LARM_RAM_PX } from '@/lib/larm/ram';

describe('LarmRam', () => {
  it('lugn och tydlig: fast ram i larmets färg, ingen animation, tar inga tryck', () => {
    const html = renderToStaticMarkup(<LarmRam farg="#ff453a" />);
    expect(html).toContain('data-larm-ram');
    expect(html).toContain(`${LARM_RAM_PX}px solid #ff453a`);
    expect(html).toContain('pointer-events:none');
    expect(html).not.toMatch(/animation|transition|@keyframes/);
    expect(html).toContain('position:fixed');   // hela skärmen i stora kartan, hela fönstret i minikartan (portalad till fönstrets body)
  });
});
