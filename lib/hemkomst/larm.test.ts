import { describe, expect, it } from 'vitest';
import { HEMKOMST_HEMMA, HEMKOMST_LARM, byggHemkomstNotis, type HamtaPass } from './larm';

const bas = {
  id: 'p1', medarbetare_id: 'm1', startad_tid: '2026-12-08T07:00:00.000Z', hem_senast: '2026-12-08T16:00:00.000Z', avslutad_tid: null,
  larm_tid: '2026-12-08T16:15:00.000Z', senaste_lat: null, senaste_lng: null, senaste_pos_tid: null, senast_hord_tid: '2026-12-08T07:00:00.000Z', namn: 'Martin',
};
const nu = Date.parse('2026-12-08T16:20:00.000Z');
const hamta = (p: any): HamtaPass => async () => ({ pass: p });

describe('byggHemkomstNotis', () => {
  it('skickar larmet med Ring-texten och länken till passet', async () => {
    const u = await byggHemkomstNotis({ typ: HEMKOMST_LARM, payload: { pass_id: 'p1' }, skapad_at: '2026-12-08T16:15:00.000Z' }, hamta(bas), nu);
    expect(u).toEqual({ typ: 'skicka', meddelande: expect.objectContaining({ title: 'Martin har inte kommit hem', url: '/hemkomst?pass=p1', tag: 'hemkomst-p1' }) });
  });
  it('skickar inte larmet om föraren hann trycka hemma', async () => {
    const u = await byggHemkomstNotis({ typ: HEMKOMST_LARM, payload: { pass_id: 'p1' } }, hamta({ ...bas, avslutad_tid: '2026-12-08T16:16:00.000Z' }), nu);
    expect(u.typ).toBe('hoppa_over');
  });
  it('läsfel skjuter upp — ett larm slängs aldrig för att databasen inte svarade', async () => {
    const u = await byggHemkomstNotis({ typ: HEMKOMST_LARM, payload: { pass_id: 'p1' } }, async () => ({ pass: null, fel: 'timeout' }), nu);
    expect(u.typ).toBe('uppskjut');
  });
  it('avblåsningen har samma tag som larmet (ersätter det på telefonen)', async () => {
    const u = await byggHemkomstNotis({ typ: HEMKOMST_HEMMA, payload: { pass_id: 'p1' } }, hamta({ ...bas, avslutad_tid: '2026-12-08T16:16:00.000Z' }), nu);
    expect(u).toEqual({ typ: 'skicka', meddelande: expect.objectContaining({ title: 'Martin är hemma', tag: 'hemkomst-p1' }) });
  });
  it('saknat pass och för gamla rader hoppas över', async () => {
    expect((await byggHemkomstNotis({ typ: HEMKOMST_LARM, payload: {} }, hamta(bas), nu)).typ).toBe('hoppa_over');
    expect((await byggHemkomstNotis({ typ: HEMKOMST_LARM, payload: { pass_id: 'p1' }, skapad_at: '2026-12-07T16:00:00.000Z' }, hamta(bas), nu)).typ).toBe('hoppa_over');
  });
});
