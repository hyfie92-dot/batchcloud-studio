import { ParsedPreviewItem } from '../types/batch';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'si',
]);

export function normalizeUrl(
  rawUrl: string,
  stripTracking = true
): {
  valid: boolean;
  normalized: string;
  domain: string;
  error?: string;
} {
  let candidate = rawUrl.trim().replace(/^<|>$/g, '').replace(/^["'`]|["'`]$/g, '');
  if (!candidate) {
    return { valid: false, normalized: '', domain: '', error: 'Empty URL' };
  }

  // Support local / relative media paths, IndexedDB media URLs, and blob URLs directly
  if (candidate.startsWith('blob:') || candidate.startsWith('idb-media://')) {
    return { valid: true, normalized: candidate, domain: 'local-file' };
  }
  if (candidate.startsWith('/') && !candidate.startsWith('//')) {
    const cleanPath = candidate.replace(/\s+/g, '%20');
    return { valid: true, normalized: cleanPath, domain: 'local-path' };
  }

  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    if (
      /^localhost(:\d+)?(\/.*)?$/i.test(candidate) ||
      /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(candidate)
    ) {
      candidate = `http://${candidate}`;
    } else if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(:\d+)?(\/.*)?$/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return {
        valid: false,
        normalized: candidate,
        domain: '',
        error: 'Missing valid domain or scheme',
      };
    }
  }

  try {
    const url = new URL(candidate);
    if (!['http:', 'https:', 'file:', 'rtmp:', 'rtsp:'].includes(url.protocol)) {
      return {
        valid: false,
        normalized: candidate,
        domain: url.hostname,
        error: `Unsupported protocol (${url.protocol})`,
      };
    }

    if (url.protocol === 'file:') {
      return {
        valid: true,
        normalized: url.toString(),
        domain: 'local-file',
      };
    }

    url.hostname = url.hostname.toLowerCase();
    if (stripTracking) {
      const keys = Array.from(url.searchParams.keys());
      for (const k of keys) {
        if (TRACKING_PARAMS.has(k.toLowerCase())) {
          url.searchParams.delete(k);
        }
      }
    }
    url.hash = '';
    const normalized = url.toString().replace(/\/$/, '');
    return {
      valid: true,
      normalized,
      domain: url.hostname.replace(/^www\./, '') || 'localhost',
    };
  } catch {
    return {
      valid: false,
      normalized: candidate,
      domain: '',
      error: 'Malformed URL syntax',
    };
  }
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function deriveTitleFromUrl(url: string, fallbackIndex: number): string {
  try {
    const parsed = url.startsWith('/') ? new URL(`https://local${url}`) : new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1] || parsed.hostname;
    const clean = decodeURIComponent(last)
      .replace(/\.[a-zA-Z0-9]{2,5}$/, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (clean.length >= 3) {
      return clean.replace(/\b\w/g, (c) => c.toUpperCase());
    }
  } catch {
    // ignore
  }
  return `Lecture ${String(fallbackIndex).padStart(2, '0')}`;
}

export function createLocalStageUrl(title: string, index: number): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `lecture-${index}`;
  return `https://cdn.vidcloud-study.local/lectures/${String(index).padStart(2, '0')}-${slug}.m3u8`;
}

export function parseBulkInput(
  rawText: string,
  options: {
    stripTrackingParams: boolean;
    existingNormalizedUrls: Set<string>;
    startingIndex?: number;
    allowTitleOnly?: boolean;
  }
): ParsedPreviewItem[] {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const seenInInput = new Set<string>();
  const results: ParsedPreviewItem[] = [];
  let runningIdx = options.startingIndex ?? 1;
  let pendingExtInfTitle = '';

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    // Capture #EXTINF title metadata for the next stream URL line
    if (line.startsWith('#EXTINF')) {
      const commaIdx = line.indexOf(',');
      if (commaIdx !== -1) {
        pendingExtInfTitle = line.slice(commaIdx + 1).trim();
      }
      continue;
    }

    // Skip M3U headers and comment lines
    if (line.startsWith('#EXT') || line.startsWith('# ')) {
      continue;
    }

    if (
      i === 0 &&
      /^(index|id|#|title|name|url|link)[,;\t]/i.test(line) &&
      !/https?:\/\//i.test(line)
    ) {
      continue;
    }

    let extractedIndex: number | null = null;
    let extractedTitle = '';
    let extractedUrl = '';

    const mdMatch = line.match(/^(?:(\d+)[.)\s-]+)?\[([^\]]+)\]\(([^)]+)\)/);
    if (mdMatch) {
      if (mdMatch[1]) extractedIndex = parseInt(mdMatch[1], 10);
      extractedTitle = mdMatch[2].trim();
      extractedUrl = mdMatch[3].trim();
    } else if (line.includes(',') || line.includes('\t') || line.includes(' | ')) {
      const sep = line.includes('\t') ? '\t' : line.includes(' | ') ? ' | ' : ',';
      const parts = line
        .split(sep)
        .map((p) => p.trim().replace(/^["']|["']$/g, ''));
      const urlPartIdx = parts.findIndex((p) =>
        /^(https?|blob|file|rtmp|rtsp):\/\/|^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)|^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\/|^\/[^/]/i.test(
          p
        )
      );
      if (urlPartIdx !== -1) {
        extractedUrl = parts[urlPartIdx];
        const otherParts = parts.filter((_, idx) => idx !== urlPartIdx);
        for (const p of otherParts) {
          if (/^\d{1,4}$/.test(p) && extractedIndex === null) {
            extractedIndex = parseInt(p, 10);
          } else if (p && !extractedTitle) {
            extractedTitle = p;
          }
        }
      }
    }

    if (!extractedUrl) {
      const urlRegex =
        /((?:https?|blob|file|rtmp|rtsp):\/\/[^\s"'`<>]+|(?:localhost|\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?\/[^\s"'`<>]*|(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}\/[^\s"'`<>]*)/i;
      const urlMatch = line.match(urlRegex);
      if (urlMatch) {
        extractedUrl = urlMatch[1].replace(/[),.;"']+$/, '');
        const prefix = line.slice(0, urlMatch.index).trim();
        const suffix = line.slice((urlMatch.index ?? 0) + urlMatch[0].length).trim();
        const combinedMeta = (prefix || suffix).replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/g, '');
        const numLead = combinedMeta.match(/^#?(\d{1,4})[.):\s-]+(.*)$/);
        if (numLead) {
          extractedIndex = parseInt(numLead[1], 10);
          extractedTitle = numLead[2].trim();
        } else {
          extractedTitle = combinedMeta;
        }
      } else if (line.startsWith('/') && !line.includes(' ')) {
        extractedUrl = line;
      } else {
        extractedUrl = line;
      }
    }

    if (!extractedTitle && pendingExtInfTitle) {
      extractedTitle = pendingExtInfTitle;
    }
    pendingExtInfTitle = '';

    const indexToUse = extractedIndex ?? runningIdx;
    runningIdx = Math.max(runningIdx + 1, indexToUse + 1);

    let norm = normalizeUrl(extractedUrl, options.stripTrackingParams);

    // If the line is plain text (a lecture title without a URL) and title-only mode is enabled
    const looksLikeDomainOrUrl =
      /^(https?|blob|file|rtmp|rtsp):\/\//i.test(extractedUrl) ||
      /^www\./i.test(extractedUrl) ||
      /^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(\/|$)/.test(extractedUrl);

    if (!norm.valid && options.allowTitleOnly && !looksLikeDomainOrUrl) {
      const numLead = line.match(/^#?(\d{1,4})[.):\s-]+(.*)$/);
      const titleCandidate = (numLead ? numLead[2] : line).trim();
      const idxCandidate = numLead ? parseInt(numLead[1], 10) : indexToUse;
      if (titleCandidate.length >= 2) {
        extractedTitle = titleCandidate;
        norm = {
          valid: true,
          normalized: createLocalStageUrl(titleCandidate, idxCandidate),
          domain: 'study-stage',
        };
      }
    }

    const isDupInput = norm.valid && seenInInput.has(norm.normalized);
    const isDupTarget = norm.valid && options.existingNormalizedUrls.has(norm.normalized);
    if (norm.valid) seenInInput.add(norm.normalized);

    const h = deterministicHash(norm.normalized || extractedUrl);
    const estimatedDurationSec = 1800 + (h % 3200);
    const finalTitle =
      extractedTitle.replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/g, '') ||
      (norm.valid
        ? deriveTitleFromUrl(norm.normalized, indexToUse)
        : `Unparsed Entry ${indexToUse}`);

    results.push({
      tempId: `parsed-${i}-${Math.random().toString(36).slice(2, 7)}`,
      index: indexToUse,
      title: finalTitle,
      rawInput: line,
      sourceUrl: extractedUrl,
      normalizedUrl: norm.normalized,
      domain: norm.domain || 'invalid',
      estimatedDurationSec,
      isValid: norm.valid,
      isDuplicateInInput: isDupInput,
      isDuplicateInTarget: isDupTarget,
      selected: norm.valid && !isDupInput && !isDupTarget,
      errorReason: norm.error,
    });
  }

  return results;
}
