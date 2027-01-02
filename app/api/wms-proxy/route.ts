import { NextRequest, NextResponse } from 'next/server';
import { felInfo, loggaSksFel, vardUr } from '@/lib/skogsstyrelsen/fel';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Layer ID → WMS/ArcGIS config
type LayerConfig =
  | { type?: 'wms'; url: string; layers: string; auth?: boolean | 'lm'; srs?: string }
  | { type: 'arcgis'; url: string; renderingRule: string; auth?: boolean | 'lm' };

const WMS_LAYERS: Record<string, LayerConfig> = {
  sks_markfuktighet: {
    url: 'https://geodata.skogsstyrelsen.se/arcgis/services/Publikt/Markfuktighet_SLU_2_0/ImageServer/WMSServer',
    layers: 'Markfuktighet_SLU_2_0',
    auth: true,
  },
  // Skogsstyrelsens rikstäckande dikeskarta (ur laserskanningen, 1 m) — riktiga diken, inte beräknade vattenvägar.
  sks_diken: {
    url: 'https://geodata.skogsstyrelsen.se/arcgis/services/Publikt/Diken_1_0/ImageServer/WMSServer',
    layers: 'Diken_1_0',
    auth: true,
  },
  sks_virkesvolym: {
    url: 'https://geodata.skogsstyrelsen.se/arcgis/services/Publikt/SkogligaGrunddata_3_1/ImageServer/WMSServer',
    layers: 'SkogligaGrunddata_3_1',
    auth: true,
  },
  sks_tradhojd: {
    url: 'https://geodata.skogsstyrelsen.se/arcgis/services/Publikt/Tradhojd_3_1/ImageServer/WMSServer',
    layers: 'Tradhojd_3_1',
    auth: true,
  },
  sks_lutning: {
    url: 'https://geodata.skogsstyrelsen.se/arcgis/services/Publikt/Lutning_1_0/ImageServer/WMSServer',
    layers: 'Lutning_1_0',
    auth: true,
  },
  raa_lamningar: {
    url: 'https://pub.raa.se/visning/lamningar_v1/wms',
    layers: 'fornlamning',
  },
  sks_gallringsindex: {
    type: 'arcgis',
    url: 'https://geodata.skogsstyrelsen.se/arcgis/rest/services/Publikt/SkogligaGrunddata_3_1/ImageServer',
    renderingRule: '{"rasterFunction":"Gallringsindex","rasterFunctionArguments":{"sis":"g16-g22"}}',
    auth: true,
  },
  // Lantmäteriet (öppen tjänst via minkarta — inget lösenord behövs)
  lm_skuggning: {
    url: 'https://minkarta.lantmateriet.se/map/hojdmodell/wms/v1.3',
    layers: 'terrangskuggning',
    srs: 'EPSG:3857',
  },
  lm_ortofoto: {
    url: 'https://minkarta.lantmateriet.se/map/ortofoto/wms/v1.3',
    layers: 'Ortofoto_0.5',
    srs: 'EPSG:3857',
  },
  // IR-ortofoto (falskfärg 0,5 m) via samma öppna minkarta-väg — lövkronor lyser rött, barr mörkt →
  // ritunderlag för att skilja löv från barr när gallringszoner ritas. Öppen (CC0), inget lösenord.
  lm_ortofoto_ir: {
    url: 'https://minkarta.lantmateriet.se/map/ortofoto/wms/v1.3',
    layers: 'Ortofoto_IR',
    srs: 'EPSG:3857',
  },
  // Nationella Marktäckedata (Naturvårdsverket) basskikt NMD 2023 v2.0 — klassar skog i trädslags-
  // klasser (tall/gran/barrbland/lövbland/triviallöv/ädellöv). Ritunderlag för trädslagsfördelning.
  // 10 m raster, CC0. Host geodata.naturvardsverket.se redan i ALLOWED_HOSTS. EPSG:3857 stöds direkt.
  nmd_tradslag: {
    url: 'https://geodata.naturvardsverket.se/inspire/lc-nmd/ows',
    layers: 'LC.LandCoverRaster.Bas_2.0',
    srs: 'EPSG:3857',
  },
  // Körvyns skyddslager (tända från start, släckbara per objekt — lib/korvySkyddslager) — routas hit för 5-min-cache + AbortController-timeout
  // (fail-fast om en gov-server hänger). Alla EPSG:3857, ingen auth (öppna tjänster).
  nyckelbiotoper: { url: 'https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaNyckelbiotop/MapServer/WmsServer', layers: 'Nyckelbiotop_Skogsstyrelsen', srs: 'EPSG:3857' },
  biotopskydd:    { url: 'https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaBiotopskydd/MapServer/WmsServer', layers: 'Biotopskydd_Skogsstyrelsen', srs: 'EPSG:3857' },
  sumpskog:       { url: 'https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaSumpskog/MapServer/WmsServer', layers: 'Sumpskog_Skogsstyrelsen', srs: 'EPSG:3857' },
  naturreservat:  { url: 'https://geodata.naturvardsverket.se/naturvardsregistret/wms', layers: 'Naturreservat', srs: 'EPSG:3857' },
  natura2000:     { url: 'https://geodata.naturvardsverket.se/n2000/wms', layers: 'Habitatdirektivet,Fageldirektivet', srs: 'EPSG:3857' },
  vattenskydd:    { url: 'https://geodata.naturvardsverket.se/naturvardsregistret/wms', layers: 'Vattenskyddsomrade', srs: 'EPSG:3857' },
  kraftledningar: { url: 'https://inspire-skn.metria.se/geoserver/skn/ows', layers: 'US.ElectricityNetwork.Lines', srs: 'EPSG:3857' },
};

// In-memory tile cache (5 minute TTL)
const CACHE_TTL = 5 * 60 * 1000;
const tileCache = new Map<string, { data: ArrayBuffer; contentType: string; ts: number }>();

function getCached(key: string): { data: ArrayBuffer; contentType: string } | null {
  const entry = tileCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL) { tileCache.delete(key); return null; }
  return { data: entry.data, contentType: entry.contentType };
}

function setCache(key: string, data: ArrayBuffer, contentType: string) {
  // Limit cache size to ~200 MB (rough estimate: 200 entries * ~1MB max per tile is very generous)
  if (tileCache.size > 2000) {
    // Evict oldest entries
    const oldest = [...tileCache.entries()].sort((a, b) => a[1].ts - b[1].ts).slice(0, 500);
    for (const [k] of oldest) tileCache.delete(k);
  }
  tileCache.set(key, { data, contentType, ts: Date.now() });
}

// Convert EPSG:3857 (Web Mercator) coordinates to EPSG:4326 (WGS84)
function mercatorToWgs84(x: number, y: number): [number, number] {
  const lon = (x / 20037508.34) * 180;
  let lat = (y / 20037508.34) * 180;
  lat = (180 / Math.PI) * (2 * Math.atan(Math.exp(lat * Math.PI / 180)) - Math.PI / 2);
  return [lon, lat];
}

function sksAuthHeaders(): Record<string, string> {
  const user = process.env.SKS_WMS_USER;
  const pass = process.env.SKS_WMS_PASS;
  if (!user || !pass) throw new Error('SKS credentials not configured');
  return {
    Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64'),
    'User-Agent': UA,
  };
}

function lmAuthHeaders(): Record<string, string> {
  const user = process.env.LM_USERNAME;
  const pass = process.env.LM_PASSWORD;
  if (!user || !pass) throw new Error('LM credentials not configured');
  return {
    Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64'),
    'User-Agent': UA,
  };
}

const ALLOWED_HOSTS = ['geodata.skogsstyrelsen.se', 'pub.raa.se', 'minkarta.lantmateriet.se', 'geodpags.skogsstyrelsen.se', 'geodata.naturvardsverket.se', 'inspire-skn.metria.se'];

function validateHost(url: string): URL {
  const parsed = new URL(url);
  if (!ALLOWED_HOSTS.includes(parsed.hostname)) {
    throw new Error('Host not allowed');
  }
  return parsed;
}

// GET — WMS tile proxy
// Accepts: ?layer=sks_markfuktighet&bbox=...&width=256&height=256
// Or legacy: ?url=<full encoded WMS URL>
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const layer = params.get('layer');
  let url: string;
  let authType: false | 'sks' | 'lm' = 'sks'; // Which credentials to use
  let cacheKey = '';

  if (layer) {
    const config = WMS_LAYERS[layer];
    if (!config) return NextResponse.json({ error: `Unknown layer: ${layer}` }, { status: 400 });
    const bbox = params.get('bbox');
    const width = params.get('width') || '256';
    const height = params.get('height') || '256';
    if (!bbox) return NextResponse.json({ error: 'Missing bbox' }, { status: 400 });

    if (config.type === 'arcgis') {
      // ArcGIS REST exportImage — bbox stays in EPSG:3857
      url = `${config.url}/exportImage?bbox=${bbox}&bboxSR=3857&imageSR=3857&size=${width},${height}&format=png&transparent=true&renderingRule=${encodeURIComponent(config.renderingRule)}&f=image`;
    } else {
      // Standard WMS — check if layer specifies SRS
      const useSrs = config.srs || 'EPSG:4326';
      if (useSrs === 'EPSG:3857') {
        // Keep bbox as EPSG:3857 (no conversion needed)
        url = `${config.url}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${config.layers}&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX=${bbox}&WIDTH=${width}&HEIGHT=${height}`;
      } else {
        // Convert bbox from EPSG:3857 to EPSG:4326
        const [minx, miny, maxx, maxy] = bbox.split(',').map(Number);
        const [minLon, minLat] = mercatorToWgs84(minx, miny);
        const [maxLon, maxLat] = mercatorToWgs84(maxx, maxy);
        const wgs84Bbox = `${minLon},${minLat},${maxLon},${maxLat}`;
        url = `${config.url}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${config.layers}&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:4326&BBOX=${wgs84Bbox}&WIDTH=${width}&HEIGHT=${height}`;
      }
    }
    console.log('[wms-proxy]', layer, bbox);
    authType = config.auth === 'lm' ? 'lm' : config.auth === true ? 'sks' : false;
    cacheKey = `${layer}:${bbox}:${width}:${height}`;
  } else {
    // Legacy: full URL passed as ?url= parameter
    const legacyUrl = params.get('url');
    if (!legacyUrl) return NextResponse.json({ error: 'Missing layer or url' }, { status: 400 });
    url = legacyUrl;
  }

  // Check cache
  if (cacheKey) {
    const cached = getCached(cacheKey);
    if (cached) {
      return new NextResponse(cached.data, {
        headers: { 'Content-Type': cached.contentType, 'Cache-Control': 'public, max-age=300', 'X-Cache': 'HIT' },
      });
    }
  }

  try {
    validateHost(url);
  } catch {
    return NextResponse.json({ error: 'Invalid or disallowed url' }, { status: 403 });
  }

  // Fail-fast: en hängande gov-WMS (de går ner / blir överbelastade) får INTE hänga tile-
  // requesten i fält. AbortController-timeout → lagret droppar snyggt i st f att tugga. (Samma
  // lärdom som roadcheck-proxyn: "misslyckas snabbt" slår "häng för evigt".)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 11000);
  const startGet = Date.now();
  try {
    const headers: Record<string, string> = { 'User-Agent': UA };
    if (authType === 'sks') Object.assign(headers, sksAuthHeaders());
    else if (authType === 'lm') Object.assign(headers, lmAuthHeaders());
    const resp = await fetch(url, { headers, signal: controller.signal });
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      console.error(`[wms-proxy GET] Upstream ${resp.status}: ${url.substring(0, 200)}`);
      console.error(`[wms-proxy GET] Response: ${text.substring(0, 300)}`);
      if (vardUr(url)?.endsWith('skogsstyrelsen.se')) await loggaSksFel({ kalla: 'wms-proxy-get', vy: '/api/wms-proxy', url, ms: Date.now() - startGet, status: resp.status, text: layer ?? text });
      return new NextResponse(`Upstream ${resp.status}`, { status: resp.status });
    }

    const body = await resp.arrayBuffer();
    const contentType = resp.headers.get('content-type') || 'image/png';

    // Store in cache
    if (cacheKey) setCache(cacheKey, body, contentType);

    return new NextResponse(body, {
      headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=300', 'X-Cache': 'MISS' },
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Proxy failed';
    const { orsak, vard } = felInfo(e, url);
    console.error(`[wms-proxy GET] ERROR: ${msg} orsak=${orsak} vard=${vard}`);
    await loggaSksFel({ kalla: 'wms-proxy-get', vy: '/api/wms-proxy', url, ms: Date.now() - startGet, orsak, text: layer ?? msg });
    return NextResponse.json({ error: msg, orsak, vard }, { status: 502 });
  } finally {
    clearTimeout(timeoutId);
  }
}

// POST — forwards form-encoded body to upstream (for computeStatisticsHistograms etc.)
// Expects JSON: { targetUrl: string, body: string }
export async function POST(req: NextRequest) {
  let targetUrl: string;
  let formBody: string;
  try {
    const json = await req.json();
    targetUrl = json.targetUrl;
    formBody = json.body;
    if (!targetUrl || !formBody) throw new Error('missing fields');
  } catch {
    return NextResponse.json(
      { error: 'Expected JSON { targetUrl: string, body: string }' },
      { status: 400 },
    );
  }

  try {
    validateHost(targetUrl);
  } catch {
    return NextResponse.json({ error: 'Invalid or disallowed url' }, { status: 403 });
  }

  let startPost = Date.now();
  try {
    const hdrs = sksAuthHeaders();
    hdrs['Content-Type'] = 'application/x-www-form-urlencoded';

    console.log(`[wms-proxy POST] ${targetUrl} body_length=${formBody.length}`);
    startPost = Date.now();

    const resp = await fetch(targetUrl, {
      method: 'POST',
      headers: hdrs,
      body: formBody,
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      console.error(`[wms-proxy POST] Upstream ${resp.status}: ${text.slice(0, 300)}`);
      await loggaSksFel({ kalla: 'wms-proxy-post', vy: '/api/wms-proxy', url: targetUrl, ms: Date.now() - startPost, status: resp.status, text });
      return new NextResponse(`Upstream ${resp.status}`, { status: resp.status });
    }

    const body = await resp.arrayBuffer();
    return new NextResponse(body, {
      headers: {
        'Content-Type': resp.headers.get('content-type') || 'application/json',
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Proxy POST failed';
    const { orsak, vard } = felInfo(e, targetUrl);
    console.error(`[wms-proxy POST] ERROR: ${msg} orsak=${orsak} vard=${vard}`);
    await loggaSksFel({ kalla: 'wms-proxy-post', vy: '/api/wms-proxy', url: targetUrl, ms: Date.now() - startPost, orsak, text: msg });
    return NextResponse.json({ error: msg, orsak, vard }, { status: 502 });
  }
}
