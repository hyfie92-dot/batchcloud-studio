export interface DroppedVideoFile {
  file: File;
  title: string;
  relativePath: string;
  subjectName: string;
  chapterTitle: string;
}

export interface DroppedMediaScanResult {
  videoFiles: DroppedVideoFile[];
  textFiles: File[];
  rootFolderName?: string;
  hasFolders: boolean;
}

interface FsEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: FsEntryLike[]) => void,
      error?: (err: unknown) => void
    ) => void;
  };
}

const VIDEO_EXT_RE = /\.(ts|mp4|m4v|webm|mkv|mov|ogv|ogg|avi|m3u8)$/i;
const TEXT_PLAYLIST_EXT_RE = /\.(txt|csv|m3u)$/i;

export function isSupportedVideoFile(file: File): boolean {
  return VIDEO_EXT_RE.test(file.name) || file.type.startsWith('video/');
}

export function isSupportedTextPlaylistFile(file: File): boolean {
  return TEXT_PLAYLIST_EXT_RE.test(file.name);
}

export function cleanMediaTitle(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function readAllDirectoryEntries(entry: FsEntryLike): Promise<FsEntryLike[]> {
  return new Promise((resolve) => {
    if (!entry.createReader) {
      resolve([]);
      return;
    }
    const reader = entry.createReader();
    const collected: FsEntryLike[] = [];

    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (!batch || batch.length === 0) {
            resolve(collected);
            return;
          }
          collected.push(...batch);
          readBatch();
        },
        () => resolve(collected)
      );
    };

    readBatch();
  });
}

function readEntryFile(entry: FsEntryLike): Promise<File | null> {
  return new Promise((resolve) => {
    if (!entry.file) {
      resolve(null);
      return;
    }
    entry.file(
      (file) => resolve(file),
      () => resolve(null)
    );
  });
}

async function traverseEntry(
  entry: FsEntryLike,
  parentSegments: string[],
  out: Array<{ file: File; pathSegments: string[] }>
): Promise<void> {
  if (entry.isFile) {
    const file = await readEntryFile(entry);
    if (file) {
      out.push({ file, pathSegments: [...parentSegments, file.name] });
    }
    return;
  }
  if (entry.isDirectory) {
    const children = await readAllDirectoryEntries(entry);
    children.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    const nextSegments = [...parentSegments, entry.name];
    for (const child of children) {
      await traverseEntry(child, nextSegments, out);
    }
  }
}

export interface CapturedDropPayload {
  entries: FsEntryLike[];
  fallbackFiles: File[];
}

export function captureDropPayloadSync(dataTransfer: DataTransfer): CapturedDropPayload {
  const entries: FsEntryLike[] = [];
  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (let i = 0; i < dataTransfer.items.length; i++) {
      const item = dataTransfer.items[i] as DataTransferItem & {
        webkitGetAsEntry?: () => FsEntryLike | null;
      };
      const entry = item.webkitGetAsEntry?.();
      if (entry) {
        entries.push(entry);
      }
    }
  }
  const fallbackFiles = Array.from(dataTransfer.files || []);
  return { entries, fallbackFiles };
}

function deriveSubjectAndChapter(
  pathSegments: string[],
  hasTopDirectory: boolean
): { subjectName: string; chapterTitle: string } {
  // pathSegments includes the file name as the final segment
  const folderSegments = pathSegments.slice(0, -1);
  if (folderSegments.length === 0) {
    return { subjectName: 'General', chapterTitle: 'Uploaded Lectures' };
  }
  if (folderSegments.length === 1) {
    return {
      subjectName: 'General',
      chapterTitle: folderSegments[0],
    };
  }
  if (hasTopDirectory && folderSegments.length >= 3) {
    // e.g., [BatchRoot, Subject, Chapter, ...file]
    return {
      subjectName: folderSegments[1],
      chapterTitle: folderSegments.slice(2).join(' / '),
    };
  }
  // e.g., [Subject, Chapter, file] or [Root, Chapter, file]
  if (hasTopDirectory && folderSegments.length === 2) {
    return {
      subjectName: 'General',
      chapterTitle: folderSegments[1],
    };
  }
  return {
    subjectName: folderSegments[0],
    chapterTitle: folderSegments.slice(1).join(' / '),
  };
}

export async function scanCapturedDropPayload(
  payload: CapturedDropPayload
): Promise<DroppedMediaScanResult> {
  const rawItems: Array<{ file: File; pathSegments: string[] }> = [];
  let hasFolders = false;
  let rootFolderName: string | undefined;

  if (payload.entries.length > 0) {
    const dirs = payload.entries.filter((e) => e.isDirectory);
    if (dirs.length > 0) {
      hasFolders = true;
      if (dirs.length === 1 && payload.entries.length === 1) {
        rootFolderName = dirs[0].name;
      }
    }
    const sortedTop = [...payload.entries].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    for (const entry of sortedTop) {
      await traverseEntry(entry, [], rawItems);
    }
  }

  // Fallback for browsers or synthetic drops without webkitGetAsEntry
  if (rawItems.length === 0 && payload.fallbackFiles.length > 0) {
    const sorted = [...payload.fallbackFiles].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    for (const file of sorted) {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
      const segments = rel ? rel.split('/').filter(Boolean) : [file.name];
      if (segments.length > 1) {
        hasFolders = true;
        if (!rootFolderName) rootFolderName = segments[0];
      }
      rawItems.push({ file, pathSegments: segments });
    }
  }

  return buildScanResult(rawItems, hasFolders, rootFolderName);
}

export function scanFileListWithPaths(fileList: FileList | File[]): DroppedMediaScanResult {
  const files = Array.from(fileList).sort((a, b) => {
    const aPath = (a as File & { webkitRelativePath?: string }).webkitRelativePath || a.name;
    const bPath = (b as File & { webkitRelativePath?: string }).webkitRelativePath || b.name;
    return aPath.localeCompare(bPath, undefined, { numeric: true, sensitivity: 'base' });
  });

  let hasFolders = false;
  let rootFolderName: string | undefined;
  const rawItems = files.map((file) => {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    const segments = rel ? rel.split('/').filter(Boolean) : [file.name];
    if (segments.length > 1) {
      hasFolders = true;
      if (!rootFolderName) rootFolderName = segments[0];
    }
    return { file, pathSegments: segments };
  });

  return buildScanResult(rawItems, hasFolders, rootFolderName);
}

function buildScanResult(
  rawItems: Array<{ file: File; pathSegments: string[] }>,
  hasFolders: boolean,
  rootFolderName?: string
): DroppedMediaScanResult {
  const videoFiles: DroppedVideoFile[] = [];
  const textFiles: File[] = [];

  for (const { file, pathSegments } of rawItems) {
    if (isSupportedVideoFile(file)) {
      const { subjectName, chapterTitle } = deriveSubjectAndChapter(
        pathSegments,
        Boolean(rootFolderName)
      );
      videoFiles.push({
        file,
        title: cleanMediaTitle(file.name) || file.name,
        relativePath: pathSegments.join('/'),
        subjectName,
        chapterTitle,
      });
    } else if (isSupportedTextPlaylistFile(file)) {
      textFiles.push(file);
    }
  }

  return {
    videoFiles,
    textFiles,
    rootFolderName,
    hasFolders,
  };
}
