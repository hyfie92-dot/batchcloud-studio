export interface TsProbeResult {
  durationSec: number;
  firstPtsSec: number;
  lastPtsSec: number;
  totalBytes: number;
  stride: 188 | 192;
  syncOffset: number;
  patPacket: Uint8Array | null;
  pmtPacket: Uint8Array | null;
}

const PTS_CLOCK = 90000;
const PTS_MAX_TICKS = 8589934592; // 2^33
const PTS_WRAP_SEC = PTS_MAX_TICKS / PTS_CLOCK; // ~95443.717s
const PROBE_CHUNK_BYTES = 524288; // 512 KB
const SEEK_SCAN_BYTES = 262144; // 256 KB

function detectStrideAndSync(bytes: Uint8Array): { stride: 188 | 192; syncOffset: number } | null {
  const limit = Math.min(bytes.length, 4096);
  for (const stride of [188, 192] as const) {
    for (let i = 0; i < limit - stride * 3; i++) {
      if (
        bytes[i] === 0x47 &&
        bytes[i + stride] === 0x47 &&
        bytes[i + stride * 2] === 0x47 &&
        bytes[i + stride * 3] === 0x47
      ) {
        return { stride, syncOffset: i };
      }
    }
  }
  return null;
}

function findNextSyncInBuffer(bytes: Uint8Array, stride: 188 | 192): number {
  const limit = Math.min(bytes.length, stride * 4);
  for (let i = 0; i < limit - stride * 2; i++) {
    if (
      bytes[i] === 0x47 &&
      bytes[i + stride] === 0x47 &&
      bytes[i + stride * 2] === 0x47
    ) {
      return i;
    }
  }
  return -1;
}

function readPcrSec(bytes: Uint8Array, packetStart: number): number | null {
  const afc = (bytes[packetStart + 3] >> 4) & 0x03;
  if (afc !== 2 && afc !== 3) return null;
  const afLen = bytes[packetStart + 4];
  if (afLen < 7 || packetStart + 11 >= bytes.length) return null;
  if ((bytes[packetStart + 5] & 0x10) === 0) return null;
  const ticks =
    bytes[packetStart + 6] * 33554432 +
    bytes[packetStart + 7] * 131072 +
    bytes[packetStart + 8] * 512 +
    bytes[packetStart + 9] * 2 +
    ((bytes[packetStart + 10] & 0x80) >> 7);
  return ticks / PTS_CLOCK;
}

function readPesPtsSec(bytes: Uint8Array, packetStart: number): { ptsSec: number; isVideo: boolean } | null {
  const pusi = (bytes[packetStart + 1] & 0x40) !== 0;
  if (!pusi) return null;
  const afc = (bytes[packetStart + 3] >> 4) & 0x03;
  if (afc !== 1 && afc !== 3) return null;

  let payloadOffset = packetStart + 4;
  if (afc === 3) {
    const afLen = bytes[packetStart + 4];
    payloadOffset = packetStart + 5 + afLen;
  }
  if (payloadOffset + 14 > packetStart + 188) return null;
  if (
    bytes[payloadOffset] !== 0x00 ||
    bytes[payloadOffset + 1] !== 0x00 ||
    bytes[payloadOffset + 2] !== 0x01
  ) {
    return null;
  }
  const streamId = bytes[payloadOffset + 3];
  const isVideo = streamId >= 0xe0 && streamId <= 0xef;
  const isAudio = streamId >= 0xc0 && streamId <= 0xdf;
  if (!isVideo && !isAudio) return null;

  const ptsDtsFlags = (bytes[payloadOffset + 7] >> 6) & 0x03;
  if ((ptsDtsFlags & 0x02) === 0) return null;

  const q = payloadOffset + 9;
  const ticks =
    (bytes[q] & 0x0e) * 536870912 +
    bytes[q + 1] * 4194304 +
    (bytes[q + 2] & 0xfe) * 16384 +
    bytes[q + 3] * 128 +
    ((bytes[q + 4] & 0xfe) >> 1);
  return { ptsSec: ticks / PTS_CLOCK, isVideo };
}

function parsePatPmtPid(bytes: Uint8Array, packetStart: number): number | null {
  const pusi = (bytes[packetStart + 1] & 0x40) !== 0;
  if (!pusi) return null;
  const afc = (bytes[packetStart + 3] >> 4) & 0x03;
  if (afc !== 1 && afc !== 3) return null;

  let payloadOffset = packetStart + 4;
  if (afc === 3) {
    payloadOffset = packetStart + 5 + bytes[packetStart + 4];
  }
  if (payloadOffset + 12 >= packetStart + 188) return null;

  const pointerField = bytes[payloadOffset];
  const tableOffset = payloadOffset + 1 + pointerField;
  if (tableOffset + 12 > packetStart + 188) return null;
  if (bytes[tableOffset] !== 0x00) return null;

  const sectionLength = ((bytes[tableOffset + 1] & 0x0f) << 8) | bytes[tableOffset + 2];
  const end = Math.min(packetStart + 188, tableOffset + 3 + sectionLength - 4);
  for (let i = tableOffset + 8; i + 4 <= end; i += 4) {
    const progNum = (bytes[i] << 8) | bytes[i + 1];
    if (progNum !== 0) {
      return ((bytes[i + 2] & 0x1f) << 8) | bytes[i + 3];
    }
  }
  return null;
}

function scanChunkTimestamps(
  bytes: Uint8Array,
  stride: 188 | 192,
  startOffset: number
): {
  firstPtsSec: number | null;
  lastPtsSec: number | null;
  patPacket: Uint8Array | null;
  pmtPacket: Uint8Array | null;
  firstVideoPacketOffset: number | null;
} {
  let firstPtsSec: number | null = null;
  let lastPtsSec: number | null = null;
  let patPacket: Uint8Array | null = null;
  let pmtPacket: Uint8Array | null = null;
  let pmtPid: number | null = null;
  let firstVideoPacketOffset: number | null = null;

  for (let pos = startOffset; pos + 188 <= bytes.length; pos += stride) {
    if (bytes[pos] !== 0x47) continue;
    const pid = ((bytes[pos + 1] & 0x1f) << 8) | bytes[pos + 2];

    if (pid === 0x0000 && !patPacket) {
      const parsedPmt = parsePatPmtPid(bytes, pos);
      if (parsedPmt !== null) {
        pmtPid = parsedPmt;
        const packetStart = stride === 192 && pos >= 4 ? pos - 4 : pos;
        patPacket = bytes.slice(packetStart, packetStart + stride);
      }
    } else if (pmtPid !== null && pid === pmtPid && !pmtPacket) {
      const pusi = (bytes[pos + 1] & 0x40) !== 0;
      if (pusi) {
        const packetStart = stride === 192 && pos >= 4 ? pos - 4 : pos;
        pmtPacket = bytes.slice(packetStart, packetStart + stride);
      }
    }

    const pes = readPesPtsSec(bytes, pos);
    if (pes !== null) {
      if (firstPtsSec === null) firstPtsSec = pes.ptsSec;
      lastPtsSec = pes.ptsSec;
      if (pes.isVideo && firstVideoPacketOffset === null) {
        firstVideoPacketOffset = stride === 192 && pos >= 4 ? pos - 4 : pos;
      }
      continue;
    }

    const pcr = readPcrSec(bytes, pos);
    if (pcr !== null) {
      if (firstPtsSec === null) firstPtsSec = pcr;
      lastPtsSec = pcr;
    }
  }

  return { firstPtsSec, lastPtsSec, patPacket, pmtPacket, firstVideoPacketOffset };
}

function unwrapPtsDelta(firstSec: number, laterSec: number): number {
  let diff = laterSec - firstSec;
  if (diff < -PTS_WRAP_SEC / 2) {
    diff += PTS_WRAP_SEC;
  }
  return Math.max(0, diff);
}

export async function probeMpegTsBlob(blob: Blob): Promise<TsProbeResult | null> {
  if (blob.size < 188 * 4) return null;

  const headSize = Math.min(blob.size, PROBE_CHUNK_BYTES);
  const headBuf = new Uint8Array(await blob.slice(0, headSize).arrayBuffer());
  const detected = detectStrideAndSync(headBuf);
  if (!detected) return null;

  const { stride, syncOffset } = detected;
  const headScan = scanChunkTimestamps(headBuf, stride, syncOffset);
  if (headScan.firstPtsSec === null) return null;

  let lastPtsSec = headScan.lastPtsSec ?? headScan.firstPtsSec;
  if (blob.size > headSize) {
    const tailStart = Math.max(0, blob.size - PROBE_CHUNK_BYTES);
    const tailBuf = new Uint8Array(await blob.slice(tailStart, blob.size).arrayBuffer());
    const tailSync = findNextSyncInBuffer(tailBuf, stride);
    if (tailSync >= 0) {
      const tailScan = scanChunkTimestamps(tailBuf, stride, tailSync);
      if (tailScan.lastPtsSec !== null) {
        lastPtsSec = tailScan.lastPtsSec;
      }
    }
  }

  const durationSec = unwrapPtsDelta(headScan.firstPtsSec, lastPtsSec);
  if (!Number.isFinite(durationSec) || durationSec <= 0) return null;

  return {
    durationSec,
    firstPtsSec: headScan.firstPtsSec,
    lastPtsSec,
    totalBytes: blob.size,
    stride,
    syncOffset,
    patPacket: headScan.patPacket,
    pmtPacket: headScan.pmtPacket,
  };
}

export async function probeMpegTsUrl(url: string): Promise<TsProbeResult | null> {
  if (url.startsWith('blob:')) {
    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      return await probeMpegTsBlob(blob);
    } catch {
      return null;
    }
  }

  try {
    const headResp = await fetch(url, {
      headers: { Range: `bytes=0-${PROBE_CHUNK_BYTES - 1}` },
    });
    if (!headResp.ok) return null;

    const contentRange = headResp.headers.get('content-range') || '';
    const match = contentRange.match(/\/(\d+)$/);
    const totalBytes = match ? Number(match[1]) : 0;
    const headBuf = new Uint8Array(await headResp.arrayBuffer());
    const detected = detectStrideAndSync(headBuf);
    if (!detected) return null;

    const { stride, syncOffset } = detected;
    const headScan = scanChunkTimestamps(headBuf, stride, syncOffset);
    if (headScan.firstPtsSec === null) return null;

    let lastPtsSec = headScan.lastPtsSec ?? headScan.firstPtsSec;
    if (totalBytes > headBuf.length) {
      const tailStart = Math.max(0, totalBytes - PROBE_CHUNK_BYTES);
      const tailResp = await fetch(url, {
        headers: { Range: `bytes=${tailStart}-${totalBytes - 1}` },
      });
      if (tailResp.ok) {
        const tailBuf = new Uint8Array(await tailResp.arrayBuffer());
        const tailSync = findNextSyncInBuffer(tailBuf, stride);
        if (tailSync >= 0) {
          const tailScan = scanChunkTimestamps(tailBuf, stride, tailSync);
          if (tailScan.lastPtsSec !== null) {
            lastPtsSec = tailScan.lastPtsSec;
          }
        }
      }
    }

    const durationSec = unwrapPtsDelta(headScan.firstPtsSec, lastPtsSec);
    if (!Number.isFinite(durationSec) || durationSec <= 0) return null;

    return {
      durationSec,
      firstPtsSec: headScan.firstPtsSec,
      lastPtsSec,
      totalBytes: totalBytes || headBuf.length,
      stride,
      syncOffset,
      patPacket: headScan.patPacket,
      pmtPacket: headScan.pmtPacket,
    };
  } catch {
    return null;
  }
}

export async function buildTsSeekSlice(
  blob: Blob,
  targetOffsetSec: number,
  probe: TsProbeResult
): Promise<{ slicedBlob: Blob; actualOffsetSec: number } | null> {
  const clampedTarget = Math.max(0, Math.min(probe.durationSec, targetOffsetSec));
  if (clampedTarget < 1) {
    return { slicedBlob: blob, actualOffsetSec: 0 };
  }

  let lo = probe.syncOffset;
  let hi = Math.max(lo, probe.totalBytes - SEEK_SCAN_BYTES);
  let bestByteOffset = lo;
  let bestActualSec = 0;

  for (let step = 0; step < 12 && lo <= hi; step++) {
    const midRaw = Math.floor((lo + hi) / 2);
    const alignedMid =
      probe.syncOffset +
      Math.floor(Math.max(0, midRaw - probe.syncOffset) / probe.stride) * probe.stride;

    const end = Math.min(blob.size, alignedMid + SEEK_SCAN_BYTES);
    if (end <= alignedMid + probe.stride * 3) break;

    const buf = new Uint8Array(await blob.slice(alignedMid, end).arrayBuffer());
    const localSync = findNextSyncInBuffer(buf, probe.stride);
    if (localSync < 0) break;

    const scan = scanChunkTimestamps(buf, probe.stride, localSync);
    if (scan.firstPtsSec === null) break;

    const relSec = unwrapPtsDelta(probe.firstPtsSec, scan.firstPtsSec);
    if (relSec <= clampedTarget) {
      const chosenLocal =
        scan.firstVideoPacketOffset !== null ? scan.firstVideoPacketOffset : localSync;
      bestByteOffset = alignedMid + chosenLocal;
      bestActualSec = relSec;
      lo = alignedMid + SEEK_SCAN_BYTES;
    } else {
      hi = alignedMid - probe.stride;
    }
  }

  const parts: BlobPart[] = [];
  if (bestByteOffset > probe.syncOffset) {
    if (probe.patPacket) parts.push(new Uint8Array(probe.patPacket));
    if (probe.pmtPacket) parts.push(new Uint8Array(probe.pmtPacket));
  }
  parts.push(blob.slice(bestByteOffset));

  return {
    slicedBlob: new Blob(parts, { type: 'video/mp2t' }),
    actualOffsetSec: bestActualSec,
  };
}
