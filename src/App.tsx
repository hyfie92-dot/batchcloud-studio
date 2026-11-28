import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BarChart3,
  Bookmark,
  CalendarDays,
  Clock,
  FileInput,
  FolderUp,
  Heart,
  Home,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  UploadCloud,
} from 'lucide-react';
import {
  Batch,
  DppSet,
  ExamCategory,
  HashRoute,
  LastUploadedSummary,
  LectureItem,
  NoteSheet,
  ParsedPreviewItem,
  StudySettings,
  TimestampNote,
  ToastMessage,
  WorkspaceState,
} from './types/batch';
import { createSampleWorkspace, findLectureLocation } from './data/sampleData';
import {
  loadLastHash,
  loadWorkspaceState,
  saveLastHash,
  saveWorkspaceState,
  validateImportedWorkspace,
} from './utils/storage';
import { parseBulkInput } from './utils/parser';
import { triggerFileDownload } from './utils/exporter';
import {
  clearAllStoredMedia,
  deleteMediaByUrls,
  isIdbMediaUrl,
} from './utils/mediaStore';
import {
  captureDropPayloadSync,
  DroppedMediaScanResult,
  scanCapturedDropPayload,
  scanFileListWithPaths,
} from './utils/dropScanner';
import { ToastContainer } from './components/ToastContainer';
import { BatchModal } from './components/BatchModal';
import { DropImportCommitPayload, DropImportModal } from './components/DropImportModal';
import { ExportModal } from './components/ExportModal';
import { NotesReaderModal } from './components/NotesReaderModal';
import { DppQuizModal } from './components/DppQuizModal';
import { StudyChatbot } from './components/StudyChatbot';
import { BatchCatalogTab, BatchesView } from './views/BatchesView';
import { DashboardView } from './views/DashboardView';
import { BatchDetailView } from './views/BatchDetailView';
import { WatchPlayerView } from './views/WatchPlayerView';
import { ScheduleView } from './views/ScheduleView';
import { BookmarksView } from './views/BookmarksView';
import { ParserView } from './views/ParserView';
import { SettingsView } from './views/SettingsView';

interface ParsedHash {
  route: HashRoute;
  batchId?: string;
  lectureId?: string;
}

function parseHash(hash: string): ParsedHash {
  const clean = hash.replace(/^#\/?/, '');
  const parts = clean.split('/').filter(Boolean);
  const head = (parts[0] || 'batches').toLowerCase();

  if (head === 'batch' && parts[1]) {
    return { route: 'batch', batchId: decodeURIComponent(parts[1]) };
  }
  if (head === 'watch' && parts[1] && parts[2]) {
    return {
      route: 'watch',
      batchId: decodeURIComponent(parts[1]),
      lectureId: decodeURIComponent(parts[2]),
    };
  }
  if (
    head === 'batches' ||
    head === 'dashboard' ||
    head === 'my-batches' ||
    head === 'archived' ||
    head === 'schedule' ||
    head === 'bookmarks' ||
    head === 'parser' ||
    head === 'settings'
  ) {
    return { route: head };
  }
  return { route: 'batches' };
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState>(() => loadWorkspaceState());
  const [parsedRoute, setParsedRoute] = useState<ParsedHash>(() => {
    const current = window.location.hash;
    if (current && current !== '#') {
      return parseHash(current);
    }
    return parseHash(loadLastHash() || '#batches');
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [exportingBatch, setExportingBatch] = useState<Batch | null>(null);
  const [activeNote, setActiveNote] = useState<{ note: NoteSheet; subjectName: string } | null>(
    null
  );
  const [activeDpp, setActiveDpp] = useState<DppSet | null>(null);
  const [parserTargetBatchId, setParserTargetBatchId] = useState<string | null>(null);
  const [isGlobalDraggingFiles, setIsGlobalDraggingFiles] = useState(false);
  const [pendingDropScan, setPendingDropScan] = useState<DroppedMediaScanResult | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const globalDragCounterRef = useRef(0);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    let initialHash = window.location.hash;
    if (!initialHash || initialHash === '#') {
      const saved = loadLastHash();
      initialHash = saved || '#batches';
      window.location.replace(initialHash);
    } else {
      saveLastHash(initialHash);
    }
    setParsedRoute(parseHash(initialHash));

    const onHashChange = () => {
      const nextHash = window.location.hash || '#batches';
      saveLastHash(nextHash);
      setParsedRoute(parseHash(nextHash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    saveWorkspaceState(workspace);
  }, [workspace]);

  useEffect(() => {
    const root = document.documentElement;
    if (workspace.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [workspace.settings.theme]);

  const notify = useCallback(
    (
      title: string,
      description?: string,
      type: ToastMessage['type'] = 'success'
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const navigateToHash = useCallback((hash: string) => {
    const normalized = hash.startsWith('#') ? hash : `#${hash}`;
    saveLastHash(normalized);
    if (window.location.hash !== normalized) {
      window.location.hash = normalized;
    }
    setParsedRoute(parseHash(normalized));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingDropScan) {
          setPendingDropScan(null);
          return;
        }
        if (activeDpp) {
          setActiveDpp(null);
          return;
        }
        if (activeNote) {
          setActiveNote(null);
          return;
        }
        if (exportingBatch) {
          setExportingBatch(null);
          return;
        }
        if (isBatchModalOpen) {
          setIsBatchModalOpen(false);
          return;
        }
      }

      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        const isEditable =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          (e.target as HTMLElement | null)?.isContentEditable;
        if (isEditable) return;

        e.preventDefault();
        if (
          parsedRoute.route !== 'batches' &&
          parsedRoute.route !== 'my-batches' &&
          parsedRoute.route !== 'archived'
        ) {
          navigateToHash('#batches');
          setTimeout(() => searchInputRef.current?.focus(), 50);
        } else {
          searchInputRef.current?.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    pendingDropScan,
    activeDpp,
    activeNote,
    exportingBatch,
    isBatchModalOpen,
    parsedRoute.route,
    navigateToHash,
  ]);

  const navCounts = useMemo(() => {
    const archivedCount = workspace.batches.filter((b) => Boolean(b.archived)).length;
    const favoritesCount = workspace.batches.filter(
      (b) => !b.archived && b.enrolled
    ).length;
    let bookmarkedLectures = 0;
    for (const b of workspace.batches) {
      for (const s of b.subjects) {
        for (const c of s.chapters) {
          for (const l of c.lectures) {
            if (l.bookmarked) bookmarkedLectures += 1;
          }
        }
      }
    }
    return {
      archivedCount,
      favoritesCount,
      bookmarks: bookmarkedLectures + workspace.timestampNotes.length,
    };
  }, [workspace.batches, workspace.timestampNotes.length]);

  const activeBatch = useMemo(() => {
    if (!parsedRoute.batchId) return null;
    return workspace.batches.find((b) => b.id === parsedRoute.batchId) ?? null;
  }, [workspace.batches, parsedRoute.batchId]);

  const catalogTab: BatchCatalogTab =
    parsedRoute.route === 'my-batches'
      ? 'favorites'
      : parsedRoute.route === 'archived'
        ? 'archived'
        : 'all';

  const handleCatalogTabChange = (tab: BatchCatalogTab) => {
    if (tab === 'favorites') navigateToHash('#my-batches');
    else if (tab === 'archived') navigateToHash('#archived');
    else navigateToHash('#batches');
  };

  // Handlers
  const handleToggleEnroll = (batchId: string) => {
    const target = workspace.batches.find((b) => b.id === batchId);
    if (!target) return;
    const nextEnrolled = !target.enrolled;
    setWorkspace((prev) => ({
      ...prev,
      batches: prev.batches.map((b) =>
        b.id === batchId ? { ...b, enrolled: nextEnrolled } : b
      ),
    }));
    notify(
      nextEnrolled ? 'Added to Favorite Batches' : 'Removed from Favorite Batches',
      target.title,
      nextEnrolled ? 'success' : 'info'
    );
  };

  const handleToggleArchive = (batchId: string) => {
    const target = workspace.batches.find((b) => b.id === batchId);
    if (!target) return;
    const nextArchived = !Boolean(target.archived);
    setWorkspace((prev) => ({
      ...prev,
      batches: prev.batches.map((b) =>
        b.id === batchId
          ? { ...b, archived: nextArchived, updatedAt: new Date().toISOString() }
          : b
      ),
    }));
    notify(
      nextArchived ? 'Batch archived' : 'Batch restored to catalog',
      target.title,
      'info'
    );
  };

  const handleWatchLecture = (batchId: string, lectureId: string) => {
    const loc = findLectureLocation(workspace.batches, batchId, lectureId);
    if (loc) {
      setWorkspace((prev) => ({
        ...prev,
        lastWatched: {
          batchId,
          subjectId: loc.subjectId,
          chapterId: loc.chapterId,
          lectureId,
        },
      }));
    }
    navigateToHash(`#watch/${encodeURIComponent(batchId)}/${encodeURIComponent(lectureId)}`);
  };

  const computeOverallCompletionFromBatches = (batches: Batch[]) => {
    let total = 0;
    let done = 0;
    for (const b of batches) {
      for (const s of b.subjects) {
        for (const c of s.chapters) {
          total += c.lectures.length;
          done += c.lectures.filter((l) => l.watched).length;
        }
      }
    }
    return total > 0 ? Math.round((done / total) * 100) : 0;
  };

  const handleUpdateWatchProgress = useCallback(
    (batchId: string, lectureId: string, seconds: number) => {
      setWorkspace((prev) => {
        let newlyCompleted = false;
        const nextBatches = prev.batches.map((b) => {
          if (b.id !== batchId) return b;
          return {
            ...b,
            subjects: b.subjects.map((s) => ({
              ...s,
              chapters: s.chapters.map((c) => ({
                ...c,
                lectures: c.lectures.map((l) => {
                  if (l.id !== lectureId) return l;
                  const completed = l.durationSec > 0 && seconds >= l.durationSec * 0.9;
                  if (!l.watched && completed) newlyCompleted = true;
                  return {
                    ...l,
                    watchedSeconds: seconds,
                    watched: l.watched || completed,
                  };
                }),
              })),
            })),
          };
        });

        const completionPct = computeOverallCompletionFromBatches(nextBatches);
        const nextActivity = prev.dailyActivity.map((entry, idx) => {
          if (idx !== prev.dailyActivity.length - 1) return entry;
          return {
            ...entry,
            lectureMinutes: entry.lectureMinutes + 1,
            batchCompletionPct: completionPct,
            lecturesCompleted: entry.lecturesCompleted + (newlyCompleted ? 1 : 0),
          };
        });

        return {
          ...prev,
          batches: nextBatches,
          dailyActivity: nextActivity,
        };
      });
    },
    []
  );

  const handleUpdateLectureDuration = useCallback(
    (batchId: string, lectureId: string, durationSec: number) => {
      if (!Number.isFinite(durationSec) || durationSec <= 0) return;
      const rounded = Math.round(durationSec);
      setWorkspace((prev) => ({
        ...prev,
        batches: prev.batches.map((b) => {
          if (b.id !== batchId) return b;
          return {
            ...b,
            subjects: b.subjects.map((s) => ({
              ...s,
              chapters: s.chapters.map((c) => ({
                ...c,
                lectures: c.lectures.map((l) =>
                  l.id === lectureId && Math.abs(l.durationSec - rounded) > 1
                    ? { ...l, durationSec: rounded }
                    : l
                ),
              })),
            })),
          };
        }),
      }));
    },
    []
  );

  const handleUpdateLectureStreamUrl = useCallback(
    (
      batchId: string,
      lectureId: string,
      url: string,
      meta?: { sourceFileName?: string; durationSec?: number }
    ) => {
      const now = new Date().toISOString();
      setWorkspace((prev) => {
        let updatedBatchTitle = '';
        let updatedSubjectId: string | undefined;
        let updatedChapterId: string | undefined;
        let updatedLectureTitle: string | undefined;

        const nextBatches = prev.batches.map((b) => {
          if (b.id !== batchId) return b;
          updatedBatchTitle = b.title;
          return {
            ...b,
            updatedAt: now,
            subjects: b.subjects.map((s) => ({
              ...s,
              chapters: s.chapters.map((c) => ({
                ...c,
                lectures: c.lectures.map((l) => {
                  if (l.id !== lectureId) return l;
                  updatedSubjectId = s.id;
                  updatedChapterId = c.id;
                  updatedLectureTitle = l.title;
                  return {
                    ...l,
                    streamUrl: url,
                    sourceFileName: meta?.sourceFileName ?? l.sourceFileName,
                    durationSec:
                      meta?.durationSec && Number.isFinite(meta.durationSec) && meta.durationSec > 0
                        ? Math.round(meta.durationSec)
                        : l.durationSec,
                    updatedAt: now,
                  };
                }),
              })),
            })),
          };
        });

        const nextLastUploaded: LastUploadedSummary | undefined =
          isIdbMediaUrl(url) && updatedBatchTitle
            ? {
                batchId,
                subjectId: updatedSubjectId,
                chapterId: updatedChapterId,
                lectureId,
                batchTitle: updatedBatchTitle,
                lectureTitle: updatedLectureTitle,
                fileCount: 1,
                uploadedAt: now,
              }
            : prev.lastUploaded;

        return {
          ...prev,
          batches: nextBatches,
          lastUploaded: nextLastUploaded,
        };
      });
      notify(
        isIdbMediaUrl(url) ? 'Local video saved for offline playback' : 'Stream source updated',
        meta?.sourceFileName || url
      );
    },
    [notify]
  );

  const handleToggleLectureWatched = (batchId: string, lectureId: string) => {
    setWorkspace((prev) => {
      let deltaCompleted = 0;
      const nextBatches = prev.batches.map((b) => {
        if (b.id !== batchId) return b;
        return {
          ...b,
          subjects: b.subjects.map((s) => ({
            ...s,
            chapters: s.chapters.map((c) => ({
              ...c,
              lectures: c.lectures.map((l) => {
                if (l.id !== lectureId) return l;
                deltaCompleted = l.watched ? -1 : 1;
                return {
                  ...l,
                  watched: !l.watched,
                  watchedSeconds: !l.watched ? l.durationSec : 0,
                };
              }),
            })),
          })),
        };
      });

      const completionPct = computeOverallCompletionFromBatches(nextBatches);
      const nextActivity = prev.dailyActivity.map((entry, idx) => {
        if (idx !== prev.dailyActivity.length - 1) return entry;
        return {
          ...entry,
          batchCompletionPct: completionPct,
          lecturesCompleted: Math.max(0, entry.lecturesCompleted + deltaCompleted),
        };
      });

      return {
        ...prev,
        batches: nextBatches,
        dailyActivity: nextActivity,
      };
    });
  };

  const handleToggleLectureBookmark = (batchId: string, lectureId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      batches: prev.batches.map((b) => {
        if (b.id !== batchId) return b;
        return {
          ...b,
          subjects: b.subjects.map((s) => ({
            ...s,
            chapters: s.chapters.map((c) => ({
              ...c,
              lectures: c.lectures.map((l) =>
                l.id === lectureId ? { ...l, bookmarked: !l.bookmarked } : l
              ),
            })),
          })),
        };
      }),
    }));
  };

  const handleAddTimestampNote = (note: Omit<TimestampNote, 'id' | 'createdAt'>) => {
    const entry: TimestampNote = {
      ...note,
      id: `tn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setWorkspace((prev) => ({
      ...prev,
      timestampNotes: [entry, ...prev.timestampNotes],
    }));
    notify('Timestamp note saved');
  };

  const handleDeleteTimestampNote = (noteId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      timestampNotes: prev.timestampNotes.filter((n) => n.id !== noteId),
    }));
    notify('Note deleted', undefined, 'info');
  };

  const handleSaveDppScore = (dppId: string, scorePercent: number) => {
    setWorkspace((prev) => {
      const nextBatches = prev.batches.map((b) => ({
        ...b,
        subjects: b.subjects.map((s) => ({
          ...s,
          chapters: s.chapters.map((c) => ({
            ...c,
            dpps: c.dpps.map((d) =>
              d.id === dppId ? { ...d, completedScore: scorePercent } : d
            ),
          })),
        })),
      }));

      const scored: number[] = [];
      for (const b of nextBatches) {
        for (const s of b.subjects) {
          for (const c of s.chapters) {
            for (const d of c.dpps) {
              if (typeof d.completedScore === 'number') {
                scored.push(d.completedScore);
              }
            }
          }
        }
      }
      const avgScore =
        scored.length > 0
          ? Math.round(scored.reduce((a, v) => a + v, 0) / scored.length)
          : scorePercent;

      const nextActivity = prev.dailyActivity.map((entry, idx) => {
        if (idx !== prev.dailyActivity.length - 1) return entry;
        return {
          ...entry,
          avgDppScore: avgScore,
        };
      });

      return {
        ...prev,
        batches: nextBatches,
        dailyActivity: nextActivity,
      };
    });
    notify('DPP score recorded', `${scorePercent}%`);
  };

  const handleCreateBatch = (payload: {
    title: string;
    subtitle: string;
    exam: Exclude<ExamCategory, 'All'>;
    level: string;
    language: string;
    coverImage: string;
    accentColor?: string;
    subjectName: string;
    faculty: string;
    chapterTitle: string;
    initialLinksText: string;
  }) => {
    const now = new Date().toISOString();
    const parsed = payload.initialLinksText.trim()
      ? parseBulkInput(payload.initialLinksText, {
          stripTrackingParams: workspace.settings.stripTrackingParams,
          existingNormalizedUrls: new Set(),
          allowTitleOnly: true,
        }).filter((i) => i.isValid && !i.isDuplicateInInput)
      : [];

    const lectures: LectureItem[] = parsed.map((p, idx) => ({
      id: `lec-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      index: p.index || idx + 1,
      title: p.title,
      instructor: payload.faculty,
      durationSec: p.estimatedDurationSec,
      streamUrl: p.normalizedUrl,
      qualityOptions: ['1080p', '720p', '480p'],
      watched: false,
      watchedSeconds: 0,
      bookmarked: false,
      keyTopics: [payload.chapterTitle],
      updatedAt: now,
    }));

    const newBatch: Batch = {
      id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: payload.title,
      subtitle: payload.subtitle,
      exam: payload.exam,
      level: payload.level,
      language: payload.language,
      coverImage: payload.coverImage,
      enrolled: true,
      archived: false,
      accentColor: payload.accentColor,
      createdAt: now,
      updatedAt: now,
      announcements: [],
      subjects: [
        {
          id: `subj-${Date.now()}`,
          name: payload.subjectName,
          faculty: payload.faculty,
          chapters: [
            {
              id: `ch-${Date.now()}`,
              index: 1,
              title: payload.chapterTitle,
              lectures,
              notes: [],
              dpps: [],
            },
          ],
        },
      ],
    };

    setWorkspace((prev) => ({
      ...prev,
      batches: [newBatch, ...prev.batches],
    }));
    setIsBatchModalOpen(false);
    notify('Custom batch created', `${newBatch.title} (${lectures.length} lectures)`);
    navigateToHash(`#batch/${encodeURIComponent(newBatch.id)}`);
  };

  const handleUpdateBatchAccentColor = (batchId: string, accentColor?: string) => {
    setWorkspace((prev) => ({
      ...prev,
      batches: prev.batches.map((b) =>
        b.id === batchId
          ? { ...b, accentColor, updatedAt: new Date().toISOString() }
          : b
      ),
    }));
    notify(
      accentColor ? 'Batch accent color updated' : 'Batch accent color cleared',
      undefined,
      'info'
    );
  };

  const handleDeleteBatch = (batchId: string) => {
    const target = workspace.batches.find((b) => b.id === batchId);
    if (target) {
      const urls: string[] = [];
      for (const s of target.subjects) {
        for (const c of s.chapters) {
          for (const l of c.lectures) {
            if (isIdbMediaUrl(l.streamUrl)) {
              urls.push(l.streamUrl);
            }
          }
        }
      }
      if (urls.length > 0) {
        void deleteMediaByUrls(urls);
      }
    }
    setWorkspace((prev) => ({
      ...prev,
      batches: prev.batches.filter((b) => b.id !== batchId),
      lastWatched:
        prev.lastWatched?.batchId === batchId ? undefined : prev.lastWatched,
      lastUploaded:
        prev.lastUploaded?.batchId === batchId ? undefined : prev.lastUploaded,
    }));
    if (parsedRoute.batchId === batchId) {
      navigateToHash('#batches');
    }
    if (target) notify('Batch deleted', target.title, 'info');
  };

  const handleImportLectures = (payload: {
    mode: 'existing' | 'new';
    targetBatchId?: string;
    targetSubjectId?: string;
    targetChapterId?: string;
    newChapterTitleForExisting?: string;
    newBatchTitle?: string;
    newBatchExam?: Exclude<ExamCategory, 'All'>;
    newSubjectName?: string;
    newChapterTitle?: string;
    items: ParsedPreviewItem[];
  }) => {
    const now = new Date().toISOString();

    if (payload.mode === 'existing' && payload.targetBatchId) {
      const targetBatch = workspace.batches.find((b) => b.id === payload.targetBatchId);
      const targetTitle = targetBatch?.title || 'Batch';
      const customChapterTitle = payload.newChapterTitleForExisting?.trim();
      const firstAddedId = `lec-${Date.now()}-0-${Math.random().toString(36).slice(2, 6)}`;

      setWorkspace((prev) => {
        let resolvedFirstId = firstAddedId;
        let resolvedSubjectIdOut = payload.targetSubjectId;
        let resolvedChapterIdOut = payload.targetChapterId;

        const nextBatches = prev.batches.map((b) => {
          if (b.id !== payload.targetBatchId) return b;
          const fallbackSubjectId = b.subjects[0]?.id;
          const resolvedSubjectId =
            b.subjects.some((s) => s.id === payload.targetSubjectId)
              ? payload.targetSubjectId
              : fallbackSubjectId;
          resolvedSubjectIdOut = resolvedSubjectId;

          const buildLectures = (facultyName: string, chapterLabel: string, baseIdx: number): LectureItem[] =>
            payload.items.map((p, idx) => {
              const id =
                idx === 0
                  ? firstAddedId
                  : `lec-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
              return {
                id,
                index: baseIdx + idx + 1,
                title: p.title,
                instructor: facultyName,
                durationSec: p.estimatedDurationSec,
                streamUrl: p.normalizedUrl,
                sourceFileName: p.sourceFileName,
                qualityOptions: ['1080p', '720p', '480p'],
                watched: false,
                watchedSeconds: 0,
                bookmarked: false,
                keyTopics: [chapterLabel],
                updatedAt: now,
              };
            });

          if (b.subjects.length === 0) {
            const chapterLabel = customChapterTitle || 'Ch 01: Imported Module';
            const newSubjId = `subj-${Date.now()}`;
            const newChId = `ch-${Date.now()}`;
            resolvedSubjectIdOut = newSubjId;
            resolvedChapterIdOut = newChId;
            const built = buildLectures('Course Faculty', chapterLabel, 0);
            resolvedFirstId = built[0]?.id || firstAddedId;
            return {
              ...b,
              updatedAt: now,
              subjects: [
                {
                  id: newSubjId,
                  name: 'General',
                  faculty: 'Course Faculty',
                  chapters: [
                    {
                      id: newChId,
                      index: 1,
                      title: chapterLabel,
                      lectures: built,
                      notes: [],
                      dpps: [],
                    },
                  ],
                },
              ],
            };
          }

          return {
            ...b,
            updatedAt: now,
            subjects: b.subjects.map((s) => {
              if (s.id !== resolvedSubjectId) return s;

              if (customChapterTitle || s.chapters.length === 0) {
                const chapterTitle = customChapterTitle || 'Ch 01: Imported Module';
                const newChId = `ch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                resolvedChapterIdOut = newChId;
                const built = buildLectures(s.faculty, chapterTitle, 0);
                resolvedFirstId = built[0]?.id || firstAddedId;
                const newChapter = {
                  id: newChId,
                  index: s.chapters.length + 1,
                  title: chapterTitle,
                  lectures: built,
                  notes: [],
                  dpps: [],
                };
                return {
                  ...s,
                  chapters: [...s.chapters, newChapter],
                };
              }

              const resolvedChapterId = s.chapters.some(
                (c) => c.id === payload.targetChapterId
              )
                ? payload.targetChapterId
                : s.chapters[0].id;
              resolvedChapterIdOut = resolvedChapterId;

              return {
                ...s,
                chapters: s.chapters.map((c) => {
                  if (c.id !== resolvedChapterId) return c;
                  const baseIdx = c.lectures.length;
                  const added = buildLectures(s.faculty, c.title, baseIdx);
                  resolvedFirstId = added[0]?.id || firstAddedId;
                  return {
                    ...c,
                    lectures: [...c.lectures, ...added],
                  };
                }),
              };
            }),
          };
        });

        const hasUploadedFiles = payload.items.some((p) => isIdbMediaUrl(p.normalizedUrl));
        const nextLastUploaded: LastUploadedSummary | undefined =
          hasUploadedFiles && payload.targetBatchId
            ? {
                batchId: payload.targetBatchId,
                subjectId: resolvedSubjectIdOut,
                chapterId: resolvedChapterIdOut,
                lectureId: resolvedFirstId,
                batchTitle: targetTitle,
                lectureTitle: payload.items[0]?.title,
                fileCount: payload.items.length,
                uploadedAt: now,
              }
            : prev.lastUploaded;

        return {
          ...prev,
          batches: nextBatches,
          lastUploaded: nextLastUploaded,
        };
      });
      notify(`Imported ${payload.items.length} lecture(s)`, targetTitle);
      setParserTargetBatchId(null);
      navigateToHash(`#batch/${encodeURIComponent(payload.targetBatchId)}`);
    } else {
      const batchId = `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const subjId = `subj-${Date.now()}`;
      const chId = `ch-${Date.now()}`;
      const lectures: LectureItem[] = payload.items.map((p, idx) => ({
        id: `lec-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        index: idx + 1,
        title: p.title,
        instructor: 'Course Faculty',
        durationSec: p.estimatedDurationSec,
        streamUrl: p.normalizedUrl,
        sourceFileName: p.sourceFileName,
        qualityOptions: ['1080p', '720p', '480p'],
        watched: false,
        watchedSeconds: 0,
        bookmarked: false,
        keyTopics: [payload.newChapterTitle || 'Ch 01: Imported Module'],
        updatedAt: now,
      }));
      const created: Batch = {
        id: batchId,
        title: payload.newBatchTitle || 'Imported Study Batch',
        subtitle: 'Custom playlist imported via Bulk Link Parser.',
        exam: payload.newBatchExam || 'JEE',
        level: 'Self-Paced',
        language: 'English',
        coverImage: '/src/assets/images/course_systems_cloud_1795792269067.jpg',
        enrolled: true,
        archived: false,
        createdAt: now,
        updatedAt: now,
        announcements: [],
        subjects: [
          {
            id: subjId,
            name: payload.newSubjectName || 'General',
            faculty: 'Course Faculty',
            chapters: [
              {
                id: chId,
                index: 1,
                title: payload.newChapterTitle || 'Ch 01: Imported Module',
                lectures,
                notes: [],
                dpps: [],
              },
            ],
          },
        ],
      };
      const hasUploadedFiles = payload.items.some((p) => isIdbMediaUrl(p.normalizedUrl));
      setWorkspace((prev) => ({
        ...prev,
        batches: [created, ...prev.batches],
        lastUploaded: hasUploadedFiles
          ? {
              batchId,
              subjectId: subjId,
              chapterId: chId,
              lectureId: lectures[0]?.id,
              batchTitle: created.title,
              lectureTitle: lectures[0]?.title,
              fileCount: lectures.length,
              uploadedAt: now,
            }
          : prev.lastUploaded,
      }));
      notify('New batch created', `${created.title} (${lectures.length} lectures)`);
      navigateToHash(`#batch/${encodeURIComponent(created.id)}`);
    }
  };

  const handleConfirmDropImport = useCallback(
    (payload: DropImportCommitPayload) => {
      const now = new Date().toISOString();
      const baseTs = Date.now();

      if (payload.mode === 'new') {
        const batchId = `batch-${baseTs}-${Math.random().toString(36).slice(2, 6)}`;
        const subjectMap = new Map<
          string,
          { id: string; name: string; chapterMap: Map<string, LectureItem[]> }
        >();

        payload.lectures.forEach((item, idx) => {
          const sName = item.subjectName || 'General';
          const cTitle = item.chapterTitle || 'Uploaded Lectures';
          let subjEntry = subjectMap.get(sName);
          if (!subjEntry) {
            subjEntry = {
              id: `subj-${baseTs}-${subjectMap.size}-${Math.random().toString(36).slice(2, 5)}`,
              name: sName,
              chapterMap: new Map(),
            };
            subjectMap.set(sName, subjEntry);
          }
          let lecList = subjEntry.chapterMap.get(cTitle);
          if (!lecList) {
            lecList = [];
            subjEntry.chapterMap.set(cTitle, lecList);
          }
          lecList.push({
            id: `lec-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            index: lecList.length + 1,
            title: item.title,
            instructor: payload.faculty,
            durationSec: item.durationSec > 0 ? Math.round(item.durationSec) : 0,
            streamUrl: item.streamUrl,
            sourceFileName: item.sourceFileName,
            qualityOptions: ['1080p', '720p', '480p'],
            watched: false,
            watchedSeconds: 0,
            bookmarked: false,
            keyTopics: [cTitle],
            updatedAt: now,
          });
        });

        const subjects = Array.from(subjectMap.values()).map((subj) => ({
          id: subj.id,
          name: subj.name,
          faculty: payload.faculty,
          chapters: Array.from(subj.chapterMap.entries()).map(([chTitle, lecs], chIdx) => ({
            id: `ch-${baseTs}-${subj.id}-${chIdx}-${Math.random().toString(36).slice(2, 5)}`,
            index: chIdx + 1,
            title: chTitle,
            lectures: lecs,
            notes: [],
            dpps: [],
          })),
        }));

        const firstSubject = subjects[0];
        const firstChapter = firstSubject?.chapters[0];
        const firstLecture = firstChapter?.lectures[0];

        const created: Batch = {
          id: batchId,
          title: payload.newBatchTitle,
          subtitle: `Uploaded ${payload.lectures.length} local video lecture${payload.lectures.length === 1 ? '' : 's'} (saved offline).`,
          exam: payload.newBatchExam,
          level: 'Local Upload',
          language: 'English',
          coverImage: '/src/assets/images/course_systems_cloud_1795792269067.jpg',
          enrolled: true,
          archived: false,
          accentColor: payload.accentColor,
          createdAt: now,
          updatedAt: now,
          announcements: [],
          subjects,
        };

        setWorkspace((prev) => ({
          ...prev,
          batches: [created, ...prev.batches],
          lastUploaded: {
            batchId,
            subjectId: firstSubject?.id,
            chapterId: firstChapter?.id,
            lectureId: firstLecture?.id,
            batchTitle: created.title,
            lectureTitle: firstLecture?.title,
            fileCount: payload.lectures.length,
            uploadedAt: now,
          },
        }));

        setPendingDropScan(null);
        notify('Uploaded batch saved', `${created.title} (${payload.lectures.length} lectures)`);
        navigateToHash(`#batch/${encodeURIComponent(batchId)}`);
        return;
      }

      // Add to existing batch
      if (!payload.targetBatchId) {
        setPendingDropScan(null);
        return;
      }

      const targetBatchId = payload.targetBatchId;
      const targetBatch = workspace.batches.find((b) => b.id === targetBatchId);
      const targetTitle = targetBatch?.title || 'Batch';

      let firstSubjOut = payload.targetSubjectId;
      let firstChapOut = payload.targetChapterId;
      let firstLecIdOut: string | undefined;
      let firstLecTitleOut: string | undefined = payload.lectures[0]?.title;

      setWorkspace((prev) => {
        const nextBatches = prev.batches.map((b) => {
          if (b.id !== targetBatchId) return b;

          if (payload.preserveFolderStructure) {
            const nextSubjects = b.subjects.map((s) => ({
              ...s,
              chapters: s.chapters.map((c) => ({ ...c, lectures: [...c.lectures] })),
            }));

            payload.lectures.forEach((item, idx) => {
              const desiredSubj =
                item.subjectName && item.subjectName !== 'General'
                  ? item.subjectName
                  : nextSubjects[0]?.name || 'General';
              let subj = nextSubjects.find(
                (s) => s.name.toLowerCase() === desiredSubj.toLowerCase()
              );
              if (!subj) {
                subj = {
                  id: `subj-${baseTs}-${nextSubjects.length}-${Math.random().toString(36).slice(2, 5)}`,
                  name: desiredSubj,
                  faculty: payload.faculty || 'Course Faculty',
                  chapters: [],
                };
                nextSubjects.push(subj);
              }

              const desiredChap = item.chapterTitle || 'Uploaded Lectures';
              let chap = subj.chapters.find(
                (c) => c.title.toLowerCase() === desiredChap.toLowerCase()
              );
              if (!chap) {
                chap = {
                  id: `ch-${baseTs}-${subj.chapters.length}-${Math.random().toString(36).slice(2, 5)}`,
                  index: subj.chapters.length + 1,
                  title: desiredChap,
                  lectures: [],
                  notes: [],
                  dpps: [],
                };
                subj.chapters.push(chap);
              }

              const lecId = `lec-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
              if (!firstLecIdOut) {
                firstSubjOut = subj.id;
                firstChapOut = chap.id;
                firstLecIdOut = lecId;
                firstLecTitleOut = item.title;
              }
              chap.lectures.push({
                id: lecId,
                index: chap.lectures.length + 1,
                title: item.title,
                instructor: subj.faculty,
                durationSec: item.durationSec > 0 ? Math.round(item.durationSec) : 0,
                streamUrl: item.streamUrl,
                sourceFileName: item.sourceFileName,
                qualityOptions: ['1080p', '720p', '480p'],
                watched: false,
                watchedSeconds: 0,
                bookmarked: false,
                keyTopics: [chap.title],
                updatedAt: now,
              });
            });

            return {
              ...b,
              archived: false,
              updatedAt: now,
              subjects: nextSubjects,
            };
          }

          // Flat addition into selected subject + chapter
          if (b.subjects.length === 0) {
            const newSubjId = `subj-${baseTs}`;
            const newChId = `ch-${baseTs}`;
            const built: LectureItem[] = payload.lectures.map((item, idx) => ({
              id: `lec-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
              index: idx + 1,
              title: item.title,
              instructor: payload.faculty || 'Course Faculty',
              durationSec: item.durationSec > 0 ? Math.round(item.durationSec) : 0,
              streamUrl: item.streamUrl,
              sourceFileName: item.sourceFileName,
              qualityOptions: ['1080p', '720p', '480p'],
              watched: false,
              watchedSeconds: 0,
              bookmarked: false,
              keyTopics: ['Uploaded Lectures'],
              updatedAt: now,
            }));
            firstSubjOut = newSubjId;
            firstChapOut = newChId;
            firstLecIdOut = built[0]?.id;
            return {
              ...b,
              archived: false,
              updatedAt: now,
              subjects: [
                {
                  id: newSubjId,
                  name: 'General',
                  faculty: payload.faculty || 'Course Faculty',
                  chapters: [
                    {
                      id: newChId,
                      index: 1,
                      title: 'Uploaded Lectures',
                      lectures: built,
                      notes: [],
                      dpps: [],
                    },
                  ],
                },
              ],
            };
          }

          const resolvedSubjId = b.subjects.some((s) => s.id === payload.targetSubjectId)
            ? payload.targetSubjectId
            : b.subjects[0].id;
          firstSubjOut = resolvedSubjId;

          return {
            ...b,
            archived: false,
            updatedAt: now,
            subjects: b.subjects.map((s) => {
              if (s.id !== resolvedSubjId) return s;
              if (s.chapters.length === 0) {
                const newChId = `ch-${baseTs}`;
                const built: LectureItem[] = payload.lectures.map((item, idx) => ({
                  id: `lec-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                  index: idx + 1,
                  title: item.title,
                  instructor: s.faculty,
                  durationSec: item.durationSec > 0 ? Math.round(item.durationSec) : 0,
                  streamUrl: item.streamUrl,
                  sourceFileName: item.sourceFileName,
                  qualityOptions: ['1080p', '720p', '480p'],
                  watched: false,
                  watchedSeconds: 0,
                  bookmarked: false,
                  keyTopics: ['Uploaded Lectures'],
                  updatedAt: now,
                }));
                firstChapOut = newChId;
                firstLecIdOut = built[0]?.id;
                return {
                  ...s,
                  chapters: [
                    {
                      id: newChId,
                      index: 1,
                      title: 'Uploaded Lectures',
                      lectures: built,
                      notes: [],
                      dpps: [],
                    },
                  ],
                };
              }

              const resolvedChapId = s.chapters.some((c) => c.id === payload.targetChapterId)
                ? payload.targetChapterId
                : s.chapters[0].id;
              firstChapOut = resolvedChapId;

              return {
                ...s,
                chapters: s.chapters.map((c) => {
                  if (c.id !== resolvedChapId) return c;
                  const baseIdx = c.lectures.length;
                  const added: LectureItem[] = payload.lectures.map((item, idx) => ({
                    id: `lec-${baseTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                    index: baseIdx + idx + 1,
                    title: item.title,
                    instructor: s.faculty,
                    durationSec: item.durationSec > 0 ? Math.round(item.durationSec) : 0,
                    streamUrl: item.streamUrl,
                    sourceFileName: item.sourceFileName,
                    qualityOptions: ['1080p', '720p', '480p'],
                    watched: false,
                    watchedSeconds: 0,
                    bookmarked: false,
                    keyTopics: [c.title],
                    updatedAt: now,
                  }));
                  firstLecIdOut = added[0]?.id;
                  return {
                    ...c,
                    lectures: [...c.lectures, ...added],
                  };
                }),
              };
            }),
          };
        });

        return {
          ...prev,
          batches: nextBatches,
          lastUploaded: {
            batchId: targetBatchId,
            subjectId: firstSubjOut,
            chapterId: firstChapOut,
            lectureId: firstLecIdOut,
            batchTitle: targetTitle,
            lectureTitle: firstLecTitleOut,
            fileCount: payload.lectures.length,
            uploadedAt: now,
          },
        };
      });

      setPendingDropScan(null);
      notify(
        `Added ${payload.lectures.length} lecture${payload.lectures.length === 1 ? '' : 's'}`,
        targetTitle
      );
      navigateToHash(`#batch/${encodeURIComponent(targetBatchId)}`);
    },
    [workspace.batches, notify, navigateToHash]
  );

  // Global drag-and-drop file & folder upload anywhere on the website
  useEffect(() => {
    const hasDraggedFiles = (dt: DataTransfer | null): boolean =>
      Boolean(dt && Array.from(dt.types || []).includes('Files'));

    const resetDragState = () => {
      globalDragCounterRef.current = 0;
      setIsGlobalDraggingFiles(false);
    };

    const onDragEnter = (e: DragEvent) => {
      if (!hasDraggedFiles(e.dataTransfer)) return;
      e.preventDefault();
      globalDragCounterRef.current += 1;
      setIsGlobalDraggingFiles(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasDraggedFiles(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasDraggedFiles(e.dataTransfer)) return;
      globalDragCounterRef.current = Math.max(0, globalDragCounterRef.current - 1);
      if (globalDragCounterRef.current === 0) {
        setIsGlobalDraggingFiles(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasDraggedFiles(e.dataTransfer)) return;
      e.preventDefault();
      resetDragState();
      if (!e.dataTransfer) return;
      const captured = captureDropPayloadSync(e.dataTransfer);
      void (async () => {
        const scanned = await scanCapturedDropPayload(captured);
        if (scanned.videoFiles.length > 0) {
          setPendingDropScan(scanned);
          return;
        }
        if (scanned.textFiles.length > 0) {
          let combined = '';
          for (const tf of scanned.textFiles) {
            if (tf.size <= 2_000_000) {
              const txt = await tf.text();
              combined += (combined ? '\n' : '') + txt;
            }
          }
          if (combined.trim()) {
            const preview = parseBulkInput(combined, {
              stripTrackingParams: workspace.settings.stripTrackingParams,
              existingNormalizedUrls: new Set(),
              allowTitleOnly: false,
            }).filter((item) => item.isValid && !item.isDuplicateInInput);
            if (preview.length > 0) {
              handleImportLectures({
                mode: 'new',
                newBatchTitle:
                  scanned.rootFolderName ||
                  scanned.textFiles[0].name.replace(/\.[^.]+$/, ''),
                newBatchExam: 'JEE',
                newSubjectName: 'General',
                newChapterTitle: 'Imported Playlist',
                items: preview,
              });
              return;
            }
          }
        }
        notify(
          'No supported video files detected',
          'Drop .mp4, .ts, .mkv, .webm, .mov, .m3u8 files or folders containing lectures.',
          'warning'
        );
      })();
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', resetDragState, true);
    window.addEventListener('drop', onDrop, false);
    window.addEventListener('dragend', resetDragState);
    window.addEventListener('blur', resetDragState);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', resetDragState, true);
      window.removeEventListener('drop', onDrop, false);
      window.removeEventListener('dragend', resetDragState);
      window.removeEventListener('blur', resetDragState);
    };
  }, [workspace.settings.stripTrackingParams, notify]);

  const handleReorderLectures = (
    batchId: string,
    subjectId: string,
    chapterId: string,
    fromLectureId: string,
    toLectureId: string
  ) => {
    if (fromLectureId === toLectureId) return;
    const now = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      batches: prev.batches.map((b) => {
        if (b.id !== batchId) return b;
        return {
          ...b,
          updatedAt: now,
          subjects: b.subjects.map((s) => {
            if (s.id !== subjectId) return s;
            return {
              ...s,
              chapters: s.chapters.map((c) => {
                if (c.id !== chapterId) return c;
                const fromIdx = c.lectures.findIndex((l) => l.id === fromLectureId);
                const toIdx = c.lectures.findIndex((l) => l.id === toLectureId);
                if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return c;
                const nextLectures = [...c.lectures];
                const [moved] = nextLectures.splice(fromIdx, 1);
                nextLectures.splice(toIdx, 0, moved);
                const reindexed = nextLectures.map((l, idx) => ({
                  ...l,
                  index: idx + 1,
                }));
                return {
                  ...c,
                  lectures: reindexed,
                };
              }),
            };
          }),
        };
      }),
    }));
    notify('Lecture order updated', 'Index numbers recalculated automatically.', 'info');
  };

  const handleAddNoteToChapter = useCallback(
    (
      batchId: string,
      subjectId: string,
      chapterId: string,
      noteData: {
        title: string;
        type: NoteSheet['type'];
        pages: number;
        url: string;
        summaryPoints: string[];
        formulas: string[];
      }
    ) => {
      const now = new Date().toISOString();
      const newNote: NoteSheet = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: noteData.title,
        type: noteData.type,
        pages: noteData.pages,
        url: noteData.url || 'https://cdn.vidcloud-study.local/notes/generic.pdf',
        summaryPoints: noteData.summaryPoints,
        formulas: noteData.formulas,
        updatedAt: now,
      };

      setWorkspace((prev) => ({
        ...prev,
        batches: prev.batches.map((b) => {
          if (b.id !== batchId) return b;
          return {
            ...b,
            updatedAt: now,
            subjects: b.subjects.map((s) => {
              if (s.id !== subjectId) return s;
              return {
                ...s,
                chapters: s.chapters.map((c) => {
                  if (c.id !== chapterId) return c;
                  return {
                    ...c,
                    notes: [newNote, ...c.notes],
                  };
                }),
              };
            }),
          };
        }),
      }));
      notify('Note sheet added successfully', newNote.title);
    },
    [notify]
  );

  const handleAddDppPdfToChapter = useCallback(
    (
      batchId: string,
      subjectId: string,
      chapterId: string,
      dppData: {
        title: string;
        difficulty: DppSet['difficulty'];
        questions: DppSet['questions'];
        url?: string;
        pages?: number;
      }
    ) => {
      const now = new Date().toISOString();
      const newDpp: DppSet = {
        id: `dpp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: dppData.title,
        difficulty: dppData.difficulty,
        questions: dppData.questions,
        updatedAt: now,
      };

      setWorkspace((prev) => ({
        ...prev,
        batches: prev.batches.map((b) => {
          if (b.id !== batchId) return b;
          return {
            ...b,
            updatedAt: now,
            subjects: b.subjects.map((s) => {
              if (s.id !== subjectId) return s;
              return {
                ...s,
                chapters: s.chapters.map((c) => {
                  if (c.id !== chapterId) return c;
                  return {
                    ...c,
                    dpps: [newDpp, ...c.dpps],
                  };
                }),
              };
            }),
          };
        }),
      }));
      notify('DPP PDF & Interactive Quiz generated & added!', newDpp.title);
    },
    [notify]
  );

  const handleGenerateAiDppQuiz = useCallback(
    async (
      batchId: string,
      subjectId: string,
      chapterId: string,
      dppTitle: string,
      subjectName: string,
      chapterTitle: string,
      contentPrompt?: string
    ) => {
      try {
        notify('Generating AI DPP Quiz...', 'Gemini is building 5 practice questions from DPP PDF', 'info');
        const res = await fetch('/api/generate-dpp-quiz', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dppTitle, chapterTitle, subjectName, contentPrompt }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to generate quiz from server');
        }
        const data = await res.json();
        if (!data.questions || data.questions.length === 0) {
          throw new Error('Generated quiz contained no questions');
        }

        handleAddDppPdfToChapter(batchId, subjectId, chapterId, {
          title: data.title || dppTitle,
          difficulty: (data.difficulty as any) || 'Moderate',
          questions: data.questions.map((q: any, i: number) => ({
            id: `q-${Date.now()}-${i}`,
            prompt: q.prompt,
            options: q.options,
            correctIndex: q.correctIndex,
            explanation: q.explanation,
          })),
          pages: Math.max(2, data.questions.length * 2),
        });
      } catch (err: any) {
        console.error(err);
        notify('AI Generation Failed', err.message || 'Could not generate DPP quiz', 'error');
      }
    },
    [handleAddDppPdfToChapter, notify]
  );

  const handleQuickAddLectureToChapter = (
    batchId: string,
    subjectId: string,
    chapterId: string,
    input: { title: string; streamUrl: string; sourceFileName?: string; durationSec?: number }
  ) => {
    const now = new Date().toISOString();
    const newId = `lec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const targetBatchTitle =
      workspace.batches.find((b) => b.id === batchId)?.title || 'Study Batch';

    setWorkspace((prev) => ({
      ...prev,
      batches: prev.batches.map((b) => {
        if (b.id !== batchId) return b;
        return {
          ...b,
          updatedAt: now,
          subjects: b.subjects.map((s) => {
            if (s.id !== subjectId) return s;
            return {
              ...s,
              chapters: s.chapters.map((c) => {
                if (c.id !== chapterId) return c;
                const nextIndex = c.lectures.length + 1;
                const added: LectureItem = {
                  id: newId,
                  index: nextIndex,
                  title: input.title,
                  instructor: s.faculty,
                  durationSec:
                    input.durationSec && Number.isFinite(input.durationSec) && input.durationSec > 0
                      ? Math.round(input.durationSec)
                      : 0,
                  streamUrl: input.streamUrl,
                  sourceFileName: input.sourceFileName,
                  qualityOptions: ['1080p', '720p', '480p'],
                  watched: false,
                  watchedSeconds: 0,
                  bookmarked: false,
                  keyTopics: [c.title],
                  updatedAt: now,
                };
                return {
                  ...c,
                  lectures: [...c.lectures, added],
                };
              }),
            };
          }),
        };
      }),
      lastUploaded:
        isIdbMediaUrl(input.streamUrl) || Boolean(input.sourceFileName)
          ? {
              batchId,
              subjectId,
              chapterId,
              lectureId: newId,
              batchTitle: targetBatchTitle,
              lectureTitle: input.title,
              fileCount: 1,
              uploadedAt: now,
            }
          : prev.lastUploaded,
    }));
    notify('Lecture added to chapter', input.title);
    return newId;
  };

  const handleUpdateSettings = (patch: Partial<StudySettings>) => {
    setWorkspace((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const handleExportBackup = () => {
    const filename = `vidcloud-study-backup-${new Date().toISOString().slice(0, 10)}.json`;
    triggerFileDownload(JSON.stringify(workspace, null, 2), filename, 'application/json');
    notify('Backup exported', filename);
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = validateImportedWorkspace(JSON.parse(text));
      if (!parsed) {
        notify('Invalid backup file', 'Expected a VidCloud Study JSON backup.', 'error');
        return;
      }
      setWorkspace(parsed);
      notify('Backup restored', `${parsed.batches.length} batches loaded.`);
    } catch {
      notify('Failed to parse JSON', 'Please choose a valid JSON backup file.', 'error');
    }
  };

  const handleResetSampleData = () => {
    const fresh = createSampleWorkspace();
    void clearAllStoredMedia();
    saveLastHash('#batches');
    setWorkspace((prev) => ({
      ...fresh,
      settings: { ...fresh.settings, theme: prev.settings.theme },
    }));
    navigateToHash('#batches');
    notify('Workspace reset', 'Restored sample study batches, notes, and DPPs.');
  };

  const handleCopyLink = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      notify(label, url);
    } catch {
      notify('Clipboard unavailable', 'Unable to access browser clipboard.', 'warning');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#09090B] text-slate-900 dark:text-zinc-100">
      {/* Top Header Bar (Reference Screenshot 1 & 2) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-zinc-800/80 bg-white/90 dark:bg-[#09090B]/95 backdrop-blur">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <a
            href="#batches"
            onClick={(e) => {
              e.preventDefault();
              navigateToHash('#batches');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-full bg-indigo-600/15 border border-indigo-500/40 flex items-center justify-center text-indigo-600 dark:text-indigo-400 font-display font-bold text-sm">
              V
            </span>
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white">
              VidCloud Study
            </span>
          </a>

          {/* Right Circular Action Icon Cluster (Reference Screenshot 1) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigateToHash('#batches');
                setTimeout(() => searchInputRef.current?.focus(), 60);
              }}
              title="Search batches (/)"
              aria-label="Search batches"
              className="w-9 h-9 rounded-full border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0F1015] text-slate-600 dark:text-zinc-300 hover:border-indigo-500/50 hover:text-indigo-500 flex items-center justify-center transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => navigateToHash('#dashboard')}
              title="Study Analytics"
              aria-label="Study Analytics"
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${
                parsedRoute.route === 'dashboard'
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0F1015] text-slate-600 dark:text-zinc-300 hover:border-indigo-500/50'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => navigateToHash('#schedule')}
              title="Today Schedule"
              aria-label="Today Schedule"
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${
                parsedRoute.route === 'schedule'
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0F1015] text-slate-600 dark:text-zinc-300 hover:border-indigo-500/50'
              }`}
            >
              <Clock className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => navigateToHash('#my-batches')}
              title={`Favorite Batches (${navCounts.favoritesCount})`}
              aria-label="Favorite Batches"
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${
                parsedRoute.route === 'my-batches'
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0F1015] text-slate-600 dark:text-zinc-300 hover:border-indigo-500/50'
              }`}
            >
              <Heart className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({
                  theme: workspace.settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              title={`Switch to ${workspace.settings.theme === 'dark' ? 'light' : 'dark'} mode`}
              aria-label="Toggle color theme"
              className="w-9 h-9 rounded-full border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0F1015] text-slate-600 dark:text-zinc-300 hover:border-indigo-500/50 flex items-center justify-center transition-colors"
            >
              {workspace.settings.theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5 pb-20 md:pb-10">
        {/* Bordered Action Toolbar Strip (Reference Screenshot 1 & 2) */}
        {parsedRoute.route !== 'watch' && (
          <nav
            aria-label="Workspace toolbar"
            className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-2 flex items-center gap-2 overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => navigateToHash('#batches')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                parsedRoute.route === 'batches' || parsedRoute.route === 'batch'
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-950/30'
                  : 'border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              <span>Home</span>
            </button>

            <button
              type="button"
              onClick={() => setIsBatchModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Batches</span>
            </button>

            <button
              type="button"
              onClick={() => navigateToHash('#dashboard')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                parsedRoute.route === 'dashboard'
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Analytics</span>
            </button>

            <button
              type="button"
              onClick={() => navigateToHash('#archived')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                parsedRoute.route === 'archived'
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Archived ({navCounts.archivedCount})</span>
            </button>

            <button
              type="button"
              onClick={() => navigateToHash('#schedule')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                parsedRoute.route === 'schedule'
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Schedule</span>
            </button>

            <button
              type="button"
              onClick={() => navigateToHash('#bookmarks')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                parsedRoute.route === 'bookmarks'
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Saved ({navCounts.bookmarks})</span>
            </button>

            <button
              type="button"
              onClick={() => navigateToHash('#parser')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                parsedRoute.route === 'parser'
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
              }`}
            >
              <FileInput className="w-3.5 h-3.5" />
              <span>Import Links</span>
            </button>

            <input
              ref={folderInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  const scanned = scanFileListWithPaths(e.target.files);
                  if (scanned.videoFiles.length > 0) {
                    setPendingDropScan(scanned);
                  } else {
                    notify(
                      'No supported video files in folder',
                      'Choose a folder containing .mp4, .ts, .mkv, .webm, .mov, or .m3u8 files.',
                      'warning'
                    );
                  }
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              title="Upload a folder of lectures (or drag & drop folders anywhere)"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderUp className="w-3.5 h-3.5" />
              <span>Upload Folder</span>
            </button>

            <button
              type="button"
              onClick={() => navigateToHash('#settings')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                parsedRoute.route === 'settings'
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
          </nav>
        )}

        {/* Active Route Viewport */}
        {(parsedRoute.route === 'batches' ||
          parsedRoute.route === 'my-batches' ||
          parsedRoute.route === 'archived') && (
          <BatchesView
            activeTab={catalogTab}
            onChangeTab={handleCatalogTabChange}
            batches={workspace.batches}
            lastWatched={workspace.lastWatched}
            lastUploaded={workspace.lastUploaded}
            searchInputRef={searchInputRef}
            onOpenBatch={(id) => navigateToHash(`#batch/${encodeURIComponent(id)}`)}
            onWatchLecture={handleWatchLecture}
            onToggleEnroll={handleToggleEnroll}
            onToggleArchive={handleToggleArchive}
            onOpenExport={(batch) => setExportingBatch(batch)}
            onDeleteBatch={handleDeleteBatch}
          />
        )}

        {parsedRoute.route === 'dashboard' && (
          <DashboardView
            batches={workspace.batches}
            dailyActivity={workspace.dailyActivity}
            theme={workspace.settings.theme}
            onOpenBatch={(id) => navigateToHash(`#batch/${encodeURIComponent(id)}`)}
            onWatchLecture={handleWatchLecture}
            onExploreBatches={() => navigateToHash('#batches')}
          />
        )}

        {parsedRoute.route === 'batch' && activeBatch && (
          <BatchDetailView
            batch={activeBatch}
            onBack={() => navigateToHash('#batches')}
            onToggleEnroll={handleToggleEnroll}
            onToggleArchive={handleToggleArchive}
            onUpdateAccentColor={handleUpdateBatchAccentColor}
            onWatchLecture={handleWatchLecture}
            onToggleLectureWatched={handleToggleLectureWatched}
            onReorderLectures={handleReorderLectures}
            onQuickAddLecture={handleQuickAddLectureToChapter}
            onAddNote={handleAddNoteToChapter}
            onAddDppPdf={handleAddDppPdfToChapter}
            onGenerateAiDppQuiz={handleGenerateAiDppQuiz}
            onOpenNoteReader={(note, subjectName) =>
              setActiveNote({ note, subjectName })
            }
            onOpenDppQuiz={(dpp) => setActiveDpp(dpp)}
            onImportLinksToBatch={(batchId) => {
              setParserTargetBatchId(batchId);
              navigateToHash('#parser');
            }}
            onOpenExport={(batch) => setExportingBatch(batch)}
            onOpenSchedule={() => navigateToHash('#schedule')}
            onCopyLink={handleCopyLink}
          />
        )}

        {parsedRoute.route === 'batch' && !activeBatch && (
          <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              Batch not found
            </p>
            <button
              type="button"
              onClick={() => navigateToHash('#batches')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white"
            >
              Return to Batches
            </button>
          </div>
        )}

        {parsedRoute.route === 'watch' &&
          parsedRoute.batchId &&
          parsedRoute.lectureId && (
            <WatchPlayerView
              batches={workspace.batches}
              batchId={parsedRoute.batchId}
              lectureId={parsedRoute.lectureId}
              defaultQuality={workspace.settings.defaultQuality}
              defaultSpeed={workspace.settings.defaultSpeed}
              timestampNotes={workspace.timestampNotes}
              onBackToBatch={(id) => navigateToHash(`#batch/${encodeURIComponent(id)}`)}
              onSelectLecture={handleWatchLecture}
              onUpdateWatchProgress={handleUpdateWatchProgress}
              onUpdateLectureDuration={handleUpdateLectureDuration}
              onUpdateLectureStreamUrl={handleUpdateLectureStreamUrl}
              onToggleWatched={handleToggleLectureWatched}
              onToggleBookmark={handleToggleLectureBookmark}
              onAddTimestampNote={handleAddTimestampNote}
              onDeleteTimestampNote={handleDeleteTimestampNote}
              onOpenNoteReader={(note, subjectName) =>
                setActiveNote({ note, subjectName })
              }
              onOpenDppQuiz={(dpp) => setActiveDpp(dpp)}
              onCopyLink={handleCopyLink}
            />
          )}

        {parsedRoute.route === 'schedule' && (
          <ScheduleView
            batches={workspace.batches}
            onWatchLecture={handleWatchLecture}
            onOpenBatch={(id) => navigateToHash(`#batch/${encodeURIComponent(id)}`)}
          />
        )}

        {parsedRoute.route === 'bookmarks' && (
          <BookmarksView
            batches={workspace.batches}
            timestampNotes={workspace.timestampNotes}
            onWatchLecture={handleWatchLecture}
            onToggleLectureBookmark={handleToggleLectureBookmark}
            onDeleteTimestampNote={handleDeleteTimestampNote}
          />
        )}

        {parsedRoute.route === 'parser' && (
          <ParserView
            batches={workspace.batches}
            preselectedBatchId={parserTargetBatchId}
            stripTrackingParams={workspace.settings.stripTrackingParams}
            autoDetectDuplicates={workspace.settings.autoDetectDuplicates}
            onImportLectures={handleImportLectures}
            onNotify={(title, desc) => notify(title, desc, 'info')}
          />
        )}

        {parsedRoute.route === 'settings' && (
          <SettingsView
            settings={workspace.settings}
            onUpdateSettings={handleUpdateSettings}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetToSampleData={handleResetSampleData}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-zinc-800/80 py-4 text-center text-[11px] text-slate-400 dark:text-zinc-500">
        VidCloud Study · Local Educational Batch &amp; Video Workspace
      </footer>

      {/* Model-Agnostic Study Chatbot Widget */}
      <StudyChatbot
        batches={workspace.batches}
        timestampNotes={workspace.timestampNotes}
        onNavigateHash={navigateToHash}
      />

      {/* Global Drag-and-Drop Overlay */}
      {isGlobalDraggingFiles && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none"
          aria-hidden="true"
        >
          <div className="max-w-md w-full rounded-2xl border-2 border-dashed border-indigo-400 bg-[#0F1015]/95 px-8 py-10 text-center space-y-3 shadow-2xl">
            <div className="w-12 h-12 rounded-xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400 flex items-center justify-center mx-auto">
              <UploadCloud className="w-6 h-6" />
            </div>
            <h2 className="font-display text-base font-semibold text-white">
              Drop Lectures or Folders Anywhere
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Supports individual videos (.mp4, .ts, .mkv, .webm, .m3u8) and nested subject or
              chapter folders. Saved persistently for offline playback.
            </p>
          </div>
        </div>
      )}

      {/* Modals */}
      <DropImportModal
        scanResult={pendingDropScan}
        batches={workspace.batches}
        defaultBatchId={parsedRoute.route === 'batch' ? parsedRoute.batchId : null}
        onClose={() => setPendingDropScan(null)}
        onConfirmImport={handleConfirmDropImport}
      />

      <BatchModal
        isOpen={isBatchModalOpen}
        stripTrackingParams={workspace.settings.stripTrackingParams}
        onClose={() => setIsBatchModalOpen(false)}
        onCreateBatch={handleCreateBatch}
      />

      <ExportModal
        batch={exportingBatch}
        onClose={() => setExportingBatch(null)}
        onNotify={(title, desc) => notify(title, desc)}
      />

      <NotesReaderModal
        note={activeNote?.note ?? null}
        subjectName={activeNote?.subjectName}
        onClose={() => setActiveNote(null)}
        onNotify={(title, desc) => notify(title, desc)}
      />

      <DppQuizModal
        dpp={activeDpp}
        onClose={() => setActiveDpp(null)}
        onSaveScore={handleSaveDppScore}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
