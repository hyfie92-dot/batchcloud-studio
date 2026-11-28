import React, { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  Film,
  FolderOpen,
  Link2,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  Batch,
  DppSet,
  NoteSheet,
  TimestampNote,
  VideoQuality,
} from '../types/batch';
import { findLectureLocation, formatDuration } from '../data/sampleData';
import {
  buildTsSeekSlice,
  probeMpegTsBlob,
  probeMpegTsUrl,
  TsProbeResult,
} from '../utils/tsProbe';
import {
  FileSystemFileHandleLike,
  isIdbMediaUrl,
  probeVideoFileDuration,
  requestHandlePermissionEntry,
  resolveMediaEntry,
  saveMediaFileDetailed,
} from '../utils/mediaStore';

interface WatchPlayerViewProps {
  batches: Batch[];
  batchId: string;
  lectureId: string;
  defaultQuality: VideoQuality;
  defaultSpeed: 1 | 1.25 | 1.5 | 2;
  timestampNotes: TimestampNote[];
  onBackToBatch: (batchId: string) => void;
  onSelectLecture: (batchId: string, lectureId: string) => void;
  onUpdateWatchProgress: (batchId: string, lectureId: string, seconds: number) => void;
  onUpdateLectureDuration?: (batchId: string, lectureId: string, durationSec: number) => void;
  onUpdateLectureStreamUrl: (
    batchId: string,
    lectureId: string,
    url: string,
    meta?: { sourceFileName?: string; durationSec?: number }
  ) => void;
  onToggleWatched: (batchId: string, lectureId: string) => void;
  onToggleBookmark: (batchId: string, lectureId: string) => void;
  onAddTimestampNote: (note: Omit<TimestampNote, 'id' | 'createdAt'>) => void;
  onDeleteTimestampNote: (noteId: string) => void;
  onOpenNoteReader: (note: NoteSheet, subjectName: string) => void;
  onOpenDppQuiz: (dpp: DppSet) => void;
  onCopyLink: (url: string, label: string) => void;
}

type SourceMode = 'demo' | 'hls' | 'mpegts' | 'html5' | 'youtube' | 'vimeo';

interface HlsQualityLevel {
  index: number;
  label: string;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

function parseYouTubeEmbedUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = u.pathname.slice(1).split('/')[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (u.pathname.startsWith('/watch')) {
        videoId = u.searchParams.get('v') || '';
      } else if (u.pathname.startsWith('/embed/')) {
        videoId = u.pathname.split('/embed/')[1]?.split('/')[0] || '';
      } else if (u.pathname.startsWith('/shorts/')) {
        videoId = u.pathname.split('/shorts/')[1]?.split('/')[0] || '';
      } else if (u.pathname.startsWith('/live/')) {
        videoId = u.pathname.split('/live/')[1]?.split('/')[0] || '';
      }
    }
    if (!videoId) return null;
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0&modestbranding=1`;
  } catch {
    return null;
  }
}

function parseVimeoEmbedUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'vimeo.com') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      if (id && /^\d+$/.test(id)) {
        return `https://player.vimeo.com/video/${id}`;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function detectSourceMode(
  url: string,
  localFileName?: string | null
): { mode: SourceMode; embedUrl?: string; formatLabel: string } {
  const trimmed = url.trim();
  if (!trimmed) {
    return { mode: 'demo', formatLabel: 'Study Stage' };
  }
  if (/cdn\.vidcloud-study\.local/i.test(trimmed)) {
    return { mode: 'demo', formatLabel: 'Study Stage' };
  }

  const yt = parseYouTubeEmbedUrl(trimmed);
  if (yt) {
    return { mode: 'youtube', embedUrl: yt, formatLabel: 'YouTube Embed' };
  }

  const vm = parseVimeoEmbedUrl(trimmed);
  if (vm) {
    return { mode: 'vimeo', embedUrl: vm, formatLabel: 'Vimeo Embed' };
  }

  if (
    /\.m3u8(\?|$|#)/i.test(trimmed) ||
    (localFileName && /\.m3u8$/i.test(localFileName))
  ) {
    return { mode: 'hls', formatLabel: 'HLS (.m3u8)' };
  }

  if (
    /\.ts(\?|$|#)/i.test(trimmed) ||
    (localFileName && /\.ts$/i.test(localFileName))
  ) {
    return { mode: 'mpegts', formatLabel: 'MPEG-TS (.ts)' };
  }

  if (trimmed.startsWith('blob:') || trimmed.startsWith('idb-media://')) {
    const ext = localFileName?.split('.').pop()?.toUpperCase();
    return {
      mode: 'html5',
      formatLabel: ext ? `Local ${ext}` : 'Local Video',
    };
  }

  const extMatch = trimmed.match(/\.(mp4|m4v|webm|ogv|ogg|mov|mkv|avi)(\?|$|#)/i);
  if (extMatch) {
    return { mode: 'html5', formatLabel: extMatch[1].toUpperCase() };
  }

  return { mode: 'html5', formatLabel: 'Direct Stream' };
}

export function WatchPlayerView({
  batches,
  batchId,
  lectureId,
  defaultQuality,
  defaultSpeed,
  timestampNotes,
  onBackToBatch,
  onSelectLecture,
  onUpdateWatchProgress,
  onUpdateLectureDuration,
  onUpdateLectureStreamUrl,
  onToggleWatched,
  onToggleBookmark,
  onAddTimestampNote,
  onDeleteTimestampNote,
  onOpenNoteReader,
  onOpenDppQuiz,
  onCopyLink,
}: WatchPlayerViewProps) {
  const location = useMemo(
    () => findLectureLocation(batches, batchId, lectureId),
    [batches, batchId, lectureId]
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState<number | null>(null);
  const [speed, setSpeed] = useState<number>(defaultSpeed);
  const [quality, setQuality] = useState<VideoQuality>(defaultQuality);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sideTab, setSideTab] = useState<'playlist' | 'notes' | 'resources'>('playlist');
  const [noteDraft, setNoteDraft] = useState('');

  // Multi-source & local file support
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const [localFileName, setLocalFileName] = useState<string | null>(null);
  const [resolvedIdbUrl, setResolvedIdbUrl] = useState<string | null>(null);
  const [resolvedIdbName, setResolvedIdbName] = useState<string | null>(null);
  const [isResolvingIdbMedia, setIsResolvingIdbMedia] = useState(false);
  const [resolvedIdbMissing, setResolvedIdbMissing] = useState(false);
  const [pendingHandlePermission, setPendingHandlePermission] =
    useState<FileSystemFileHandleLike | null>(null);
  const [persistenceNotice, setPersistenceNotice] = useState<string | null>(null);
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [hlsLevels, setHlsLevels] = useState<HlsQualityLevel[]>([]);
  const [activeHlsLevel, setActiveHlsLevel] = useState<number>(-1); // -1 = Auto
  const [scrubTime, setScrubTime] = useState<number | null>(null);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const mpegtsRef = useRef<mpegts.Player | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const localFileRef = useRef<File | null>(null);
  const resolvedIdbBlobRef = useRef<Blob | null>(null);
  const tsBlobRef = useRef<Blob | null>(null);
  const tsProbeRef = useRef<TsProbeResult | null>(null);
  const tsSliceBlobUrlRef = useRef<string | null>(null);
  const mpegtsSeekBaseRef = useRef<number>(0);
  const mpegtsLoadingCompleteRef = useRef<boolean>(false);
  const pendingAutoPlayAfterTsSliceRef = useRef<boolean>(false);
  const lastProgressSyncRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);
  const hasAppliedInitialResumeRef = useRef<boolean>(false);
  const isScrubbingRef = useRef<boolean>(false);
  const scrubTimeRef = useRef<number | null>(null);
  const activeIdsRef = useRef({ batchId, lectureId });
  activeIdsRef.current = { batchId, lectureId };

  const rawStreamUrl = localBlobUrl || location?.lecture.streamUrl || '';
  const activeStreamUrl = isIdbMediaUrl(rawStreamUrl)
    ? resolvedIdbUrl || ''
    : rawStreamUrl;
  const effectiveFileName =
    localFileName || resolvedIdbName || location?.lecture.sourceFileName || null;
  const sourceInfo = useMemo(
    () => detectSourceMode(rawStreamUrl, effectiveFileName),
    [rawStreamUrl, effectiveFileName]
  );

  // Revoke object URLs cleanly on unmount or replacement
  useEffect(() => {
    return () => {
      if (localBlobUrl) {
        URL.revokeObjectURL(localBlobUrl);
      }
    };
  }, [localBlobUrl]);

  useEffect(() => {
    return () => {
      if (tsSliceBlobUrlRef.current) {
        URL.revokeObjectURL(tsSliceBlobUrlRef.current);
        tsSliceBlobUrlRef.current = null;
      }
    };
  }, []);

  // Resolve persisted IndexedDB lecture media across browser restarts
  useEffect(() => {
    let cancelled = false;
    if (!isIdbMediaUrl(rawStreamUrl)) {
      resolvedIdbBlobRef.current = null;
      setResolvedIdbUrl(null);
      setResolvedIdbName(null);
      setIsResolvingIdbMedia(false);
      setResolvedIdbMissing(false);
      setPendingHandlePermission(null);
      return;
    }

    setIsResolvingIdbMedia(true);
    setResolvedIdbUrl(null);
    setResolvedIdbMissing(false);
    setPendingHandlePermission(null);
    void resolveMediaEntry(rawStreamUrl).then((entry) => {
      if (cancelled) return;
      setIsResolvingIdbMedia(false);
      if (!entry) {
        resolvedIdbBlobRef.current = null;
        setResolvedIdbMissing(true);
        setVideoLoadFailed(true);
        return;
      }
      if (entry.needsPermission && entry.handle) {
        resolvedIdbBlobRef.current = null;
        setPendingHandlePermission(entry.handle);
        setResolvedIdbName(entry.fileName);
        setVideoLoadFailed(true);
        return;
      }
      resolvedIdbBlobRef.current = entry.blob;
      setResolvedIdbUrl(entry.objectUrl);
      setResolvedIdbName(entry.fileName);
      setResolvedIdbMissing(false);
      setPendingHandlePermission(null);
      setVideoLoadFailed(false);
    });

    return () => {
      cancelled = true;
    };
  }, [rawStreamUrl]);

  // Sync state when switching to a different lecture (do NOT wipe active local playback when streamUrl is persisted)
  useEffect(() => {
    if (!location) return;
    const resumeAt =
      location.lecture.watchedSeconds > 0 &&
      (location.lecture.durationSec <= 0 ||
        location.lecture.watchedSeconds < location.lecture.durationSec)
        ? location.lecture.watchedSeconds
        : 0;
    currentTimeRef.current = resumeAt;
    lastProgressSyncRef.current = Math.floor(resumeAt);
    hasAppliedInitialResumeRef.current = false;
    isScrubbingRef.current = false;
    scrubTimeRef.current = null;
    localFileRef.current = null;
    resolvedIdbBlobRef.current = null;
    tsBlobRef.current = null;
    tsProbeRef.current = null;
    mpegtsSeekBaseRef.current = 0;
    mpegtsLoadingCompleteRef.current = false;
    pendingAutoPlayAfterTsSliceRef.current = false;
    if (tsSliceBlobUrlRef.current) {
      URL.revokeObjectURL(tsSliceBlobUrlRef.current);
      tsSliceBlobUrlRef.current = null;
    }
    setScrubTime(null);
    setCurrentTime(resumeAt);
    setMediaDuration(null);
    setIsPlaying(false);
    setVideoLoadFailed(false);
    setPersistenceNotice(null);
    setPendingHandlePermission(null);
    setLocalBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setLocalFileName(null);
    setCustomUrlInput(
      isIdbMediaUrl(location.lecture.streamUrl) ? '' : location.lecture.streamUrl
    );
    setHlsLevels([]);
    setActiveHlsLevel(-1);
  }, [location?.lecture.id]);

  // Keep custom URL input synced when lecture streamUrl changes externally
  useEffect(() => {
    if (!location) return;
    setCustomUrlInput(
      isIdbMediaUrl(location.lecture.streamUrl) ? '' : location.lecture.streamUrl
    );
  }, [location?.lecture.streamUrl]);

  // Sync fullscreen status
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const attachMpegtsStream = (urlToPlay: string, videoEl: HTMLVideoElement) => {
    if (mpegtsRef.current) {
      try {
        mpegtsRef.current.pause();
        mpegtsRef.current.unload();
        mpegtsRef.current.detachMediaElement();
        mpegtsRef.current.destroy();
      } catch {
        // ignore cleanup errors
      }
      mpegtsRef.current = null;
    }

    mpegtsLoadingCompleteRef.current = false;
    const tsPlayer = mpegts.createPlayer(
      {
        type: 'mpegts',
        isLive: false,
        url: urlToPlay,
      },
      {
        enableWorker: false,
        lazyLoad: true,
        lazyLoadMaxDuration: 240,
        lazyLoadRecoverDuration: 60,
        autoCleanupMaxBackwardDuration: 120,
        autoCleanupMinBackwardDuration: 60,
        stashInitialSize: 128,
      }
    );
    mpegtsRef.current = tsPlayer;
    tsPlayer.attachMediaElement(videoEl);
    tsPlayer.load();

    tsPlayer.on(mpegts.Events.MEDIA_INFO, (mediaInfo: { duration?: number }) => {
      if (
        !tsProbeRef.current &&
        mpegtsSeekBaseRef.current === 0 &&
        mediaInfo &&
        typeof mediaInfo.duration === 'number' &&
        mediaInfo.duration > 0
      ) {
        const durSec = mediaInfo.duration / 1000;
        setMediaDuration(durSec);
        const ids = activeIdsRef.current;
        onUpdateLectureDuration?.(ids.batchId, ids.lectureId, durSec);
      }
    });

    tsPlayer.on(mpegts.Events.LOADING_COMPLETE, () => {
      mpegtsLoadingCompleteRef.current = true;
      if (
        !tsProbeRef.current &&
        mpegtsSeekBaseRef.current === 0 &&
        Number.isFinite(videoEl.duration) &&
        videoEl.duration > 0
      ) {
        setMediaDuration(videoEl.duration);
        const ids = activeIdsRef.current;
        onUpdateLectureDuration?.(ids.batchId, ids.lectureId, videoEl.duration);
      }
    });

    tsPlayer.on(mpegts.Events.ERROR, () => {
      setVideoLoadFailed(true);
    });
  };

  // Attach HLS.js, MPEG-TS (.ts), or direct HTML5 video source
  useEffect(() => {
    let cancelled = false;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (mpegtsRef.current) {
      try {
        mpegtsRef.current.pause();
        mpegtsRef.current.unload();
        mpegtsRef.current.detachMediaElement();
        mpegtsRef.current.destroy();
      } catch {
        // ignore cleanup errors
      }
      mpegtsRef.current = null;
    }
    setHlsLevels([]);
    setActiveHlsLevel(-1);

    const videoEl = videoRef.current;
    if (!videoEl || !activeStreamUrl) return;
    if (
      sourceInfo.mode !== 'hls' &&
      sourceInfo.mode !== 'mpegts' &&
      sourceInfo.mode !== 'html5'
    ) {
      return;
    }
    if (videoLoadFailed) return;

    videoEl.playbackRate = speed;
    videoEl.volume = volume;
    videoEl.muted = muted;

    if (sourceInfo.mode === 'hls') {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
        });
        hlsRef.current = hls;
        hls.loadSource(activeStreamUrl);
        hls.attachMedia(videoEl);

        hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
          const levels = data.levels.map((lvl, idx) => ({
            index: idx,
            label: lvl.height ? `${lvl.height}p` : `Level ${idx + 1}`,
          }));
          setHlsLevels(levels);
        });

        hls.on(Hls.Events.LEVEL_LOADED, (_event, data) => {
          const totalDur = data.details?.totalduration;
          if (Number.isFinite(totalDur) && totalDur > 0) {
            setMediaDuration(totalDur);
            const ids = activeIdsRef.current;
            onUpdateLectureDuration?.(ids.batchId, ids.lectureId, totalDur);
          }
        });

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
              setVideoLoadFailed(true);
              hls.destroy();
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
            } else {
              setVideoLoadFailed(true);
              hls.destroy();
            }
          }
        });
      } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
        videoEl.src = activeStreamUrl;
      } else {
        setVideoLoadFailed(true);
      }
    } else if (sourceInfo.mode === 'mpegts') {
      if (mpegts.isSupported()) {
        mpegtsSeekBaseRef.current = 0;
        tsProbeRef.current = null;
        tsBlobRef.current = null;
        attachMpegtsStream(activeStreamUrl, videoEl);

        const resolveTsBlobAndProbe = async () => {
          let blob: Blob | null = localFileRef.current || resolvedIdbBlobRef.current;
          if (!blob && activeStreamUrl.startsWith('blob:')) {
            try {
              const res = await fetch(activeStreamUrl);
              blob = await res.blob();
            } catch {
              blob = null;
            }
          }
          if (cancelled) return;

          if (blob) {
            tsBlobRef.current = blob;
            const probe = await probeMpegTsBlob(blob);
            if (cancelled || !probe) return;
            tsProbeRef.current = probe;
            setMediaDuration(probe.durationSec);
            const ids = activeIdsRef.current;
            onUpdateLectureDuration?.(ids.batchId, ids.lectureId, probe.durationSec);

            const resumeTarget = currentTimeRef.current;
            if (
              !hasAppliedInitialResumeRef.current &&
              resumeTarget > 2 &&
              resumeTarget < probe.durationSec - 2
            ) {
              hasAppliedInitialResumeRef.current = true;
              const sliced = await buildTsSeekSlice(blob, resumeTarget, probe);
              if (cancelled || !sliced) return;
              if (tsSliceBlobUrlRef.current) {
                URL.revokeObjectURL(tsSliceBlobUrlRef.current);
              }
              const sliceUrl = URL.createObjectURL(sliced.slicedBlob);
              tsSliceBlobUrlRef.current = sliceUrl;
              mpegtsSeekBaseRef.current = sliced.actualOffsetSec;
              currentTimeRef.current = sliced.actualOffsetSec;
              setCurrentTime(sliced.actualOffsetSec);
              attachMpegtsStream(sliceUrl, videoEl);
            }
          } else {
            const probe = await probeMpegTsUrl(activeStreamUrl);
            if (cancelled || !probe) return;
            tsProbeRef.current = probe;
            setMediaDuration(probe.durationSec);
            const ids = activeIdsRef.current;
            onUpdateLectureDuration?.(ids.batchId, ids.lectureId, probe.durationSec);
          }
        };

        void resolveTsBlobAndProbe();
      } else {
        setVideoLoadFailed(true);
      }
    } else {
      videoEl.src = activeStreamUrl;
      videoEl.load();
    }

    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (mpegtsRef.current) {
        try {
          mpegtsRef.current.pause();
          mpegtsRef.current.unload();
          mpegtsRef.current.detachMediaElement();
          mpegtsRef.current.destroy();
        } catch {
          // ignore cleanup errors
        }
        mpegtsRef.current = null;
      }
    };
  }, [activeStreamUrl, sourceInfo.mode, videoLoadFailed]);

  // Keep playbackRate, volume, and muted in sync without reloading media source
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    videoEl.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    videoEl.volume = volume;
    videoEl.muted = muted;
  }, [volume, muted]);

  const useSimulatedStage =
    sourceInfo.mode === 'demo' ||
    ((sourceInfo.mode === 'hls' ||
      sourceInfo.mode === 'mpegts' ||
      sourceInfo.mode === 'html5') &&
      videoLoadFailed);

  // Simulated lecture timer (drives Chalkboard Lecture Stage when stream is demo/failed)
  useEffect(() => {
    if (!isPlaying || !location?.lecture.id || !useSimulatedStage) return;

    const activeBatchId = location.batch.id;
    const activeLectureId = location.lecture.id;
    const total = mediaDuration || location.lecture.durationSec || 3600;

    const interval = window.setInterval(() => {
      const next = Math.min(total, currentTimeRef.current + speed);
      currentTimeRef.current = next;
      setCurrentTime(next);

      const floored = Math.floor(next);
      if (floored - lastProgressSyncRef.current >= 5 || next >= total) {
        lastProgressSyncRef.current = floored;
        onUpdateWatchProgress(activeBatchId, activeLectureId, floored);
      }
      if (next >= total) {
        setIsPlaying(false);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [
    isPlaying,
    speed,
    location?.batch.id,
    location?.lecture.id,
    location?.lecture.durationSec,
    useSimulatedStage,
    mediaDuration,
    onUpdateWatchProgress,
  ]);

  if (!location) {
    return (
      <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-10 text-center space-y-3">
        <p className="text-sm font-medium text-slate-900 dark:text-white">
          Lecture not found
        </p>
        <button
          type="button"
          onClick={() => onBackToBatch(batchId)}
          className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white"
        >
          Back to Batches
        </button>
      </div>
    );
  }

  const { batch, subjectId, subjectName, chapterId, lecture } = location;
  const activeSubject = batch.subjects.find((s) => s.id === subjectId);
  const activeChapter = activeSubject?.chapters.find((c) => c.id === chapterId);
  const chapterLectures = activeChapter?.lectures ?? [];
  const currentIdx = chapterLectures.findIndex((l) => l.id === lecture.id);
  const prevLecture = currentIdx > 0 ? chapterLectures[currentIdx - 1] : null;
  const nextLecture =
    currentIdx >= 0 && currentIdx < chapterLectures.length - 1
      ? chapterLectures[currentIdx + 1]
      : null;

  const lectureNotes = timestampNotes.filter((n) => n.lectureId === lecture.id);
  const totalSec =
    mediaDuration ||
    (lecture.durationSec > 0 ? lecture.durationSec : 0) ||
    (useSimulatedStage ? 3600 : 0);

  const syncObservedDuration = (dur: number) => {
    if (sourceInfo.mode === 'mpegts') {
      if (tsProbeRef.current || mpegtsSeekBaseRef.current > 0 || !mpegtsLoadingCompleteRef.current) {
        return;
      }
    }
    if (!Number.isFinite(dur) || dur <= 0) return;
    if (mediaDuration !== null && Math.abs(mediaDuration - dur) < 0.5) return;
    setMediaDuration(dur);
    onUpdateLectureDuration?.(batch.id, lecture.id, dur);
  };

  const applyInitialResumeIfReady = (videoEl: HTMLVideoElement) => {
    if (hasAppliedInitialResumeRef.current) return;
    if (mpegtsSeekBaseRef.current > 0) {
      hasAppliedInitialResumeRef.current = true;
      return;
    }
    const target = currentTimeRef.current;
    if (target <= 0) {
      hasAppliedInitialResumeRef.current = true;
      return;
    }
    const dur =
      sourceInfo.mode === 'mpegts' && tsProbeRef.current
        ? tsProbeRef.current.durationSec
        : videoEl.duration;
    if (Number.isFinite(dur) && dur > 0 && target >= dur - 2) {
      hasAppliedInitialResumeRef.current = true;
      currentTimeRef.current = 0;
      setCurrentTime(0);
      return;
    }
    if (videoEl.seekable.length === 0) {
      return;
    }
    const seekableEnd = videoEl.seekable.end(videoEl.seekable.length - 1);
    if (target > seekableEnd + 1 && sourceInfo.mode === 'mpegts' && tsBlobRef.current) {
      return;
    }
    hasAppliedInitialResumeRef.current = true;
    videoEl.currentTime = target;
  };

  const seekTo = (sec: number) => {
    const knownMax =
      tsProbeRef.current?.durationSec ||
      mediaDuration ||
      (videoRef.current &&
      !useSimulatedStage &&
      sourceInfo.mode !== 'mpegts' &&
      Number.isFinite(videoRef.current.duration) &&
      videoRef.current.duration > 0
        ? videoRef.current.duration
        : totalSec);
    const clamped = Math.max(0, knownMax > 0 ? Math.min(knownMax, sec) : sec);
    hasAppliedInitialResumeRef.current = true;

    const videoEl = videoRef.current;
    if (
      videoEl &&
      !useSimulatedStage &&
      sourceInfo.mode === 'mpegts'
    ) {
      const localTarget = clamped - mpegtsSeekBaseRef.current;
      let isInsideBuffered = false;
      for (let i = 0; i < videoEl.seekable.length; i++) {
        if (
          localTarget >= videoEl.seekable.start(i) - 0.5 &&
          localTarget <= videoEl.seekable.end(i) + 0.5
        ) {
          isInsideBuffered = true;
          break;
        }
      }

      if (isInsideBuffered && localTarget >= 0) {
        currentTimeRef.current = clamped;
        lastProgressSyncRef.current = Math.floor(clamped);
        setCurrentTime(clamped);
        videoEl.currentTime = localTarget;
        onUpdateWatchProgress(batch.id, lecture.id, Math.floor(clamped));
        return;
      }

      if (tsBlobRef.current && tsProbeRef.current) {
        const blob = tsBlobRef.current;
        const probe = tsProbeRef.current;
        const wasPlaying = !videoEl.paused || isPlaying;
        pendingAutoPlayAfterTsSliceRef.current = wasPlaying;
        currentTimeRef.current = clamped;
        lastProgressSyncRef.current = Math.floor(clamped);
        setCurrentTime(clamped);
        onUpdateWatchProgress(batch.id, lecture.id, Math.floor(clamped));

        void buildTsSeekSlice(blob, clamped, probe).then((sliced) => {
          if (!sliced || !videoRef.current) return;
          if (tsSliceBlobUrlRef.current) {
            URL.revokeObjectURL(tsSliceBlobUrlRef.current);
          }
          const sliceUrl = URL.createObjectURL(sliced.slicedBlob);
          tsSliceBlobUrlRef.current = sliceUrl;
          mpegtsSeekBaseRef.current = sliced.actualOffsetSec;
          currentTimeRef.current = sliced.actualOffsetSec;
          lastProgressSyncRef.current = Math.floor(sliced.actualOffsetSec);
          setCurrentTime(sliced.actualOffsetSec);
          attachMpegtsStream(sliceUrl, videoRef.current);
        });
        return;
      }
    }

    currentTimeRef.current = clamped;
    lastProgressSyncRef.current = Math.floor(clamped);
    setCurrentTime(clamped);
    if (
      videoEl &&
      !useSimulatedStage &&
      sourceInfo.mode !== 'youtube' &&
      sourceInfo.mode !== 'vimeo'
    ) {
      videoEl.currentTime = clamped;
    }
    onUpdateWatchProgress(batch.id, lecture.id, Math.floor(clamped));
  };

  const togglePlay = () => {
    if (sourceInfo.mode === 'youtube' || sourceInfo.mode === 'vimeo') return;
    if (videoRef.current && !useSimulatedStage) {
      const videoEl = videoRef.current;
      if (!videoEl.paused) {
        videoEl.pause();
        const exactTime = Number.isFinite(videoEl.currentTime)
          ? mpegtsSeekBaseRef.current + videoEl.currentTime
          : currentTimeRef.current;
        currentTimeRef.current = exactTime;
        setCurrentTime(exactTime);
        setIsPlaying(false);
      } else {
        hasAppliedInitialResumeRef.current = true;
        void (async () => {
          try {
            await videoEl.play();
            setIsPlaying(true);
          } catch (err) {
            const errName = err instanceof DOMException ? err.name : '';
            if (errName === 'NotAllowedError') {
              videoEl.muted = true;
              setMuted(true);
              try {
                await videoEl.play();
                setIsPlaying(true);
                return;
              } catch {
                // ignore and fall through
              }
            }
            if (errName === 'AbortError') {
              return;
            }
            setVideoLoadFailed(true);
          }
        })();
      }
      return;
    }
    setIsPlaying((p) => !p);
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    const shouldMute = nextVol <= 0;
    setMuted(shouldMute);
    if (videoRef.current) {
      videoRef.current.volume = nextVol;
      videoRef.current.muted = shouldMute;
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  };

  const handleHlsLevelChange = (levelIndex: number) => {
    setActiveHlsLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const handleLoadLocalFile = (
    file: File,
    handlePromise?: Promise<FileSystemFileHandleLike | null>
  ) => {
    const url = URL.createObjectURL(file);
    localFileRef.current = file;
    resolvedIdbBlobRef.current = file;
    tsBlobRef.current = file;
    tsProbeRef.current = null;
    mpegtsSeekBaseRef.current = 0;
    mpegtsLoadingCompleteRef.current = false;
    pendingAutoPlayAfterTsSliceRef.current = false;
    if (tsSliceBlobUrlRef.current) {
      URL.revokeObjectURL(tsSliceBlobUrlRef.current);
      tsSliceBlobUrlRef.current = null;
    }
    setLocalBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setLocalFileName(file.name);
    setVideoLoadFailed(false);
    setResolvedIdbMissing(false);
    setPendingHandlePermission(null);
    setPersistenceNotice(null);
    hasAppliedInitialResumeRef.current = true;
    currentTimeRef.current = 0;
    lastProgressSyncRef.current = 0;
    setScrubTime(null);
    scrubTimeRef.current = null;
    setCurrentTime(0);
    setMediaDuration(null);
    setIsPlaying(false);

    const targetBatchId = batch.id;
    const targetLectureId = lecture.id;
    void (async () => {
      const optionalHandle = handlePromise ? await handlePromise.catch(() => null) : null;
      const [saveResult, durSec] = await Promise.all([
        saveMediaFileDetailed(file, file.name, optionalHandle),
        probeVideoFileDuration(file, file.name),
      ]);
      if (durSec > 0) {
        setMediaDuration(durSec);
      }
      if (!saveResult.persisted) {
        setPersistenceNotice(
          `Browser storage could not persist this file (${saveResult.reason || 'quota full'}) — it will play now, but may need re-selecting after reload.`
        );
      }
      onUpdateLectureStreamUrl(targetBatchId, targetLectureId, saveResult.url, {
        sourceFileName: file.name,
        durationSec: durSec > 0 ? durSec : undefined,
      });
    })();
  };

  const handleApplyCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customUrlInput.trim();
    if (!cleaned) return;
    localFileRef.current = null;
    tsBlobRef.current = null;
    tsProbeRef.current = null;
    mpegtsSeekBaseRef.current = 0;
    mpegtsLoadingCompleteRef.current = false;
    pendingAutoPlayAfterTsSliceRef.current = false;
    if (tsSliceBlobUrlRef.current) {
      URL.revokeObjectURL(tsSliceBlobUrlRef.current);
      tsSliceBlobUrlRef.current = null;
    }
    setLocalBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setLocalFileName(null);
    setVideoLoadFailed(false);
    setMediaDuration(null);
    hasAppliedInitialResumeRef.current = true;
    currentTimeRef.current = 0;
    lastProgressSyncRef.current = 0;
    setScrubTime(null);
    scrubTimeRef.current = null;
    setCurrentTime(0);
    onUpdateLectureStreamUrl(batch.id, lecture.id, cleaned);
    setShowUrlBar(false);
  };

  const handleTogglePictureInPicture = async () => {
    const videoEl = videoRef.current;
    if (!videoEl || useSimulatedStage) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await videoEl.requestPictureInPicture();
      }
    } catch {
      // Browser declined PiP silently
    }
  };

  const handleToggleFullscreen = async () => {
    const el = stageContainerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Fullscreen declined
    }
  };

  const shortcutsRef = useRef({
    togglePlay,
    seekTo,
    handleToggleMute,
    handleToggleFullscreen,
    isEmbed: sourceInfo.mode === 'youtube' || sourceInfo.mode === 'vimeo',
  });
  shortcutsRef.current = {
    togglePlay,
    seekTo,
    handleToggleMute,
    handleToggleFullscreen,
    isEmbed: sourceInfo.mode === 'youtube' || sourceInfo.mode === 'vimeo',
  };

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      const actions = shortcutsRef.current;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void actions.handleToggleFullscreen();
        return;
      }

      if (actions.isEmbed) return;

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        actions.togglePlay();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        actions.handleToggleMute();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        actions.seekTo(currentTimeRef.current - 5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        actions.seekTo(currentTimeRef.current + 5);
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  useEffect(() => {
    const commitScrubIfActive = () => {
      if (!isScrubbingRef.current) return;
      isScrubbingRef.current = false;
      const pending = scrubTimeRef.current;
      scrubTimeRef.current = null;
      setScrubTime(null);
      if (pending !== null) {
        shortcutsRef.current.seekTo(pending);
      }
    };
    window.addEventListener('pointerup', commitScrubIfActive);
    window.addEventListener('pointercancel', commitScrubIfActive);
    return () => {
      window.removeEventListener('pointerup', commitScrubIfActive);
      window.removeEventListener('pointercancel', commitScrubIfActive);
    };
  }, []);

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteDraft.trim()) return;
    onAddTimestampNote({
      batchId: batch.id,
      lectureId: lecture.id,
      lectureTitle: lecture.title,
      batchTitle: batch.title,
      timeSec: Math.floor(currentTime),
      text: noteDraft.trim(),
    });
    setNoteDraft('');
  };

  const activeTopicIdx =
    lecture.keyTopics.length > 0
      ? Math.min(
          lecture.keyTopics.length - 1,
          Math.floor((currentTime / totalSec) * lecture.keyTopics.length)
        )
      : 0;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.ts,.mp4,.m4v,.webm,.mkv,.mov,.ogv,.ogg,.avi,.m3u8"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleLoadLocalFile(file);
          e.target.value = '';
        }}
      />

      {/* Breadcrumb & Classroom Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onBackToBatch(batch.id)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-indigo-500/50 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="truncate max-w-xs sm:max-w-md">
            {batch.title} · {subjectName}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0F1015] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40 whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Open Video File</span>
          </button>

          <button
            type="button"
            onClick={() => setShowUrlBar((s) => !s)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              showUrlBar
                ? 'bg-indigo-600/15 border-indigo-500/50 text-indigo-600 dark:text-indigo-400'
                : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0F1015] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Stream URL</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleWatched(batch.id, lecture.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              lecture.watched
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0F1015] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{lecture.watched ? 'Completed' : 'Mark Completed'}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleBookmark(batch.id, lecture.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              lecture.bookmarked
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0F1015] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>{lecture.bookmarked ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => onCopyLink(lecture.streamUrl, 'Stream URL copied')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0F1015] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy URL</span>
          </button>
        </div>
      </div>

      {/* Inline Stream URL Switcher Bar */}
      {showUrlBar && (
        <form
          onSubmit={handleApplyCustomUrl}
          className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 shrink-0">
            <Film className="w-4 h-4 text-indigo-500" />
            <span>Supports TS (.ts), HLS (.m3u8), MP4, WebM, MKV, MOV, YouTube, Vimeo</span>
          </div>
          <input
            type="url"
            value={customUrlInput}
            onChange={(e) => setCustomUrlInput(e.target.value)}
            placeholder="https://example.com/lecture.ts or .m3u8 / .mp4 / YouTube URL"
            className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
          <button
            type="submit"
            className="px-4 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white whitespace-nowrap shrink-0"
          >
            Load Stream
          </button>
        </form>
      )}

      {persistenceNotice && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
          <span>{persistenceNotice}</span>
          <button
            type="button"
            onClick={() => setPersistenceNotice(null)}
            className="text-[11px] font-medium underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Theater Player + Sidebar Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Universal Video Player Stage + Lecture Details */}
        <div className="xl:col-span-8 space-y-4">
          <div
            ref={stageContainerRef}
            onDragOver={(e) => {
              const items = e.dataTransfer.items;
              const isSingleFile =
                e.dataTransfer.files?.length === 1 &&
                !(items?.[0] as DataTransferItem & { webkitGetAsEntry?: () => { isDirectory?: boolean } | null })
                  ?.webkitGetAsEntry?.()?.isDirectory;
              if (isSingleFile) {
                e.preventDefault();
                setIsDraggingFile(true);
              }
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={(e) => {
              const items = e.dataTransfer.items;
              const firstItem = items?.[0] as
                | (DataTransferItem & {
                    webkitGetAsEntry?: () => { isDirectory?: boolean } | null;
                    getAsFileSystemHandle?: () => Promise<FileSystemFileHandleLike | null>;
                  })
                | undefined;
              const firstEntry = firstItem?.webkitGetAsEntry?.();
              const isSingleFile =
                e.dataTransfer.files?.length === 1 && !firstEntry?.isDirectory;
              setIsDraggingFile(false);
              if (isSingleFile) {
                e.preventDefault();
                e.stopPropagation();
                const handlePromise = firstItem?.getAsFileSystemHandle
                  ? firstItem.getAsFileSystemHandle()
                  : undefined;
                const file = e.dataTransfer.files?.[0];
                if (file) handleLoadLocalFile(file, handlePromise);
              }
            }}
            className="rounded-xl overflow-hidden bg-[#060608] border border-zinc-800/90 shadow-xl flex flex-col"
          >
            {/* 16:9 Stage */}
            <div className="relative aspect-video bg-[#060608] flex flex-col justify-between">
              {isDraggingFile && (
                <div className="absolute inset-0 z-30 bg-indigo-950/90 border-2 border-dashed border-indigo-400 flex flex-col items-center justify-center gap-2 text-white">
                  <Upload className="w-8 h-8 text-indigo-300" />
                  <p className="text-sm font-medium">
                    Drop any video file (.ts, .mp4, .mkv, .webm, .mov, .m3u8) to play
                  </p>
                </div>
              )}

              {isResolvingIdbMedia && (
                <div className="absolute inset-0 z-20 bg-[#060608]/95 flex flex-col items-center justify-center gap-2 text-zinc-300 text-xs font-mono">
                  <div className="w-7 h-7 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
                  <span>Restoring saved lecture from browser storage...</span>
                </div>
              )}

              {sourceInfo.mode === 'youtube' || sourceInfo.mode === 'vimeo' ? (
                <iframe
                  src={sourceInfo.embedUrl}
                  title={lecture.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              ) : (sourceInfo.mode === 'hls' ||
                  sourceInfo.mode === 'mpegts' ||
                  sourceInfo.mode === 'html5') &&
                !videoLoadFailed ? (
                <div className="relative w-full h-full bg-black">
                  <video
                    ref={videoRef}
                    playsInline
                    muted={muted}
                    onLoadedMetadata={(e) => {
                      const videoEl = e.currentTarget;
                      syncObservedDuration(videoEl.duration);
                      applyInitialResumeIfReady(videoEl);
                    }}
                    onCanPlay={(e) => {
                      const videoEl = e.currentTarget;
                      syncObservedDuration(videoEl.duration);
                      applyInitialResumeIfReady(videoEl);
                      if (pendingAutoPlayAfterTsSliceRef.current) {
                        pendingAutoPlayAfterTsSliceRef.current = false;
                        void videoEl.play().then(() => setIsPlaying(true)).catch(() => {});
                      }
                    }}
                    onDurationChange={(e) => {
                      syncObservedDuration(e.currentTarget.duration);
                    }}
                    onTimeUpdate={(e) => {
                      if (isScrubbingRef.current) return;
                      const videoEl = e.currentTarget;
                      if (videoEl.seeking) return;
                      const rawT = videoEl.currentTime;
                      if (!Number.isFinite(rawT)) return;
                      const t = mpegtsSeekBaseRef.current + rawT;
                      if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
                        syncObservedDuration(videoEl.duration);
                      }
                      currentTimeRef.current = t;
                      setCurrentTime(t);
                      const floored = Math.floor(t);
                      if (floored > 0 && floored - lastProgressSyncRef.current >= 5) {
                        lastProgressSyncRef.current = floored;
                        onUpdateWatchProgress(batch.id, lecture.id, floored);
                      }
                    }}
                    onSeeked={(e) => {
                      if (isScrubbingRef.current) return;
                      const rawT = e.currentTarget.currentTime;
                      if (!Number.isFinite(rawT)) return;
                      const t = mpegtsSeekBaseRef.current + rawT;
                      currentTimeRef.current = t;
                      setCurrentTime(t);
                      lastProgressSyncRef.current = Math.floor(t);
                      onUpdateWatchProgress(batch.id, lecture.id, Math.floor(t));
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={(e) => {
                      setIsPlaying(false);
                      const rawT = e.currentTarget.currentTime;
                      if (Number.isFinite(rawT)) {
                        const t = mpegtsSeekBaseRef.current + rawT;
                        currentTimeRef.current = t;
                        setCurrentTime(t);
                        lastProgressSyncRef.current = Math.floor(t);
                        onUpdateWatchProgress(batch.id, lecture.id, Math.floor(t));
                      }
                    }}
                    onEnded={(e) => {
                      setIsPlaying(false);
                      const dur =
                        tsProbeRef.current?.durationSec ||
                        (Number.isFinite(e.currentTarget.duration) &&
                        e.currentTarget.duration > 0
                          ? mpegtsSeekBaseRef.current + e.currentTarget.duration
                          : totalSec);
                      currentTimeRef.current = dur;
                      setCurrentTime(dur);
                      onUpdateWatchProgress(batch.id, lecture.id, Math.floor(dur));
                    }}
                    onError={() => setVideoLoadFailed(true)}
                    onClick={togglePlay}
                    className="w-full h-full object-contain bg-black cursor-pointer"
                  />
                  {!isPlaying && (
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label="Play lecture video"
                      className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-indigo-600/90 hover:bg-indigo-500 text-white flex items-center justify-center shadow-lg transition-transform hover:scale-105"
                    >
                      <Play className="w-6 h-6 fill-current ml-0.5" />
                    </button>
                  )}
                </div>
              ) : (
                /* Interactive Chalkboard / Lecture Stage for Demo & Fallback Streams */
                <div
                  onClick={togglePlay}
                  className="w-full h-full p-6 sm:p-10 flex flex-col justify-between cursor-pointer select-none relative overflow-hidden"
                >
                  <img
                    src={batch.coverImage}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-20"
                  />
                  <div className="relative z-10 flex items-center justify-between text-xs text-zinc-300 font-mono">
                    <span>
                      {subjectName} · {quality} · {speed}x
                    </span>
                    <span className="tabular-nums">
                      {isPlaying ? 'Playing' : 'Paused'}
                    </span>
                  </div>

                  <div className="relative z-10 max-w-2xl space-y-3 my-auto">
                    <div className="text-xs font-medium text-indigo-400">
                      {activeChapter?.title} · {lecture.instructor}
                    </div>
                    <h2 className="font-display text-lg sm:text-2xl font-bold text-white leading-snug">
                      {lecture.title}
                    </h2>
                    {lecture.keyTopics.length > 0 && (
                      <div className="pt-2 space-y-1.5">
                        <div className="text-[11px] font-mono text-zinc-400">
                          Active Lecture Segment:
                        </div>
                        <ul className="space-y-1 text-xs sm:text-sm text-zinc-200">
                          {lecture.keyTopics.map((topic, idx) => (
                            <li
                              key={idx}
                              className={`transition-opacity ${
                                idx === activeTopicIdx
                                  ? 'text-white font-medium'
                                  : 'text-zinc-400 opacity-70'
                              }`}
                            >
                              {idx + 1}. {topic}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-400"
                  >
                    <span className="truncate max-w-md">
                      {persistenceNotice
                        ? persistenceNotice
                        : videoLoadFailed
                          ? pendingHandlePermission
                            ? 'Browser requires 1-click permission to resume this large local video after reload'
                            : resolvedIdbMissing
                              ? 'Saved local video was cleared from browser storage — drop or pick the video file again'
                              : rawStreamUrl.startsWith('blob:')
                                ? 'Temporary local video link expired after reload — drop or pick the file again to save it offline'
                                : `Stream unavailable in browser sandbox — Interactive Stage active (${lecture.streamUrl})`
                          : lecture.streamUrl}
                    </span>
                    <div className="flex items-center gap-3">
                      {pendingHandlePermission && (
                        <button
                          type="button"
                          onClick={() => {
                            void requestHandlePermissionEntry(
                              rawStreamUrl,
                              pendingHandlePermission
                            ).then((entry) => {
                              if (!entry) return;
                              resolvedIdbBlobRef.current = entry.blob;
                              setResolvedIdbUrl(entry.objectUrl);
                              setResolvedIdbName(entry.fileName);
                              setPendingHandlePermission(null);
                              setResolvedIdbMissing(false);
                              setVideoLoadFailed(false);
                            });
                          }}
                          className="px-2.5 py-1 rounded bg-indigo-600 text-white hover:bg-indigo-500 font-sans font-medium"
                        >
                          Restore File Access
                        </button>
                      )}
                      {videoLoadFailed && !pendingHandlePermission && !resolvedIdbMissing && (
                        <button
                          type="button"
                          onClick={() => setVideoLoadFailed(false)}
                          className="text-indigo-300 hover:text-white underline"
                        >
                          Retry stream
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-indigo-300 hover:text-white underline"
                      >
                        Drop or open local video (.ts, .mp4, .mkv)
                      </button>
                      <span>Click stage to {isPlaying ? 'pause' : 'play'}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Player Transport Bar */}
            {sourceInfo.mode !== 'youtube' && sourceInfo.mode !== 'vimeo' && (
              <div className="px-4 py-3 bg-[#0C0D12] border-t border-zinc-800/90 space-y-2.5 text-zinc-200">
                <input
                  type="range"
                  aria-label="Lecture progress scrubber"
                  min={0}
                  max={Math.max(1, totalSec)}
                  step={0.1}
                  value={Math.min(scrubTime ?? currentTime, Math.max(1, totalSec))}
                  onPointerDown={() => {
                    isScrubbingRef.current = true;
                  }}
                  onPointerUp={() => {
                    if (!isScrubbingRef.current) return;
                    isScrubbingRef.current = false;
                    const target = scrubTimeRef.current;
                    scrubTimeRef.current = null;
                    setScrubTime(null);
                    if (target !== null) {
                      seekTo(target);
                    }
                  }}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (isScrubbingRef.current) {
                      scrubTimeRef.current = next;
                      setScrubTime(next);
                    } else {
                      seekTo(next);
                    }
                  }}
                  className="w-full h-1.5 accent-indigo-500 cursor-pointer"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!prevLecture}
                      onClick={() => prevLecture && onSelectLecture(batch.id, prevLecture.id)}
                      title="Previous lecture"
                      className="p-1.5 rounded hover:bg-zinc-800 disabled:opacity-30 disabled:pointer-events-none"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => seekTo(currentTime - 10)}
                      title="Rewind 10s"
                      className="p-1.5 rounded hover:bg-zinc-800"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={togglePlay}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition-colors"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isPlaying ? 'Pause' : 'Play'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => seekTo(currentTime + 10)}
                      title="Forward 10s"
                      className="p-1.5 rounded hover:bg-zinc-800"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={!nextLecture}
                      onClick={() => nextLecture && onSelectLecture(batch.id, nextLecture.id)}
                      title="Next lecture"
                      className="p-1.5 rounded hover:bg-zinc-800 disabled:opacity-30 disabled:pointer-events-none"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>

                    <div className="flex items-center gap-1 ml-1">
                      <button
                        type="button"
                        onClick={handleToggleMute}
                        title={muted ? 'Unmute' : 'Mute'}
                        className="p-1.5 rounded hover:bg-zinc-800"
                      >
                        {muted || volume === 0 ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                      <input
                        type="range"
                        aria-label="Volume"
                        min={0}
                        max={1}
                        step={0.05}
                        value={muted ? 0 : volume}
                        onChange={(e) => handleVolumeChange(Number(e.target.value))}
                        className="hidden sm:block w-16 h-1 accent-indigo-500 cursor-pointer"
                      />
                    </div>

                    <span className="font-mono tabular-nums text-zinc-400 ml-1">
                      {formatDuration(scrubTime ?? currentTime)} / {formatDuration(totalSec)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center rounded-md bg-zinc-900 border border-zinc-800 p-0.5">
                      {SPEEDS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => handleSpeedChange(s)}
                          className={`px-2 py-0.5 font-mono text-[11px] rounded transition-colors ${
                            speed === s
                              ? 'bg-indigo-600 text-white'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {s}x
                        </button>
                      ))}
                    </div>

                    {sourceInfo.mode === 'hls' && hlsLevels.length > 0 && !videoLoadFailed ? (
                      <select
                        aria-label="HLS stream quality"
                        value={activeHlsLevel}
                        onChange={(e) => handleHlsLevelChange(Number(e.target.value))}
                        className="px-2 py-1 text-[11px] font-mono rounded-md bg-zinc-900 border border-zinc-800 text-zinc-200"
                      >
                        <option value={-1}>Auto (HLS)</option>
                        {hlsLevels.map((lvl) => (
                          <option key={lvl.index} value={lvl.index}>
                            {lvl.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        aria-label="Stream quality"
                        value={quality}
                        onChange={(e) => setQuality(e.target.value as VideoQuality)}
                        className="px-2 py-1 text-[11px] font-mono rounded-md bg-zinc-900 border border-zinc-800 text-zinc-200"
                      >
                        {lecture.qualityOptions.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                    )}

                    {!useSimulatedStage && (
                      <button
                        type="button"
                        onClick={handleTogglePictureInPicture}
                        title="Picture-in-Picture"
                        className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300"
                      >
                        <PictureInPicture2 className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
                      className="p-1.5 rounded hover:bg-zinc-800 text-zinc-300"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-4 h-4" />
                      ) : (
                        <Maximize2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-800/70 text-[11px] font-mono text-zinc-500">
                  <span>Shortcuts: Space Play/Pause · ←/→ Seek 5s · M Mute · F Fullscreen</span>
                </div>
              </div>
            )}
          </div>

          {/* Lecture Info Card */}
          <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
              <span>
                {activeChapter?.title} · {lecture.instructor}
              </span>
              <span className="font-mono text-indigo-600 dark:text-indigo-400">
                {effectiveFileName ? `Local: ${effectiveFileName}` : sourceInfo.formatLabel}
              </span>
            </div>
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {lecture.title}
            </h1>
            {lecture.keyTopics.length > 0 && (
              <p className="text-xs text-slate-600 dark:text-zinc-300">
                Topics covered: {lecture.keyTopics.join(' · ')}
              </p>
            )}
          </div>
        </div>

        {/* Right: Playlist, Timestamp Notes & Chapter Resources */}
        <div className="xl:col-span-4 rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 overflow-hidden flex flex-col max-h-[680px]">
          <div className="p-2 border-b border-slate-200 dark:border-zinc-800/90 flex items-center gap-1 bg-slate-50/70 dark:bg-[#09090B]">
            {(['playlist', 'notes', 'resources'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setSideTab(tab)}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                  sideTab === tab
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                {tab === 'playlist'
                  ? `Playlist (${chapterLectures.length})`
                  : tab === 'notes'
                    ? `My Notes (${lectureNotes.length})`
                    : 'Notes & DPP'}
              </button>
            ))}
          </div>

          {sideTab === 'playlist' && (
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-zinc-800/80">
              {chapterLectures.map((item) => {
                const isCurrent = item.id === lecture.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectLecture(batch.id, item.id)}
                    className={`w-full px-4 py-3 text-left transition-colors flex items-start justify-between gap-3 ${
                      isCurrent
                        ? 'bg-indigo-600/12 dark:bg-indigo-500/15'
                        : 'hover:bg-slate-50 dark:hover:bg-zinc-900/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-medium line-clamp-2 ${
                          isCurrent
                            ? 'text-indigo-700 dark:text-indigo-400'
                            : 'text-slate-900 dark:text-zinc-100'
                        }`}
                      >
                        {String(item.index).padStart(2, '0')}. {item.title}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400 mt-1">
                        {formatDuration(item.durationSec)}
                        {item.watched ? ' · Watched' : ''}
                      </div>
                    </div>
                    {item.watched && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {sideTab === 'notes' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <form
                onSubmit={handleAddNote}
                className="p-3.5 border-b border-slate-200 dark:border-zinc-800/90 space-y-2"
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                  <span>Timestamp: {formatDuration(currentTime)}</span>
                </div>
                <textarea
                  rows={2}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Write a note at current video timestamp..."
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <button
                  type="submit"
                  disabled={!noteDraft.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Timestamp Note</span>
                </button>
              </form>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-zinc-800/80">
                {lectureNotes.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500 dark:text-zinc-400">
                    No timestamped notes for this lecture yet.
                  </p>
                ) : (
                  lectureNotes.map((n) => (
                    <div key={n.id} className="p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => seekTo(n.timeSec)}
                          className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline tabular-nums"
                        >
                          @{formatDuration(n.timeSec)}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTimestampNote(n.id)}
                          aria-label="Delete note"
                          className="p-1 rounded text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
                        {n.text}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {sideTab === 'resources' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Chapter Notes ({activeChapter?.notes.length ?? 0})
                </h3>
                {activeChapter?.notes.length ? (
                  activeChapter.notes.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onOpenNoteReader(n, subjectName)}
                      className="w-full p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 hover:border-indigo-500/50 text-left flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                          {n.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {n.type} · {n.pages}p
                        </div>
                      </div>
                      <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                    </button>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    No notes attached to this chapter.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Chapter DPPs ({activeChapter?.dpps.length ?? 0})
                </h3>
                {activeChapter?.dpps.length ? (
                  activeChapter.dpps.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onOpenDppQuiz(d)}
                      className="w-full p-3 rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 hover:border-indigo-500/50 text-left flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                          {d.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {d.difficulty} · {d.questions.length} Qs
                        </div>
                      </div>
                      <ClipboardCheck className="w-4 h-4 text-indigo-500 shrink-0" />
                    </button>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    No DPPs attached to this chapter.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
