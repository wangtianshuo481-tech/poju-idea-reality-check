/// <reference types="vite/client" />

// The optional release payload belongs next to this module and is never a public asset.
export const CATALOG_MANIFEST_SHA = '49b4983e00c8a583117ed9cf66c1e2e2ed9ceb0f23198e35024e2e9be8de5222';
export const CATALOG_SOURCE_SHA = 'f9e8a9fcd077d62d35444c035e16f1becac0ee416d9cf59572f4f4a1de034f72';
const MANIFEST = './ref-catalog-payload/manifest.json';
const CHUNK_COUNT = 91;

type RawFiles = Record<string, () => Promise<unknown>>;
let files: RawFiles | undefined;
function catalogFiles(): RawFiles {
  return files ??= {
    ...import.meta.glob('./ref-catalog-payload/manifest.json', { query: '?raw', import: 'default' }),
    ...import.meta.glob('./ref-catalog-payload/chunks/catalog-*.json.gz.b64', { query: '?raw', import: 'default' }),
  } as RawFiles;
}

function chunkPath(seq: number) {
  return `./ref-catalog-payload/chunks/catalog-${String(seq).padStart(4, '0')}.json.gz.b64`;
}

export async function readCatalogManifestText(): Promise<string> {
  const registry = catalogFiles();
  const load = registry[MANIFEST];
  if (!load || Array.from({ length: CHUNK_COUNT }, (_, i) => chunkPath(i)).some(path => !registry[path])) {
    throw new Error('The complete private catalog bundle is not installed.');
  }
  const text = await load();
  if (typeof text !== 'string') throw new Error('The private catalog manifest is not text.');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (hex !== CATALOG_MANIFEST_SHA) throw new Error('The private catalog manifest does not match the release.');
  return text;
}

export async function readCatalogChunk(seq: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!Number.isInteger(seq) || seq < 0 || seq >= CHUNK_COUNT) throw new RangeError('Unknown catalog chunk.');
  const load = catalogFiles()[chunkPath(seq)];
  if (!load) throw new Error('The private catalog chunk is not installed.');
  const encoded = await load();
  if (typeof encoded !== 'string') throw new Error('The private catalog chunk is not base64 text.');
  return Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
}
