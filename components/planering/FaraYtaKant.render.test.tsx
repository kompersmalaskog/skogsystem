// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FaraYtaKant, FARA_YTA_KANT_PX } from './FaraYtaKant';

describe('FaraYtaKant', () => {
  it('en fast röd kant som inte tar tryck och inte rör sig', () => {
    const html = renderToStaticMarkup(<FaraYtaKant />);
    expect(html).toContain('data-testid="fara-yta-kant"');
    expect(html).toContain('pointer-events:none');
    expect(html).toContain(`${FARA_YTA_KANT_PX}px solid`);
    expect(html).not.toContain('animation');
  });
});
