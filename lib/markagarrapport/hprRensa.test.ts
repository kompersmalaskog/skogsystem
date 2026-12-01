import { describe, expect, it } from 'vitest';
import { rensaHpr, sistaDag, kontrollera } from './hprRensa';
import { delaFilnamn, utFilnamn, valjExport } from './hprFil';
import { parseHpr } from '@/lib/hpr/hpr-parser';

// En liten fil i StanForD 2010-form (Ponsse): förare, skift, tider per stam och koordinat, och virket.
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<HarvestedProduction xmlns="urn:skogforsk:stanford2010" version="3.4" versionDate="2016-11-01" diameterUnit="mm" lengthUnit="cm" volumeUnit="m3">
  <HarvestedProductionHeader><CreationDate>2026-09-08T12:17:11+02:00</CreationDate></HarvestedProductionHeader>
  <Machine>
    <MachineKey>PONS20SDJAA270231</MachineKey>
    <OperatorDefinition><OperatorKey>3</OperatorKey><OperatorUserID>stefan</OperatorUserID><FirstName>Stefan</FirstName></OperatorDefinition>
    <ObjectDefinition><ObjectKey>117</ObjectKey><ObjectName>400763 Akelius Tåget SA -26</ObjectName><StartDate>2026-08-11T05:02:00+02:00</StartDate></ObjectDefinition>
    <ProductDefinition><ProductKey>315</ProductKey><ModificationDate modificationAuthor="Stefan Karlsson">2026-02-03T09:10:00+01:00</ModificationDate><ProductAuthor>Stefan Karlsson</ProductAuthor></ProductDefinition>
    <Stem>
      <StemKey>1</StemKey>
      <HarvestDate>2026-08-11T06:12:43+02:00</HarvestDate>
      <OperatorKey>3</OperatorKey>
      <StemCoordinates receiverPosition="Base machine position" coordinateReferenceSystem="WGS84"><Latitude>56.6</Latitude><Longitude>14.9</Longitude><Altitude>140</Altitude><CoordinateDate>2026-08-11T06:12:40+02:00</CoordinateDate></StemCoordinates>
      <SingleTreeProcessedStem><ProcessingDate>2026-08-11T06:12:43+02:00</ProcessingDate><DBH>312</DBH>
        <Log><LogKey>1</LogKey><ProductKey>315</ProductKey><LogVolume logVolumeCategory="m3sub">0.312</LogVolume>
          <LogMeasurement><LogLength>490</LogLength><LogDiameter logDiameterCategory="Top ub">230</LogDiameter></LogMeasurement>
          <CuttingCategory><CuttingReason>Automatic</CuttingReason></CuttingCategory></Log>
      </SingleTreeProcessedStem>
    </Stem>
    <Stem>
      <StemKey>2</StemKey>
      <HarvestDate>2026-09-04T14:55:01+02:00</HarvestDate>
      <OperatorKey/>
      <SingleTreeProcessedStem><DBH>280</DBH><ProcessingDuration>41</ProcessingDuration>
        <Log><LogKey>1</LogKey><ProductKey>315</ProductKey><LogVolume logVolumeCategory="m3sub">0.25</LogVolume>
          <LogMeasurement><LogLength>430</LogLength><LogDiameter logDiameterCategory="Top ub">210</LogDiameter></LogMeasurement>
          <CuttingCategory><CuttingReason>Automatic</CuttingReason></CuttingCategory></Log>
      </SingleTreeProcessedStem>
    </Stem>
  </Machine>
</HarvestedProduction>`;

describe('rensaHpr — virket kvar, produktionen borta', () => {
  const r = rensaHpr(XML);

  it('alla tidpunkter blir avverkningens sista dag kl 00:00', () => {
    expect(r.slutdag).toBe('2026-09-08');
    expect(r.xml).not.toMatch(/06:12|14:55|12:17|05:02/);
    expect(r.xml).not.toMatch(/2026-08-11|2026-09-04/);
    expect(r.xml).toContain('<HarvestDate>2026-09-08T00:00:00+02:00</HarvestDate>');
  });

  it('förarna och tidsåtgången är borta', () => {
    expect(r.xml).not.toMatch(/Operator|Stefan|stefan|ProcessingDuration/);
  });

  it('virket är orört och filen läses som förut', () => {
    const fore = parseHpr(XML);
    const efter = parseHpr(r.xml);
    const utanTid = (l: { harvestDate: unknown }) => ({ ...l, harvestDate: null });
    expect(efter.logs.map(utanTid)).toEqual(fore.logs.map(utanTid));
    expect(efter.fileMeta.objectName).toBe('400763 Akelius Tåget SA -26');
    expect(r.xml).toContain('<Latitude>56.6</Latitude>');
    expect(r.xml).toContain('<DBH>312</DBH>');
  });

  it('säger överst vad som ändrats', () => {
    expect(r.xml.split('\n')[1]).toMatch(/^<!-- .*borttagna.*2026-09-08/);
    expect(r.xml.startsWith('<?xml')).toBe(true);
  });

  it('en fil utan tidpunkter lämnas inte ut', () => {
    expect(() => rensaHpr('<HarvestedProduction/>')).toThrow();
  });

  it('kontrollen fångar det som slinker igenom', () => {
    expect(() => kontrollera('<a>2026-09-08T00:00:00</a><b>2026-09-08T06:00:00</b>', '2026-09-08')).toThrow(/tidpunkt/);
    expect(() => kontrollera('<a>2026-09-07</a>', '2026-09-08')).toThrow(/datum/);
    expect(() => kontrollera('<sf:OperatorKey>1</sf:OperatorKey>', '2026-09-08')).toThrow(/Förare/);
    expect(() => kontrollera('<a>2026-09-08T00:00:00</a>', '2026-09-08')).not.toThrow();
  });

  it('förare med prefix tas också bort', () => {
    const x = rensaHpr('<x:Stem><x:HarvestDate>2026-01-02T08:00:00</x:HarvestDate><x:OperatorKey>1</x:OperatorKey></x:Stem>');
    expect(x.xml).not.toMatch(/Operator/);
    expect(x.xml).toContain('<x:HarvestDate>2026-01-02T00:00:00</x:HarvestDate>');
  });

  it('sistaDag tar den senaste', () => {
    expect(sistaDag('2026-08-11T06:00 2026-09-04T14:55')).toBe('2026-09-04');
  });
});

describe('namn i Author-fält (Tåget: modificationAuthor="Stefan Karlsson")', () => {
  it('attribut och element blir "unknown", dagen blir slutdagen', () => {
    const x = rensaHpr(XML).xml;
    expect(x).not.toContain('Stefan');
    expect(x).toContain('<ModificationDate modificationAuthor="unknown">2026-09-08T00:00:00+01:00</ModificationDate>');
    expect(x).toContain('<ProductAuthor>unknown</ProductAuthor>');
  });
  it('kontrollen stoppar en fil där ett namn finns kvar', () => {
    expect(() => kontrollera('<A modificationAuthor="Stefan Karlsson"/>', '2026-09-04')).toThrow(/namn/);
    expect(() => kontrollera('<ProductAuthor>Stefan</ProductAuthor>', '2026-09-04')).toThrow(/namn/);
    expect(() => kontrollera('<A modificationAuthor="unknown"/>', '2026-09-04')).not.toThrow();
  });
});

describe('filnamnen', () => {
  it('maskinens filnamn delas i objektnamn och maskin', () => {
    expect(delaFilnamn('400763 Akelius Tåget SA -26_PONS20SDJAA270231_20260908121711.hpr'))
      .toEqual({ namn: '400763 Akelius Tåget SA -26', maskin: 'PONS20SDJAA270231' });
    expect(delaFilnamn('Gallring Santhe 2026. 2026-11-16 0712.hpr')).toBeNull();
  });
  it('markägarens filnamn har inget klockslag eller maskinnummer', () => {
    expect(utFilnamn('400763 Akelius Tåget SA -26')).toBe('Skördardata 400763 Akelius Tåget SA -26.hpr');
  });
});

describe('avverkningen i flera filer (Tåget: 13 170 + 6 461 = 19 631 stockar)', () => {
  // Tågets riktiga rader i hpr_files (prod 2026-12-01), plus en export där ena delen saknas.
  const rader = [
    { storage_path: 'hpr/a.gz', log_count: 6461, creation_date: '2026-09-08 12:17:11+00' },
    { storage_path: 'hpr/b.gz', log_count: 13170, creation_date: '2026-09-08 12:17:11+00' },
    { storage_path: 'hpr/c.gz', log_count: 13170, creation_date: '2026-09-08 11:12:45+00' },
    { storage_path: 'hpr/d.gz', log_count: 6461, creation_date: '2026-09-08 11:12:45+00' },
    { storage_path: 'hpr/e.gz', log_count: 13170, creation_date: '2026-09-08 11:04:01+00' },
    { storage_path: 'hpr/f.gz', log_count: 6107, creation_date: '2026-09-08 10:04:01+00' },
    { storage_path: 'onedrive:x', log_count: 99999, creation_date: '2026-09-09 00:00:00+00' },
  ];

  it('alla delar av den mest kompletta exporten, den senaste vid lika', () => {
    const v = valjExport(rader);
    expect(v.map(f => f.storage_path)).toEqual(['hpr/b.gz', 'hpr/a.gz']);
    expect(v.reduce((s, f) => s + (f.log_count ?? 0), 0)).toBe(19631);
  });

  it('en export där en del inte kom in väljs inte före en hel', () => {
    const senareHalv = { storage_path: 'hpr/g.gz', log_count: 6461, creation_date: '2026-09-08 13:00:00+00' };
    expect(valjExport([senareHalv, ...rader]).map(f => f.storage_path)).toEqual(['hpr/b.gz', 'hpr/a.gz']);
  });

  it('OneDrive-backfill räknas aldrig', () => {
    expect(valjExport([{ storage_path: 'onedrive:x', log_count: 5, creation_date: null }])).toEqual([]);
  });

  it('alla delar får avverkningens sista dag, inte sin egen', () => {
    const r = rensaHpr(XML, '2026-09-30');
    expect(r.slutdag).toBe('2026-09-30');
    expect(r.xml).toContain('<HarvestDate>2026-09-30T00:00:00+02:00</HarvestDate>');
    expect(r.xml).not.toMatch(/2026-09-0[48]|2026-08-11/);
  });

  it('standardens versionsdatum står kvar', () => {
    expect(rensaHpr(XML).xml).toContain('versionDate="2016-11-01"');
  });
});
