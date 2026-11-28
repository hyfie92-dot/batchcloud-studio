import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Atom,
  BarChart2,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Film,
  FlaskConical,
  GripVertical,
  Heart,
  Home,
  Paperclip,
  Play,
  Plus,
  Sigma,
} from 'lucide-react';
import { Batch, DppSet, LectureItem, NoteSheet } from '../types/batch';
import {
  BATCH_ACCENT_PRESETS,
  computeBatchStats,
  formatDuration,
  formatRelativeTime,
} from '../data/sampleData';
import { createLocalStageUrl, normalizeUrl } from '../utils/parser';
import {
  isIdbMediaUrl,
  probeVideoFileDuration,
  saveMediaFile,
} from '../utils/mediaStore';

interface BatchDetailViewProps {
  batch: Batch;
  onBack: () => void;
  onToggleEnroll: (batchId: string) => void;
  onToggleArchive: (batchId: string) => void;
  onUpdateAccentColor: (batchId: string, accentColor?: string) => void;
  onWatchLecture: (batchId: string, lectureId: string) => void;
  onToggleLectureWatched: (batchId: string, lectureId: string) => void;
  onReorderLectures: (
    batchId: string,
    subjectId: string,
    chapterId: string,
    fromLectureId: string,
    toLectureId: string
  ) => void;
  onQuickAddLecture: (
    batchId: string,
    subjectId: string,
    chapterId: string,
    input: { title: string; streamUrl: string; sourceFileName?: string; durationSec?: number }
  ) => string;
  onAddNote: (
    batchId: string,
    subjectId: string,
    chapterId: string,
    note: { title: string; type: NoteSheet['type']; pages: number; url: string; summaryPoints: string[]; formulas: string[] }
  ) => void;
  onAddDppPdf: (
    batchId: string,
    subjectId: string,
    chapterId: string,
    dpp: { title: string; difficulty: DppSet['difficulty']; questions: DppSet['questions']; url?: string; pages?: number }
  ) => void;
  onGenerateAiDppQuiz: (
    batchId: string,
    subjectId: string,
    chapterId: string,
    dppTitle: string,
    subjectName: string,
    chapterTitle: string,
    contentPrompt?: string
  ) => void;
  onOpenNoteReader: (note: NoteSheet, subjectName: string) => void;
  onOpenDppQuiz: (dpp: DppSet) => void;
  onImportLinksToBatch: (batchId: string) => void;
  onOpenExport: (batch: Batch) => void;
  onOpenSchedule: () => void;
  onCopyLink: (url: string, label: string) => void;
}

type OverviewTab = 'subjects' | 'tests' | 'notes' | 'announcements';
type ChapterTab = 'lectures' | 'notes' | 'dpp-pdf' | 'solutions' | 'dpp-quiz';

function getSubjectIcon(subjectName: string) {
  const lower = subjectName.toLowerCase();
  if (lower.includes('phys')) return Atom;
  if (lower.includes('chem')) return FlaskConical;
  if (lower.includes('math') || lower.includes('calc')) return Sigma;
  return BookOpen;
}

function buildDppAsPdfNote(dpp: DppSet, mode: 'dpp' | 'solutions'): NoteSheet {
  if (mode === 'dpp') {
    return {
      id: `${dpp.id}-pdf`,
      title: `${dpp.title} (Question Sheet)`,
      type: 'DPP PDF',
      pages: Math.max(2, dpp.questions.length * 2),
      url: `https://cdn.vidcloud-study.local/dpp/${encodeURIComponent(dpp.id)}.pdf`,
      summaryPoints: dpp.questions.map(
        (q, i) => `Q${i + 1}. ${q.prompt} (${q.options.map((o, oi) => `${String.fromCharCode(65 + oi)}) ${o}`).join(' | ')})`
      ),
      formulas: [`Difficulty: ${dpp.difficulty}`, `Total Questions: ${dpp.questions.length}`],
      updatedAt: dpp.updatedAt,
    };
  }
  return {
    id: `${dpp.id}-sol`,
    title: `${dpp.title} — Step-by-Step Solutions`,
    type: 'Solution PDF',
    pages: Math.max(2, dpp.questions.length * 2),
    url: `https://cdn.vidcloud-study.local/solutions/${encodeURIComponent(dpp.id)}.pdf`,
    summaryPoints: dpp.questions.map(
      (q, i) =>
        `Q${i + 1} Answer (${String.fromCharCode(65 + q.correctIndex)}): ${q.options[q.correctIndex]} — ${q.explanation}`
    ),
    formulas: dpp.questions.map(
      (q, i) => `Key Q${i + 1}: Option ${String.fromCharCode(65 + q.correctIndex)}`
    ),
    updatedAt: dpp.updatedAt,
  };
}

export function BatchDetailView({
  batch,
  onBack,
  onToggleEnroll,
  onToggleArchive,
  onUpdateAccentColor,
  onWatchLecture,
  onToggleLectureWatched,
  onReorderLectures,
  onQuickAddLecture,
  onAddNote,
  onAddDppPdf,
  onGenerateAiDppQuiz,
  onOpenNoteReader,
  onOpenDppQuiz,
  onImportLinksToBatch,
  onOpenExport,
  onOpenSchedule,
  onCopyLink,
}: BatchDetailViewProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  const [overviewTab, setOverviewTab] = useState<OverviewTab>('subjects');
  const [chapterTab, setChapterTab] = useState<ChapterTab>('lectures');

  // Drag-and-drop lecture reordering state
  const [draggedLectureId, setDraggedLectureId] = useState<string | null>(null);
  const [dragOverLectureId, setDragOverLectureId] = useState<string | null>(null);

  // Add Note & Add DPP / AI Quiz form state
  const [showAddNoteForm, setShowAddNoteForm] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteType, setNewNoteType] = useState<NoteSheet['type']>('Lecture Notes');
  const [newNotePages, setNewNotePages] = useState('4');
  const [newNoteUrl, setNewNoteUrl] = useState('');
  const [newNoteFileName, setNewNoteFileName] = useState<string | undefined>(undefined);
  const [isSavingNoteFile, setIsSavingNoteFile] = useState(false);
  const noteFileRef = useRef<HTMLInputElement>(null);
  const noteFilePromiseRef = useRef<Promise<string> | null>(null);

  const [showAddDppForm, setShowAddDppForm] = useState(false);
  const [newDppTitle, setNewDppTitle] = useState('');
  const [newDppDifficulty, setNewDppDifficulty] = useState<DppSet['difficulty']>('Moderate');
  const [newDppPrompt, setNewDppPrompt] = useState('');
  const [isGeneratingAiDpp, setIsGeneratingAiDpp] = useState(false);

  // Inline chapter add-lecture form state
  const [showInlineAdd, setShowInlineAdd] = useState(false);
  const [inlineTitle, setInlineTitle] = useState('');
  const [inlineUrl, setInlineUrl] = useState('');
  const [inlineFileName, setInlineFileName] = useState<string | undefined>(undefined);
  const [inlineDurationSec, setInlineDurationSec] = useState<number | undefined>(undefined);
  const [isSavingInlineFile, setIsSavingInlineFile] = useState(false);
  const inlineFileRef = useRef<HTMLInputElement>(null);
  const inlineMediaPromiseRef = useRef<Promise<{ url: string; durationSec: number }> | null>(
    null
  );

  useEffect(() => {
    setSelectedSubjectId(null);
    setSelectedChapterId(null);
    setOverviewTab('subjects');
    setChapterTab('lectures');
    setDraggedLectureId(null);
    setDragOverLectureId(null);
    setShowInlineAdd(false);
  }, [batch.id]);

  const activeSubject = useMemo(
    () =>
      selectedSubjectId
        ? batch.subjects.find((s) => s.id === selectedSubjectId) ?? null
        : null,
    [batch.subjects, selectedSubjectId]
  );

  const activeChapter = useMemo(() => {
    if (!activeSubject || !selectedChapterId) return null;
    return activeSubject.chapters.find((c) => c.id === selectedChapterId) ?? null;
  }, [activeSubject, selectedChapterId]);

  const stats = computeBatchStats(batch);
  const isArchived = Boolean(batch.archived);

  const todayLectures = useMemo(() => {
    const all: Array<{
      lecture: LectureItem;
      subjectName: string;
      chapterTitle: string;
    }> = [];
    for (const s of batch.subjects) {
      for (const c of s.chapters) {
        for (const l of c.lectures) {
          all.push({ lecture: l, subjectName: s.name, chapterTitle: c.title });
        }
      }
    }
    const scheduled = all.filter((x) => Boolean(x.lecture.scheduledLabel));
    return (scheduled.length > 0 ? scheduled : all).slice(0, 4);
  }, [batch]);

  const allBatchDpps = useMemo(
    () =>
      batch.subjects.flatMap((s) =>
        s.chapters.flatMap((c) =>
          c.dpps.map((d) => ({ dpp: d, subjectName: s.name, chapterTitle: c.title }))
        )
      ),
    [batch]
  );

  const allBatchNotes = useMemo(
    () =>
      batch.subjects.flatMap((s) =>
        s.chapters.flatMap((c) =>
          c.notes.map((n) => ({ note: n, subjectName: s.name, chapterTitle: c.title }))
        )
      ),
    [batch]
  );

  const dppDifficultyBreakdown = useMemo(() => {
    const map: Record<string, { total: number; completed: number; totalScore: number }> = {
      Foundation: { total: 0, completed: 0, totalScore: 0 },
      Moderate: { total: 0, completed: 0, totalScore: 0 },
      Advanced: { total: 0, completed: 0, totalScore: 0 },
    };

    for (const s of batch.subjects) {
      for (const c of s.chapters) {
        for (const d of c.dpps) {
          const diff = d.difficulty || 'Moderate';
          if (!map[diff]) {
            map[diff] = { total: 0, completed: 0, totalScore: 0 };
          }
          map[diff].total += 1;
          if (d.completedScore !== undefined) {
            map[diff].completed += 1;
            map[diff].totalScore += d.completedScore;
          }
        }
      }
    }

    return [
      {
        label: 'Easy (Foundation)',
        key: 'Foundation',
        ...map['Foundation'],
        avgScore: map['Foundation'].completed > 0 ? Math.round(map['Foundation'].totalScore / map['Foundation'].completed) : 0,
        color: 'bg-emerald-500',
      },
      {
        label: 'Moderate',
        key: 'Moderate',
        ...map['Moderate'],
        avgScore: map['Moderate'].completed > 0 ? Math.round(map['Moderate'].totalScore / map['Moderate'].completed) : 0,
        color: 'bg-blue-500',
      },
      {
        label: 'Hard (Advanced)',
        key: 'Advanced',
        ...map['Advanced'],
        avgScore: map['Advanced'].completed > 0 ? Math.round(map['Advanced'].totalScore / map['Advanced'].completed) : 0,
        color: 'bg-amber-500',
      },
    ];
  }, [batch]);

  const nextLecture = useMemo(() => {
    const all = batch.subjects.flatMap((s) => s.chapters.flatMap((c) => c.lectures));
    return all.find((l) => !l.watched) ?? all[0] ?? null;
  }, [batch]);

  // LEVEL 3: CHAPTER CONTENT VIEW (Lectures | Notes | DPP PDF | Solutions | DPP Quiz)
  if (activeSubject && activeChapter) {
    const chapterNotes = activeChapter.notes.filter(
      (n) => n.type !== 'DPP PDF' && n.type !== 'Solution PDF'
    );
    const chapterDppPdfs: NoteSheet[] = [
      ...activeChapter.notes.filter((n) => n.type === 'DPP PDF'),
      ...activeChapter.dpps.map((d) => buildDppAsPdfNote(d, 'dpp')),
    ];
    const chapterSolutionPdfs: NoteSheet[] = [
      ...activeChapter.notes.filter((n) => n.type === 'Solution PDF'),
      ...activeChapter.dpps.map((d) => buildDppAsPdfNote(d, 'solutions')),
    ];

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedChapterId(null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-indigo-500/50 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Chapters</span>
          </button>
        </div>

        {/* Breadcrumb Bar (Screenshot 5) */}
        <nav
          aria-label="Classroom breadcrumb"
          className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs"
        >
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Batches</span>
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-600" />
          <button
            type="button"
            onClick={() => {
              setSelectedSubjectId(null);
              setSelectedChapterId(null);
            }}
            className="text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white truncate max-w-[180px]"
          >
            {batch.title}
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-600" />
          <button
            type="button"
            onClick={() => setSelectedChapterId(null)}
            className="text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white truncate max-w-[180px]"
          >
            {activeSubject.name}
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-600" />
          <span className="px-2.5 py-0.5 rounded-md bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 font-medium truncate max-w-[240px]">
            {activeChapter.title}
          </span>
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            {activeChapter.title}
          </h1>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-zinc-400">
            {activeSubject.name} · {activeSubject.faculty}
          </span>
        </div>

        {/* 5-Tab Chapter Content Bar (Screenshots 5-8) */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-zinc-800/90 overflow-x-auto">
          {(
            [
              { id: 'lectures', label: `Lectures (${activeChapter.lectures.length})` },
              { id: 'notes', label: `Notes (${chapterNotes.length})` },
              { id: 'dpp-pdf', label: `DPP PDF (${chapterDppPdfs.length})` },
              { id: 'solutions', label: `Solutions (${chapterSolutionPdfs.length})` },
              { id: 'dpp-quiz', label: `DPP Quiz (${activeChapter.dpps.length})` },
            ] as const
          ).map((t) => {
            const active = chapterTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setChapterTab(t.id)}
                className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-indigo-600/8 rounded-t-lg'
                    : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Lectures Visual Card Grid with Drag-and-Drop Reordering + Inline Add */}
        {chapterTab === 'lectures' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
              <span>
                {activeChapter.lectures.length > 1
                  ? 'Drag lecture cards or use arrows to reorder — index numbers update automatically.'
                  : 'Select a lecture to open the player.'}
              </span>

              <button
                type="button"
                onClick={() => setShowInlineAdd((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showInlineAdd ? 'Close' : 'Add Lecture'}</span>
              </button>
            </div>

            {showInlineAdd && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cleanTitle = inlineTitle.trim();
                  let cleanUrl = inlineUrl.trim();
                  let durToUse = inlineDurationSec;
                  if (inlineMediaPromiseRef.current) {
                    const resolved = await inlineMediaPromiseRef.current;
                    cleanUrl = resolved.url;
                    if (resolved.durationSec > 0) durToUse = resolved.durationSec;
                  }
                  if (!cleanTitle && !cleanUrl) return;
                  const titleToUse =
                    cleanTitle ||
                    inlineFileName?.replace(/\.[^.]+$/, '') ||
                    `Lecture ${activeChapter.lectures.length + 1}`;
                  let resolvedUrl = '';
                  if (cleanUrl) {
                    if (isIdbMediaUrl(cleanUrl)) {
                      resolvedUrl = cleanUrl;
                    } else {
                      const norm = normalizeUrl(cleanUrl, true);
                      resolvedUrl = norm.valid ? norm.normalized : cleanUrl;
                    }
                  } else {
                    resolvedUrl = createLocalStageUrl(
                      titleToUse,
                      activeChapter.lectures.length + 1
                    );
                  }
                  onQuickAddLecture(batch.id, activeSubject.id, activeChapter.id, {
                    title: titleToUse,
                    streamUrl: resolvedUrl,
                    sourceFileName: inlineFileName,
                    durationSec: durToUse,
                  });
                  inlineMediaPromiseRef.current = null;
                  setInlineTitle('');
                  setInlineUrl('');
                  setInlineFileName(undefined);
                  setInlineDurationSec(undefined);
                  setShowInlineAdd(false);
                }}
                className="rounded-xl bg-white dark:bg-[#0F1015] border border-indigo-500/40 p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
              >
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                    Lecture Title
                  </label>
                  <input
                    type="text"
                    value={inlineTitle}
                    onChange={(e) => setInlineTitle(e.target.value)}
                    placeholder="e.g., Lec 05: Gauss Law Applications"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                    Stream URL or Local Video File (optional)
                  </label>
                  <input
                    type="text"
                    value={inlineUrl}
                    onChange={(e) => {
                      inlineMediaPromiseRef.current = null;
                      setInlineUrl(e.target.value);
                      setInlineFileName(undefined);
                      setInlineDurationSec(undefined);
                    }}
                    placeholder="https://... (.ts, .m3u8, .mp4, YouTube)"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                  />
                </div>
                <div className="md:col-span-3 flex items-center gap-2">
                  <input
                    ref={inlineFileRef}
                    type="file"
                    accept="video/*,.ts,.mp4,.m4v,.webm,.mkv,.mov,.ogv,.ogg,.avi,.m3u8"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setInlineFileName(file.name);
                        setInlineDurationSec(undefined);
                        setIsSavingInlineFile(true);
                        if (!inlineTitle.trim()) {
                          setInlineTitle(
                            file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
                          );
                        }
                        const task = Promise.all([
                          saveMediaFile(file, file.name),
                          probeVideoFileDuration(file, file.name),
                        ]).then(([url, durationSec]) => {
                          setInlineUrl(url);
                          if (durationSec > 0) setInlineDurationSec(durationSec);
                          setIsSavingInlineFile(false);
                          return { url, durationSec };
                        });
                        inlineMediaPromiseRef.current = task;
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => inlineFileRef.current?.click()}
                    title="Select local video file (.ts, .mp4, .mkv)"
                    className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:border-indigo-500/50 hover:text-indigo-500 shrink-0"
                  >
                    <Film className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingInlineFile || (!inlineTitle.trim() && !inlineUrl.trim() && !inlineFileName)}
                    className="flex-1 px-3 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white whitespace-nowrap"
                  >
                    {isSavingInlineFile ? 'Saving...' : 'Save Lecture'}
                  </button>
                  <button
                    type="button"
                    disabled={isSavingInlineFile || (!inlineTitle.trim() && !inlineUrl.trim() && !inlineFileName)}
                    onClick={async () => {
                      const cleanTitle = inlineTitle.trim();
                      let cleanUrl = inlineUrl.trim();
                      let durToUse = inlineDurationSec;
                      if (inlineMediaPromiseRef.current) {
                        const resolved = await inlineMediaPromiseRef.current;
                        cleanUrl = resolved.url;
                        if (resolved.durationSec > 0) durToUse = resolved.durationSec;
                      }
                      if (!cleanTitle && !cleanUrl) return;
                      const titleToUse =
                        cleanTitle ||
                        inlineFileName?.replace(/\.[^.]+$/, '') ||
                        `Lecture ${activeChapter.lectures.length + 1}`;
                      let resolvedUrl = '';
                      if (cleanUrl) {
                        if (isIdbMediaUrl(cleanUrl)) {
                          resolvedUrl = cleanUrl;
                        } else {
                          const norm = normalizeUrl(cleanUrl, true);
                          resolvedUrl = norm.valid ? norm.normalized : cleanUrl;
                        }
                      } else {
                        resolvedUrl = createLocalStageUrl(
                          titleToUse,
                          activeChapter.lectures.length + 1
                        );
                      }
                      const createdId = onQuickAddLecture(
                        batch.id,
                        activeSubject.id,
                        activeChapter.id,
                        {
                          title: titleToUse,
                          streamUrl: resolvedUrl,
                          sourceFileName: inlineFileName,
                          durationSec: durToUse,
                        }
                      );
                      inlineMediaPromiseRef.current = null;
                      setInlineTitle('');
                      setInlineUrl('');
                      setInlineFileName(undefined);
                      setInlineDurationSec(undefined);
                      setShowInlineAdd(false);
                      onWatchLecture(batch.id, createdId);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-indigo-500/40 bg-indigo-600/15 hover:bg-indigo-600/25 disabled:opacity-45 text-indigo-600 dark:text-indigo-300 whitespace-nowrap"
                  >
                    <Play className="w-3 h-3" />
                    <span>Play</span>
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {activeChapter.lectures.length === 0 ? (
                <div className="col-span-full rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-10 text-center text-xs text-slate-500 dark:text-zinc-400">
                  No lectures added to this chapter yet. Click &ldquo;Add Lecture&rdquo; above to add one.
                </div>
              ) : (
                activeChapter.lectures.map((lec, lecIdx) => {
                  const isDraggingThis = draggedLectureId === lec.id;
                  const isDropTarget =
                    dragOverLectureId === lec.id &&
                    draggedLectureId !== null &&
                    draggedLectureId !== lec.id;
                  const prevLec = lecIdx > 0 ? activeChapter.lectures[lecIdx - 1] : null;
                  const nextLec =
                    lecIdx < activeChapter.lectures.length - 1
                      ? activeChapter.lectures[lecIdx + 1]
                      : null;

                  return (
                    <article
                      key={lec.id}
                      draggable
                      onDragStart={(e) => {
                        setDraggedLectureId(lec.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', lec.id);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverLectureId !== lec.id) {
                          setDragOverLectureId(lec.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverLectureId === lec.id) {
                          setDragOverLectureId(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const fromId =
                          draggedLectureId || e.dataTransfer.getData('text/plain');
                        if (fromId && fromId !== lec.id) {
                          onReorderLectures(
                            batch.id,
                            activeSubject.id,
                            activeChapter.id,
                            fromId,
                            lec.id
                          );
                        }
                        setDraggedLectureId(null);
                        setDragOverLectureId(null);
                      }}
                      onDragEnd={() => {
                        setDraggedLectureId(null);
                        setDragOverLectureId(null);
                      }}
                      className={`rounded-xl bg-white dark:bg-[#0F1015] border overflow-hidden flex flex-col justify-between transition-all group cursor-grab active:cursor-grabbing ${
                        isDropTarget
                          ? 'border-indigo-500 ring-2 ring-indigo-500/40 scale-[1.01]'
                          : isDraggingThis
                            ? 'opacity-45 border-indigo-500/60'
                            : 'border-slate-200 dark:border-zinc-800/90 hover:border-indigo-500/60'
                      }`}
                    >
                      <div>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => onWatchLecture(batch.id, lec.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onWatchLecture(batch.id, lec.id);
                            }
                          }}
                          className="w-full aspect-video relative bg-slate-100 dark:bg-[#141620] p-4 flex flex-col justify-between text-left border-b border-slate-200 dark:border-zinc-800/80 focus:outline-none cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 truncate">
                              <GripVertical
                                className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{activeChapter.title}</span>
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500 shrink-0 tabular-nums">
                              #{String(lec.index).padStart(2, '0')}
                            </span>
                          </div>

                          <div className="my-auto pr-4">
                            <div className="font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                              {lec.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                              By {lec.instructor}
                            </div>
                          </div>

                          <div className="flex items-center justify-between w-full text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                            <span>{lec.scheduledLabel || formatRelativeTime(lec.updatedAt)}</span>
                            <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-medium">
                              <Play className="w-3 h-3" />
                              <span>{formatDuration(lec.durationSec)}</span>
                            </span>
                          </div>
                        </div>

                        <div className="p-3.5">
                          <button
                            type="button"
                            onClick={() => onWatchLecture(batch.id, lec.id)}
                            className="text-left block w-full"
                          >
                            <h3 className="text-xs font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 line-clamp-2 leading-relaxed">
                              {lec.title}
                            </h3>
                          </button>
                        </div>
                      </div>

                      <div className="px-3.5 pb-3.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setChapterTab('notes')}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-600/20 transition-colors"
                        >
                          <Paperclip className="w-3 h-3" />
                          <span>Notes ({chapterNotes.length})</span>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {activeChapter.lectures.length > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={!prevLec}
                                onClick={() =>
                                  prevLec &&
                                  onReorderLectures(
                                    batch.id,
                                    activeSubject.id,
                                    activeChapter.id,
                                    lec.id,
                                    prevLec.id
                                  )
                                }
                                title="Move earlier"
                                aria-label="Move lecture earlier"
                                className="p-1 rounded border border-slate-200 dark:border-zinc-800 text-slate-400 dark:text-zinc-500 hover:text-indigo-500 disabled:opacity-30 disabled:pointer-events-none"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={!nextLec}
                                onClick={() =>
                                  nextLec &&
                                  onReorderLectures(
                                    batch.id,
                                    activeSubject.id,
                                    activeChapter.id,
                                    lec.id,
                                    nextLec.id
                                  )
                                }
                                title="Move later"
                                aria-label="Move lecture later"
                                className="p-1 rounded border border-slate-200 dark:border-zinc-800 text-slate-400 dark:text-zinc-500 hover:text-indigo-500 disabled:opacity-30 disabled:pointer-events-none"
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => onToggleLectureWatched(batch.id, lec.id)}
                            title={lec.watched ? 'Mark unwatched' : 'Mark completed'}
                            className={`p-1.5 rounded-full border transition-colors ${
                              lec.watched
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
                                : 'border-slate-200 dark:border-zinc-700 text-slate-400 dark:text-zinc-500 hover:text-emerald-500'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Notes Cards Grid (Screenshot 6) */}
        {chapterTab === 'notes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-zinc-400">
                Chapter Lecture Notes & Formulas
              </span>
              <button
                type="button"
                onClick={() => setShowAddNoteForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAddNoteForm ? 'Close' : 'Add Notes'}</span>
              </button>
            </div>

            {showAddNoteForm && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  let urlToUse = newNoteUrl.trim();
                  if (noteFilePromiseRef.current) {
                    urlToUse = await noteFilePromiseRef.current;
                  }
                  const titleToUse =
                    newNoteTitle.trim() ||
                    newNoteFileName?.replace(/\.[^.]+$/, '') ||
                    'Chapter Note';
                  if (!urlToUse) {
                    urlToUse = `https://cdn.vidcloud-study.local/notes/${encodeURIComponent(titleToUse)}.pdf`;
                  }
                  onAddNote(batch.id, activeSubject.id, activeChapter.id, {
                    title: titleToUse,
                    type: newNoteType,
                    pages: parseInt(newNotePages, 10) || 4,
                    url: urlToUse,
                    summaryPoints: [titleToUse, `Category: ${newNoteType}`],
                    formulas: ['Key formulas and concepts'],
                  });
                  noteFilePromiseRef.current = null;
                  setNewNoteTitle('');
                  setNewNoteUrl('');
                  setNewNoteFileName(undefined);
                  setShowAddNoteForm(false);
                }}
                className="rounded-xl bg-white dark:bg-[#0F1015] border border-indigo-500/40 p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      Notes Title
                    </label>
                    <input
                      type="text"
                      value={newNoteTitle}
                      onChange={(e) => setNewNoteTitle(e.target.value)}
                      placeholder="e.g., Electrostatics Formula Sheet"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      Type
                    </label>
                    <select
                      value={newNoteType}
                      onChange={(e) => setNewNoteType(e.target.value as any)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    >
                      <option value="Lecture Notes">Lecture Notes</option>
                      <option value="Formula Sheet">Formula Sheet</option>
                      <option value="Mind Map">Mind Map</option>
                      <option value="DPP PDF">DPP PDF</option>
                      <option value="Solution PDF">Solution PDF</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      Pages
                    </label>
                    <input
                      type="number"
                      value={newNotePages}
                      onChange={(e) => setNewNotePages(e.target.value)}
                      min={1}
                      max={200}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                    PDF / File URL OR Select Local File
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newNoteUrl}
                      onChange={(e) => {
                        noteFilePromiseRef.current = null;
                        setNewNoteUrl(e.target.value);
                        setNewNoteFileName(undefined);
                      }}
                      placeholder="https://... (or select local file)"
                      className="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    />
                    <input
                      ref={noteFileRef}
                      type="file"
                      accept=".pdf,.txt,.doc,.docx,.md,.png,.jpg,.jpeg"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setNewNoteFileName(file.name);
                          const objectUrl = URL.createObjectURL(file);
                          setNewNoteUrl(objectUrl);
                          if (!newNoteTitle.trim()) {
                            setNewNoteTitle(
                              file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
                            );
                          }
                          noteFilePromiseRef.current = Promise.resolve(objectUrl);
                        }
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => noteFileRef.current?.click()}
                      className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:border-indigo-500/50 hover:text-indigo-500 whitespace-nowrap shrink-0"
                    >
                      {newNoteFileName ? `File: ${newNoteFileName}` : 'Choose Local File'}
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingNoteFile || (!newNoteTitle.trim() && !newNoteUrl.trim() && !newNoteFileName)}
                      className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white whitespace-nowrap shrink-0"
                    >
                      {isSavingNoteFile ? 'Saving...' : 'Save Note'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {chapterNotes.length === 0 ? (
                <div className="col-span-full rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-10 text-center text-xs text-slate-500 dark:text-zinc-400">
                  No lecture notes attached to this chapter yet.
                </div>
              ) : (
                chapterNotes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 hover:border-indigo-500/60 p-4 flex flex-col justify-between gap-4 transition-colors"
                  >
                    <div className="flex items-start gap-2.5">
                      <FileText className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-relaxed">
                          {note.title}
                        </h3>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                          {note.type} · {note.pages}p
                        </p>
                      </div>
                    </div>

                    <div className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#161722] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenNoteReader(note, activeSubject.name)}
                        title="Open PDF Reader"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCopyLink(note.url, 'Notes PDF link copied')}
                        title="Copy PDF link"
                        className="p-1 text-slate-500 dark:text-zinc-400 hover:text-indigo-500"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 3: DPP PDF Cards Grid (Screenshot 7) */}
        {chapterTab === 'dpp-pdf' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-zinc-400">
                DPP PDF Sheets & AI Quiz Generator
              </span>
              <button
                type="button"
                onClick={() => setShowAddDppForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAddDppForm ? 'Close' : 'Add DPP PDF & AI Quiz'}</span>
              </button>
            </div>

            {showAddDppForm && (
              <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-indigo-500/40 p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      DPP Title / Topic
                    </label>
                    <input
                      type="text"
                      value={newDppTitle}
                      onChange={(e) => setNewDppTitle(e.target.value)}
                      placeholder="e.g., DPP 03: Electric Flux & Gauss Law"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      Difficulty
                    </label>
                    <select
                      value={newDppDifficulty}
                      onChange={(e) => setNewDppDifficulty(e.target.value as any)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    >
                      <option value="Foundation">Foundation</option>
                      <option value="Moderate">Moderate</option>
                      <option value="Advanced">Advanced</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                    DPP Content / Source Notes (Optional context for AI Quiz generation)
                  </label>
                  <textarea
                    value={newDppPrompt}
                    onChange={(e) => setNewDppPrompt(e.target.value)}
                    placeholder="Paste DPP problems or concepts here for Gemini AI to automatically generate 5 interactive quiz questions..."
                    rows={3}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isGeneratingAiDpp || !newDppTitle.trim()}
                    onClick={async () => {
                      if (!newDppTitle.trim()) return;
                      setIsGeneratingAiDpp(true);
                      await onGenerateAiDppQuiz(
                        batch.id,
                        activeSubject.id,
                        activeChapter.id,
                        newDppTitle.trim(),
                        activeSubject.name,
                        activeChapter.title,
                        newDppPrompt.trim()
                      );
                      setIsGeneratingAiDpp(false);
                      setNewDppTitle('');
                      setNewDppPrompt('');
                      setShowAddDppForm(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white transition-colors"
                  >
                    <span>{isGeneratingAiDpp ? 'Generating AI Quiz...' : '✨ Generate AI Quiz from DPP PDF'}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {chapterDppPdfs.length === 0 ? (
                <div className="col-span-full rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-10 text-center text-xs text-slate-500 dark:text-zinc-400">
                  No DPP PDF sheets in this chapter yet.
                </div>
              ) : (
                chapterDppPdfs.map((pdf) => (
                  <div
                    key={pdf.id}
                    className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 hover:border-indigo-500/60 p-4 flex flex-col justify-between gap-4 transition-colors"
                  >
                    <div className="flex items-start gap-2.5">
                      <FileText className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-1">
                        <h3 className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-relaxed">
                          {pdf.title}
                        </h3>
                        <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                          DPP PDF · {pdf.pages}p
                        </p>
                      </div>
                    </div>

                    <div className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#161722] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenNoteReader(pdf, activeSubject.name)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Read Sheet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCopyLink(pdf.url, 'DPP PDF link copied')}
                        title="Copy DPP PDF link"
                        className="p-1 text-slate-500 dark:text-zinc-400 hover:text-indigo-500"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Solutions Cards Grid */}
        {chapterTab === 'solutions' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {chapterSolutionPdfs.length === 0 ? (
              <div className="col-span-full rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-10 text-center text-xs text-slate-500 dark:text-zinc-400">
                No solution sheets available for this chapter yet.
              </div>
            ) : (
              chapterSolutionPdfs.map((sol) => (
                <div
                  key={sol.id}
                  className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 hover:border-indigo-500/60 p-4 flex flex-col justify-between gap-4 transition-colors"
                >
                  <div className="flex items-start gap-2.5">
                    <FileText className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-relaxed">
                        {sol.title}
                      </h3>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                        Solutions · {sol.pages}p
                      </p>
                    </div>
                  </div>

                  <div className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#161722] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenNoteReader(sol, activeSubject.name)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Solutions</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onCopyLink(sol.url, 'Solution PDF link copied')}
                      title="Copy Solution link"
                      className="p-1 text-slate-500 dark:text-zinc-400 hover:text-indigo-500"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 5: DPP Quiz Cards Grid (Screenshot 8) */}
        {chapterTab === 'dpp-quiz' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {activeChapter.dpps.length === 0 ? (
              <div className="col-span-full rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-10 text-center text-xs text-slate-500 dark:text-zinc-400">
                No interactive DPP quizzes attached to this chapter yet.
              </div>
            ) : (
              activeChapter.dpps.map((dpp) => (
                <div
                  key={dpp.id}
                  className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 hover:border-indigo-500/60 p-4 flex flex-col justify-between gap-4 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                      DPP
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                        DPP · {dpp.difficulty}
                      </div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                        {dpp.title}
                      </h3>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                        {dpp.questions.length} Qs
                        {dpp.completedScore !== undefined
                          ? ` · Score ${dpp.completedScore}%`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenDppQuiz(dpp)}
                    className="w-full py-2 px-3 rounded-lg bg-slate-100 dark:bg-[#191B26] hover:bg-indigo-600 hover:text-white text-xs font-semibold text-slate-800 dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>
                      {dpp.completedScore !== undefined ? 'Retake' : 'Attempt'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  }

  // LEVEL 2: SUBJECT -> CHAPTERS GRID VIEW (Screenshot 4)
  if (activeSubject) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setSelectedSubjectId(null)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-indigo-500/50 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Batch Details</span>
        </button>

        {/* Breadcrumb Bar (Screenshot 4) */}
        <nav
          aria-label="Subject breadcrumb"
          className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs"
        >
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Batches</span>
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-600" />
          <button
            type="button"
            onClick={() => setSelectedSubjectId(null)}
            className="text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white truncate max-w-[200px]"
          >
            {batch.title}
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-600" />
          <span className="px-2.5 py-0.5 rounded-md bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 font-medium">
            {activeSubject.name} By {activeSubject.faculty}
          </span>
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            {activeSubject.name} By {activeSubject.faculty}
          </h1>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-zinc-400">
            {activeSubject.chapters.length} Chapters
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {activeSubject.chapters.map((ch) => {
            const doneCount = ch.lectures.filter((l) => l.watched).length;
            const pct =
              ch.lectures.length > 0
                ? Math.round((doneCount / ch.lectures.length) * 100)
                : 0;

            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setSelectedChapterId(ch.id);
                  setChapterTab('lectures');
                }}
                className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 hover:border-indigo-500/70 p-4 text-left flex flex-col justify-between gap-4 transition-colors group"
              >
                <div className="space-y-2">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 line-clamp-2">
                    {ch.title}
                  </h2>
                  <p className="text-[11px] font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                    {ch.lectures.length} Lectures · {ch.notes.length} Notes ·{' '}
                    {ch.dpps.length} DPP
                  </p>
                </div>

                <div className="flex items-center gap-3 w-full">
                  <div className="flex-1 h-1 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-zinc-400 shrink-0">
                    {pct}%
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // LEVEL 1: BATCH OVERVIEW (Screenshot 3: Banner + Today Classes + Subjects/Tests/Notes/Announcements)
  return (
    <div className="space-y-5">
      {/* Breadcrumb + Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-indigo-500/50 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Batches</span>
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-600 shrink-0" />
          <span className="px-2.5 py-1 rounded-md bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 text-xs font-medium truncate">
            {batch.title}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onImportLinksToBatch(batch.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0F1015] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40 whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Add Lectures</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenExport(batch)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0F1015] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleArchive(batch.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              isArchived
                ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0F1015] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40'
            }`}
          >
            {isArchived ? (
              <ArchiveRestore className="w-3.5 h-3.5" />
            ) : (
              <Archive className="w-3.5 h-3.5" />
            )}
            <span>{isArchived ? 'Restore Batch' : 'Archive'}</span>
          </button>
        </div>
      </div>

      {/* Batch Banner Card */}
      <div
        style={
          batch.accentColor
            ? {
                borderLeftColor: batch.accentColor,
                borderLeftWidth: '3px',
                backgroundImage: `linear-gradient(135deg, ${batch.accentColor}16 0%, transparent 45%)`,
              }
            : undefined
        }
        className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5"
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 min-w-0 flex-1">
          <div className="w-full sm:w-52 aspect-video rounded-lg overflow-hidden bg-zinc-900 shrink-0">
            <img
              src={batch.coverImage}
              alt={batch.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="min-w-0 space-y-2">
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              {batch.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed max-w-2xl">
              {batch.subtitle}
            </p>
            <div className="text-xs font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
              {batch.exam} · {batch.level} · {stats.watchedCount}/{stats.lectureCount} lectures ({stats.progressPercent}%)
              {isArchived ? ' · Archived' : ''}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                Accent:
              </span>
              {BATCH_ACCENT_PRESETS.map((preset) => {
                const isSelected =
                  batch.accentColor?.toLowerCase() === preset.value.toLowerCase();
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => onUpdateAccentColor(batch.id, preset.value)}
                    title={`${preset.label} accent`}
                    aria-label={`Set ${preset.label} batch accent`}
                    className={`w-4 h-4 rounded-full border transition-transform ${
                      isSelected
                        ? 'scale-125 ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#0F1015] ring-slate-900 dark:ring-white border-white'
                        : 'border-slate-300 dark:border-zinc-700 opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: preset.value }}
                  />
                );
              })}
              {batch.accentColor && (
                <button
                  type="button"
                  onClick={() => onUpdateAccentColor(batch.id, undefined)}
                  className="text-[11px] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white underline ml-1"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {nextLecture && (
            <button
              type="button"
              onClick={() => onWatchLecture(batch.id, nextLecture.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{stats.watchedCount > 0 ? 'Continue Studying' : 'Start Batch'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleEnroll(batch.id)}
            title={batch.enrolled ? 'Remove from Favorites' : 'Add to Favorites'}
            aria-label={batch.enrolled ? 'Remove from Favorites' : 'Add to Favorites'}
            className={`p-2.5 rounded-lg border transition-colors ${
              batch.enrolled
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-500'
                : 'border-slate-200 dark:border-zinc-800 text-slate-400 dark:text-zinc-500 hover:text-rose-500'
            }`}
          >
            <Heart className={`w-4 h-4 ${batch.enrolled ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>

      {/* Today Classes Carousel Section (Screenshot 3) */}
      <section className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
            Today Classes
          </h2>
          <button
            type="button"
            onClick={onOpenSchedule}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#14151D] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/50 whitespace-nowrap"
          >
            <CalendarDays className="w-3.5 h-3.5 text-indigo-500" />
            <span>Weekly Schedule</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {todayLectures.map(({ lecture, subjectName }) => (
            <button
              key={lecture.id}
              type="button"
              onClick={() => onWatchLecture(batch.id, lecture.id)}
              className="rounded-xl bg-slate-50 dark:bg-[#14151D] border border-slate-200 dark:border-zinc-800/90 hover:border-indigo-500/60 overflow-hidden text-left flex flex-col justify-between transition-colors group"
            >
              <div className="aspect-video w-full bg-white dark:bg-[#191B26] p-3.5 flex flex-col justify-between border-b border-slate-200 dark:border-zinc-800/80">
                <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 truncate">
                  {subjectName}
                </div>
                <div className="font-display text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                  {lecture.title}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                  {lecture.instructor}
                </div>
              </div>

              <div className="p-3 space-y-1.5 w-full">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span>{lecture.scheduledLabel || 'Recorded'}</span>
                  <span className="font-mono text-indigo-600 dark:text-indigo-400">
                    {lecture.watched ? 'Watched' : 'Ready'}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                  {subjectName} By {lecture.instructor}
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400 pt-1">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>{formatDuration(lecture.durationSec)}</span>
                  </span>
                  <Play className="w-3 h-3 text-indigo-500" />
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Underline Navigation Tabs: SUBJECTS | TESTS | NOTES | ANNOUNCEMENTS (Screenshot 3) */}
      <div className="flex items-center gap-6 border-b border-slate-200 dark:border-zinc-800/90 overflow-x-auto">
        {(
          [
            { id: 'subjects', label: `Subjects (${batch.subjects.length})` },
            { id: 'tests', label: `Tests & DPPs (${allBatchDpps.length})` },
            { id: 'notes', label: `Notes (${allBatchNotes.length})` },
            { id: 'announcements', label: `Announcements (${batch.announcements.length})` },
          ] as const
        ).map((tab) => {
          const active = overviewTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOverviewTab(tab.id)}
              className={`pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {overviewTab === 'subjects' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {batch.subjects.map((subj) => {
            const Icon = getSubjectIcon(subj.name);
            const lectureCount = subj.chapters.reduce(
              (acc, c) => acc + c.lectures.length,
              0
            );
            return (
              <button
                key={subj.id}
                type="button"
                onClick={() => {
                  setSelectedSubjectId(subj.id);
                  setSelectedChapterId(null);
                }}
                className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 hover:border-indigo-500/70 p-4 text-left flex items-center gap-3.5 transition-colors group"
              >
                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#171923] border border-slate-200 dark:border-zinc-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                    {subj.name} By {subj.faculty}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-zinc-400 mt-1">
                    {subj.chapters.length} chapters · {lectureCount} lectures
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {overviewTab === 'tests' && (
        <div className="space-y-5">
          {/* Visual Summary Component for DPP Difficulty Analytics */}
          <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-indigo-500" />
              <span>DPP Difficulty Breakdown &amp; Performance</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {dppDifficultyBreakdown.map((item) => (
                <div
                  key={item.key}
                  className="rounded-xl bg-slate-50 dark:bg-[#14151D] border border-slate-200 dark:border-zinc-800/90 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {item.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                      {item.completed}/{item.total} solved
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                      <span>Avg Score</span>
                      <span className="text-slate-900 dark:text-white font-semibold">
                        {item.avgScore}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full ${item.color} transition-all duration-300`}
                        style={{ width: `${item.avgScore}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {allBatchDpps.length === 0 ? (
              <div className="col-span-full rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
                No DPPs or tests in this batch yet.
              </div>
            ) : (
              allBatchDpps.map(({ dpp, subjectName }) => (
                <div
                  key={dpp.id}
                  className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                      DPP
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                        {subjectName} · {dpp.difficulty}
                      </div>
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                        {dpp.title}
                      </h3>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                        {dpp.questions.length} Qs
                        {dpp.completedScore !== undefined
                          ? ` · Score ${dpp.completedScore}%`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenDppQuiz(dpp)}
                    className="w-full py-2 px-3 rounded-lg bg-slate-100 dark:bg-[#191B26] hover:bg-indigo-600 hover:text-white text-xs font-semibold text-slate-800 dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>{dpp.completedScore !== undefined ? 'Retake' : 'Attempt'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {overviewTab === 'notes' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {allBatchNotes.length === 0 ? (
            <div className="col-span-full rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
              No PDF notes attached to this batch yet.
            </div>
          ) : (
            allBatchNotes.map(({ note, subjectName }) => (
              <div
                key={note.id}
                className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-4 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-2.5">
                  <FileText className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2">
                      {note.title}
                    </h3>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                      {subjectName} · {note.pages}p
                    </p>
                  </div>
                </div>

                <div className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#161722] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenNoteReader(note, subjectName)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopyLink(note.url, 'Notes PDF link copied')}
                    className="p-1 text-slate-500 dark:text-zinc-400 hover:text-indigo-500"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {overviewTab === 'announcements' && (
        <div className="space-y-3">
          {batch.announcements.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-8 text-center text-xs text-slate-500 dark:text-zinc-400">
              No announcements posted for this batch yet.
            </div>
          ) : (
            batch.announcements.map((ann) => (
              <div
                key={ann.id}
                className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-indigo-500 shrink-0" />
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                      {ann.title}
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-slate-400 dark:text-zinc-500 tabular-nums shrink-0">
                    {ann.pinned ? 'Pinned · ' : ''}
                    {formatRelativeTime(ann.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                  {ann.body}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
