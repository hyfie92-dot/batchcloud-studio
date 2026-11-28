import { probeMpegTsBlob } from './tsProbe';

export const IDB_MEDIA_PREFIX = 'idb-media://';
const DB_NAME = 'vidcloud_study_media_v1';
const DB_VERSION = 2;
const LEGACY_STORE_NAME = 'mediaFiles';
const META_STORE_NAME = 'mediaMeta';
const CHUNKS_STORE_NAME = 'mediaChunks';
const HANDLES_STORE_NAME = 'mediaHandles';

// 8 MB chunks stay well below Chromium's ~128 MB per-IDB-record IPC limit
const CHUNK_SIZE_BYTES = 8 * 1024 * 1024;

interface LegacyStoredMediaRecord {
  id: string;
  blob: Blob;
  name: string;
  type: string;
  size: number;
  savedAt: string;
}

interface StoredMediaMetaRecord {
  id: string;
  name: string;
  type: string;
  size: number;
  chunkCount: number;
  savedAt: string;
}

interface StoredMediaChunkRecord {
  key: string;
  mediaId: string;
  chunkIndex: number;
  data: ArrayBuffer;
}

export interface FileSystemFileHandleLike {
  name?: string;
  getFile: () => Promise<File>;
  queryPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<string>;
  requestPermission?: (desc?: { mode?: 'read' | 'readwrite' }) => Promise<string>;
}

interface StoredMediaHandleRecord {
  id: string;
  handle: FileSystemFileHandleLike;
  name: string;
  savedAt: string;
}

export interface ResolvedMediaEntry {
  blob: Blob;
  objectUrl: string;
  fileName: string;
  needsPermission?: boolean;
  handle?: FileSystemFileHandleLike;
}

export interface SaveMediaResult {
  url: string;
  persisted: boolean;
  reason?: string;
}

const runtimeEntryCache = new Map<string, ResolvedMediaEntry>();

export function isIdbMediaUrl(url: string): boolean {
  return url.startsWith(IDB_MEDIA_PREFIX);
}

export function extractIdbMediaId(url: string): string {
  return url.slice(IDB_MEDIA_PREFIX.length);
}

async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const already = await navigator.storage.persisted?.();
      if (!already) {
        await navigator.storage.persist();
      }
    }
  } catch {
    // Best-effort only
  }
}

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
          db.createObjectStore(LEGACY_STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(META_STORE_NAME)) {
          db.createObjectStore(META_STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(CHUNKS_STORE_NAME)) {
          const chunkStore = db.createObjectStore(CHUNKS_STORE_NAME, { keyPath: 'key' });
          chunkStore.createIndex('by_mediaId', 'mediaId', { unique: false });
        }
        if (!db.objectStoreNames.contains(HANDLES_STORE_NAME)) {
          db.createObjectStore(HANDLES_STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function putIdbRecord<T>(
  db: IDBDatabase,
  storeName: string,
  record: T
): Promise<{ ok: boolean; errorName?: string }> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(record);
      tx.oncomplete = () => resolve({ ok: true });
      tx.onerror = () =>
        resolve({ ok: false, errorName: tx.error?.name || 'TransactionError' });
      tx.onabort = () =>
        resolve({ ok: false, errorName: tx.error?.name || 'AbortError' });
    } catch (err) {
      resolve({
        ok: false,
        errorName: err instanceof Error ? err.name : 'UnknownError',
      });
    }
  });
}

function getIdbRecord<T>(
  db: IDBDatabase,
  storeName: string,
  key: IDBValidKey
): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      if (!db.objectStoreNames.contains(storeName)) {
        resolve(null);
        return;
      }
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function deleteChunksForId(db: IDBDatabase, mediaId: string): Promise<void> {
  await new Promise<void>((resolve) => {
    try {
      if (!db.objectStoreNames.contains(CHUNKS_STORE_NAME)) {
        resolve();
        return;
      }
      const tx = db.transaction(CHUNKS_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CHUNKS_STORE_NAME);
      const index = store.index('by_mediaId');
      const req = index.openCursor(IDBKeyRange.only(mediaId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveMediaFileDetailed(
  file: Blob,
  explicitName?: string,
  optionalHandle?: FileSystemFileHandleLike | null
): Promise<SaveMediaResult> {
  const id = `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fileName =
    explicitName || (file instanceof File ? file.name : 'lecture-video.mp4');
  const mimeType = file.type || (fileName.endsWith('.ts') ? 'video/mp2t' : 'video/mp4');

  const db = await openMediaDb();
  if (!db) {
    const fallbackUrl = URL.createObjectURL(file);
    return { url: fallbackUrl, persisted: false, reason: 'IndexedDB unavailable' };
  }

  await requestPersistentStorage();

  // Read file into 8 MB ArrayBuffer chunks so:
  // 1. We never store a volatile OS-backed File handle that breaks on reload
  // 2. Large lecture videos (200 MB - 2 GB+) never exceed Chromium's single-record IDB IPC limit
  const totalSize = file.size;
  const chunkCount = Math.max(1, Math.ceil(totalSize / CHUNK_SIZE_BYTES));
  const assembledBuffers: ArrayBuffer[] = [];

  for (let idx = 0; idx < chunkCount; idx++) {
    const start = idx * CHUNK_SIZE_BYTES;
    const end = Math.min(totalSize, start + CHUNK_SIZE_BYTES);
    let buffer: ArrayBuffer;
    try {
      buffer = await file.slice(start, end).arrayBuffer();
    } catch {
      await deleteChunksForId(db, id);
      const fallbackUrl = URL.createObjectURL(file);
      return { url: fallbackUrl, persisted: false, reason: 'Failed reading file bytes' };
    }

    const res = await putIdbRecord<StoredMediaChunkRecord>(db, CHUNKS_STORE_NAME, {
      key: `${id}:${idx}`,
      mediaId: id,
      chunkIndex: idx,
      data: buffer,
    });

    if (!res.ok) {
      await deleteChunksForId(db, id);

      // If browser storage quota was exceeded and we have a FileSystemFileHandle, persist the handle
      if (optionalHandle) {
        const handleRes = await putIdbRecord<StoredMediaHandleRecord>(
          db,
          HANDLES_STORE_NAME,
          {
            id,
            handle: optionalHandle,
            name: fileName,
            savedAt: new Date().toISOString(),
          }
        );
        if (handleRes.ok) {
          const objectUrl = URL.createObjectURL(file);
          const uri = `${IDB_MEDIA_PREFIX}${id}`;
          runtimeEntryCache.set(id, {
            blob: file,
            objectUrl,
            fileName,
            handle: optionalHandle,
          });
          return { url: uri, persisted: true };
        }
      }

      const fallbackUrl = URL.createObjectURL(file);
      return {
        url: fallbackUrl,
        persisted: false,
        reason: res.errorName || 'Storage quota exceeded',
      };
    }

    assembledBuffers.push(buffer);
  }

  const metaRes = await putIdbRecord<StoredMediaMetaRecord>(db, META_STORE_NAME, {
    id,
    name: fileName,
    type: mimeType,
    size: totalSize,
    chunkCount,
    savedAt: new Date().toISOString(),
  });

  if (!metaRes.ok) {
    await deleteChunksForId(db, id);
    const fallbackUrl = URL.createObjectURL(file);
    return {
      url: fallbackUrl,
      persisted: false,
      reason: metaRes.errorName || 'Failed saving metadata',
    };
  }

  // Optionally also keep handle if available
  if (optionalHandle) {
    void putIdbRecord<StoredMediaHandleRecord>(db, HANDLES_STORE_NAME, {
      id,
      handle: optionalHandle,
      name: fileName,
      savedAt: new Date().toISOString(),
    });
  }

  const storedBlob = new Blob(assembledBuffers, { type: mimeType });
  const objectUrl = URL.createObjectURL(storedBlob);
  const uri = `${IDB_MEDIA_PREFIX}${id}`;
  runtimeEntryCache.set(id, {
    blob: storedBlob,
    objectUrl,
    fileName,
  });

  return { url: uri, persisted: true };
}

export async function saveMediaFile(
  file: Blob,
  explicitName?: string
): Promise<string> {
  const result = await saveMediaFileDetailed(file, explicitName);
  return result.url;
}

export async function resolveMediaEntry(
  streamUrl: string
): Promise<ResolvedMediaEntry | null> {
  if (!isIdbMediaUrl(streamUrl)) return null;
  const id = extractIdbMediaId(streamUrl);
  const cached = runtimeEntryCache.get(id);
  if (cached && cached.blob.size >= 0 && cached.objectUrl) {
    return cached;
  }

  const db = await openMediaDb();
  if (!db) return null;

  // 1. Check v2 chunked storage first
  const meta = await getIdbRecord<StoredMediaMetaRecord>(db, META_STORE_NAME, id);
  if (meta && meta.chunkCount > 0) {
    const buffers: ArrayBuffer[] = [];
    let allPresent = true;
    for (let idx = 0; idx < meta.chunkCount; idx++) {
      const chunkRec = await getIdbRecord<StoredMediaChunkRecord>(
        db,
        CHUNKS_STORE_NAME,
        `${id}:${idx}`
      );
      if (!chunkRec || !chunkRec.data) {
        allPresent = false;
        break;
      }
      buffers.push(chunkRec.data);
    }

    if (allPresent) {
      const blob = new Blob(buffers, { type: meta.type || 'video/mp4' });
      const entry: ResolvedMediaEntry = {
        blob,
        objectUrl: URL.createObjectURL(blob),
        fileName: meta.name,
      };
      runtimeEntryCache.set(id, entry);
      return entry;
    }
  }

  // 2. Check v1 legacy single-blob store
  const legacyRecord = await getIdbRecord<LegacyStoredMediaRecord>(
    db,
    LEGACY_STORE_NAME,
    id
  );
  if (legacyRecord && legacyRecord.blob) {
    try {
      // Verify the legacy blob is actually readable (not a revoked OS File handle)
      await legacyRecord.blob.slice(0, Math.min(64, legacyRecord.blob.size)).arrayBuffer();
      const entry: ResolvedMediaEntry = {
        blob: legacyRecord.blob,
        objectUrl: URL.createObjectURL(legacyRecord.blob),
        fileName: legacyRecord.name,
      };
      runtimeEntryCache.set(id, entry);
      return entry;
    } catch {
      // Fall through to handle check if legacy File handle expired
    }
  }

  // 3. Check stored FileSystemFileHandle fallback (for oversized files)
  const handleRecord = await getIdbRecord<StoredMediaHandleRecord>(
    db,
    HANDLES_STORE_NAME,
    id
  );
  if (handleRecord && handleRecord.handle) {
    try {
      const perm = await handleRecord.handle.queryPermission?.({ mode: 'read' });
      if (perm === 'granted') {
        const file = await handleRecord.handle.getFile();
        const entry: ResolvedMediaEntry = {
          blob: file,
          objectUrl: URL.createObjectURL(file),
          fileName: handleRecord.name || file.name,
          handle: handleRecord.handle,
        };
        runtimeEntryCache.set(id, entry);
        return entry;
      }
      return {
        blob: new Blob([]),
        objectUrl: '',
        fileName: handleRecord.name,
        needsPermission: true,
        handle: handleRecord.handle,
      };
    } catch {
      return null;
    }
  }

  return null;
}

export async function requestHandlePermissionEntry(
  streamUrl: string,
  handle: FileSystemFileHandleLike
): Promise<ResolvedMediaEntry | null> {
  if (!isIdbMediaUrl(streamUrl)) return null;
  const id = extractIdbMediaId(streamUrl);
  try {
    const status = await handle.requestPermission?.({ mode: 'read' });
    if (status && status !== 'granted') return null;
    const file = await handle.getFile();
    const entry: ResolvedMediaEntry = {
      blob: file,
      objectUrl: URL.createObjectURL(file),
      fileName: file.name,
      handle,
    };
    runtimeEntryCache.set(id, entry);
    return entry;
  } catch {
    return null;
  }
}

export async function deleteMediaByUrls(urls: string[]): Promise<void> {
  const ids = urls.filter(isIdbMediaUrl).map(extractIdbMediaId);
  if (ids.length === 0) return;

  for (const id of ids) {
    const cached = runtimeEntryCache.get(id);
    if (cached) {
      if (cached.objectUrl) URL.revokeObjectURL(cached.objectUrl);
      runtimeEntryCache.delete(id);
    }
  }

  const db = await openMediaDb();
  if (!db) return;

  for (const id of ids) {
    await deleteChunksForId(db, id);
  }

  await new Promise<void>((resolve) => {
    try {
      const stores = [META_STORE_NAME, LEGACY_STORE_NAME, HANDLES_STORE_NAME].filter((s) =>
        db.objectStoreNames.contains(s)
      );
      if (stores.length === 0) {
        resolve();
        return;
      }
      const tx = db.transaction(stores, 'readwrite');
      for (const s of stores) {
        const store = tx.objectStore(s);
        for (const id of ids) {
          store.delete(id);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllStoredMedia(): Promise<void> {
  for (const entry of runtimeEntryCache.values()) {
    if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);
  }
  runtimeEntryCache.clear();

  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const stores = [
        META_STORE_NAME,
        CHUNKS_STORE_NAME,
        LEGACY_STORE_NAME,
        HANDLES_STORE_NAME,
      ].filter((s) => db.objectStoreNames.contains(s));
      if (stores.length === 0) {
        resolve();
        return;
      }
      const tx = db.transaction(stores, 'readwrite');
      for (const s of stores) {
        tx.objectStore(s).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function probeVideoFileDuration(
  file: Blob,
  fileName?: string
): Promise<number> {
  const name = fileName || (file instanceof File ? file.name : '');
  if (/\.ts$/i.test(name)) {
    const res = await probeMpegTsBlob(file);
    if (res && Number.isFinite(res.durationSec) && res.durationSec > 0) {
      return Math.round(res.durationSec);
    }
    return 0;
  }

  return await new Promise<number>((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let settled = false;

    const finish = (sec: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(sec);
    };

    const timer = window.setTimeout(() => finish(0), 3000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const dur =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.round(video.duration)
          : 0;
      finish(dur);
    };
    video.onerror = () => finish(0);
    video.src = url;
  });
}
