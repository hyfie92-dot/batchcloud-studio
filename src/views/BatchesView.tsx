import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Download,
  FolderUp,
  Heart,
  Layers,
  Play,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { Batch, ExamCategory, LastUploadedSummary } from '../types/batch';
import {
  computeBatchStats,
  findLectureLocation,
  formatDuration,
  formatRelativeTime,
} from '../data/sampleData';

export type BatchCatalogTab = 'all' | 'favorites' | 'archived';

interface BatchesViewProps {
  activeTab: BatchCatalogTab;
  onChangeTab: (tab: BatchCatalogTab) => void;
  batches: Batch[];
  lastWatched?: {
    batchId: string;
    subjectId: string;
    chapterId: string;
    lectureId: string;
  };
  lastUploaded?: LastUploadedSummary;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenBatch: (batchId: string) => void;
  onWatchLecture: (batchId: string, lectureId: string) => void;
  onToggleEnroll: (batchId: string) => void;
  onToggleArchive: (batchId: string) => void;
  onOpenExport: (batch: Batch) => void;
  onDeleteBatch: (batchId: string) => void;
}

const EXAM_CATEGORIES: ExamCategory[] = [
  'All',
  'JEE',
  'NEET',
  'Foundation',
  'Engineering',
];

type SortOption = 'date-added' | 'name' | 'progress';
type SmartGroupMode = 'off' | 'subject' | 'faculty';

interface SmartBatchGroup {
  key: string;
  label: string;
  secondaryTags: string[];
  batches: Batch[];
  totalLectures: number;
}

function getBatchPrimaryMeta(batch: Batch): {
  primarySubject: string;
  primaryFaculty: string;
  allSubjects: string[];
  allFaculty: string[];
} {
  if (!batch.subjects || batch.subjects.length === 0) {
    return {
      primarySubject: 'General',
      primaryFaculty: 'Course Faculty',
      allSubjects: ['General'],
      allFaculty: ['Course Faculty'],
    };
  }

  let dominant = batch.subjects[0];
  let bestScore = -1;
  const allSubjects: string[] = [];
  const allFaculty: string[] = [];

  for (const subj of batch.subjects) {
    const sName = subj.name?.trim() || 'General';
    const fName = subj.faculty?.trim() || 'Course Faculty';
    if (!allSubjects.includes(sName)) allSubjects.push(sName);
    if (!allFaculty.includes(fName)) allFaculty.push(fName);

    const lectureCount = subj.chapters.reduce((sum, ch) => sum + ch.lectures.length, 0);
    const score = lectureCount * 100 + subj.chapters.length;
    if (score > bestScore) {
      bestScore = score;
      dominant = subj;
    }
  }

  return {
    primarySubject: dominant.name?.trim() || 'General',
    primaryFaculty: dominant.faculty?.trim() || 'Course Faculty',
    allSubjects,
    allFaculty,
  };
}

export function BatchesView({
  activeTab,
  onChangeTab,
  batches,
  lastWatched,
  lastUploaded,
  searchInputRef,
  onOpenBatch,
  onWatchLecture,
  onToggleEnroll,
  onToggleArchive,
  onOpenExport,
  onDeleteBatch,
}: BatchesViewProps) {
  const [examFilter, setExamFilter] = useState<ExamCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('date-added');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Ephemeral Smart Group UI state (temporary collapsible headers, not persisted)
  const [smartGroupBy, setSmartGroupBy] = useState<SmartGroupMode>('off');
  const [preferredGroupMode, setPreferredGroupMode] = useState<'subject' | 'faculty'>('subject');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const counts = useMemo(() => {
    const active = batches.filter((b) => !b.archived);
    return {
      all: active.length,
      favorites: active.filter((b) => b.enrolled).length,
      archived: batches.filter((b) => Boolean(b.archived)).length,
    };
  }, [batches]);

  const continueContext = useMemo(() => {
    if (!lastWatched) return null;
    const found = findLectureLocation(batches, lastWatched.batchId, lastWatched.lectureId);
    if (!found || found.batch.archived) return null;
    return found;
  }, [batches, lastWatched]);

  const lastUploadedContext = useMemo(() => {
    if (!lastUploaded) return null;
    const batch = batches.find((b) => b.id === lastUploaded.batchId);
    if (!batch || batch.archived) return null;
    const lectureLoc = lastUploaded.lectureId
      ? findLectureLocation(batches, lastUploaded.batchId, lastUploaded.lectureId)
      : null;
    return {
      summary: lastUploaded,
      batch,
      lecture: lectureLoc?.lecture ?? null,
    };
  }, [batches, lastUploaded]);

  const visibleBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = batches.filter((b) => {
      const isArchived = Boolean(b.archived);
      if (activeTab === 'archived' && !isArchived) return false;
      if (activeTab === 'all' && isArchived) return false;
      if (activeTab === 'favorites' && (isArchived || !b.enrolled)) return false;

      if (examFilter !== 'All' && b.exam !== examFilter) return false;
      if (q) {
        const matchesBatch =
          b.title.toLowerCase().includes(q) ||
          b.subtitle.toLowerCase().includes(q) ||
          b.exam.toLowerCase().includes(q) ||
          b.level.toLowerCase().includes(q);
        const matchesSubjectOrChapter = b.subjects.some(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            s.faculty.toLowerCase().includes(q) ||
            s.chapters.some(
              (c) =>
                c.title.toLowerCase().includes(q) ||
                c.lectures.some((l) => l.title.toLowerCase().includes(q))
            )
        );
        if (!matchesBatch && !matchesSubjectOrChapter) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'progress') {
        return computeBatchStats(b).progressPercent - computeBatchStats(a).progressPercent;
      }
      if (sortBy === 'name') {
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'date-added') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [batches, activeTab, examFilter, searchQuery, sortBy]);

  const smartGroups = useMemo<SmartBatchGroup[]>(() => {
    if (smartGroupBy === 'off') return [];

    const bucketMap = new Map<
      string,
      { label: string; batches: Batch[]; secondarySet: Set<string>; totalLectures: number }
    >();

    for (const batch of visibleBatches) {
      const meta = getBatchPrimaryMeta(batch);
      const label = smartGroupBy === 'subject' ? meta.primarySubject : meta.primaryFaculty;
      const key = `${smartGroupBy}:${label.toLowerCase()}`;
      const secondaryList = smartGroupBy === 'subject' ? meta.allFaculty : meta.allSubjects;
      const batchLectures = computeBatchStats(batch).lectureCount;

      const existing = bucketMap.get(key);
      if (existing) {
        existing.batches.push(batch);
        existing.totalLectures += batchLectures;
        secondaryList.forEach((tag) => existing.secondarySet.add(tag));
      } else {
        bucketMap.set(key, {
          label,
          batches: [batch],
          secondarySet: new Set(secondaryList),
          totalLectures: batchLectures,
        });
      }
    }

    return Array.from(bucketMap.entries())
      .map(([key, value]) => ({
        key,
        label: value.label,
        secondaryTags: Array.from(value.secondarySet),
        batches: value.batches,
        totalLectures: value.totalLectures,
      }))
      .sort((a, b) => {
        if (b.batches.length !== a.batches.length) {
          return b.batches.length - a.batches.length;
        }
        return a.label.localeCompare(b.label);
      });
  }, [visibleBatches, smartGroupBy]);

  const handleToggleSmartGroup = () => {
    if (smartGroupBy === 'off') {
      setSmartGroupBy(preferredGroupMode);
      setCollapsedGroups({});
    } else {
      setSmartGroupBy('off');
      setCollapsedGroups({});
    }
  };

  const handleSwitchGroupMode = (mode: 'subject' | 'faculty') => {
    setPreferredGroupMode(mode);
    setSmartGroupBy(mode);
    setCollapsedGroups({});
  };

  const toggleGroupCollapsed = (groupKey: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const allGroupsCollapsed =
    smartGroups.length > 0 && smartGroups.every((g) => Boolean(collapsedGroups[g.key]));

  const handleToggleCollapseAll = () => {
    if (allGroupsCollapsed) {
      setCollapsedGroups({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of smartGroups) {
        next[g.key] = true;
      }
      setCollapsedGroups(next);
    }
  };

  const renderBatchCard = (batch: Batch) => {
    const stats = computeBatchStats(batch);
    const imgFailed = failedImages[batch.id];
    const isArchived = Boolean(batch.archived);
    const primaryMeta = getBatchPrimaryMeta(batch);

    return (
      <article
        key={batch.id}
        style={
          batch.accentColor
            ? {
                borderLeftColor: batch.accentColor,
                borderLeftWidth: '3px',
                backgroundImage: `linear-gradient(155deg, ${batch.accentColor}14 0%, transparent 42%)`,
              }
            : undefined
        }
        className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 hover:border-indigo-500/60 overflow-hidden flex flex-col justify-between transition-colors"
      >
        <div>
          {/* 16:9 Course Cover with Top-Right Favorite Heart */}
          <div className="relative aspect-video bg-zinc-900 overflow-hidden group">
            <button
              type="button"
              onClick={() => onOpenBatch(batch.id)}
              className="w-full h-full block focus:outline-none"
            >
              {!imgFailed && batch.coverImage ? (
                <img
                  src={batch.coverImage}
                  alt={batch.title}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [batch.id]: true }))
                  }
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-indigo-950 flex items-center justify-center">
                  <BookOpen className="w-9 h-9 text-indigo-400/70" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleEnroll(batch.id);
              }}
              title={
                batch.enrolled
                  ? 'Remove from Favorite Batches'
                  : 'Add to Favorite Batches'
              }
              aria-label={
                batch.enrolled
                  ? 'Remove from Favorite Batches'
                  : 'Add to Favorite Batches'
              }
              className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-sm transition-colors ${
                batch.enrolled
                  ? 'bg-indigo-600 text-white'
                  : 'bg-black/55 text-white/85 hover:bg-black/80 hover:text-white'
              }`}
            >
              <Heart
                className={`w-4 h-4 ${batch.enrolled ? 'fill-current' : ''}`}
              />
            </button>

            <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-200 pointer-events-none">
              <span className="truncate">{batch.level}</span>
              <span className="shrink-0">{stats.lectureCount} Lectures</span>
            </div>
          </div>

          {/* Body (Zero-pill clean inline metadata) */}
          <div className="p-4 space-y-2.5">
            <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 truncate">
              {batch.exam} · {primaryMeta.primarySubject} · {batch.language}
              {isArchived ? ' · Archived' : ''}
            </div>

            <div>
              <button
                type="button"
                onClick={() => onOpenBatch(batch.id)}
                className="text-left block w-full group focus:outline-none"
              >
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-2 leading-snug">
                  {batch.title}
                </h2>
              </button>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 line-clamp-1">
                {batch.subtitle}
              </p>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                <span>
                  {stats.watchedCount}/{stats.lectureCount} watched
                </span>
                <span className="text-slate-800 dark:text-zinc-200">
                  {stats.progressPercent}%
                </span>
              </div>
              <div className="w-full h-1 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-200"
                  style={{ width: `${stats.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card Actions */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-zinc-800/80 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenBatch(batch.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors whitespace-nowrap"
          >
            <Play className="w-3 h-3" />
            <span>Let&apos;s Study</span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onToggleArchive(batch.id)}
              title={isArchived ? 'Restore from Archive' : 'Archive batch'}
              aria-label={isArchived ? 'Restore from Archive' : 'Archive batch'}
              className={`p-1.5 rounded-md transition-colors ${
                isArchived
                  ? 'text-indigo-500 hover:bg-indigo-500/10'
                  : 'text-slate-400 dark:text-zinc-500 hover:text-indigo-500 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
            >
              {isArchived ? (
                <ArchiveRestore className="w-3.5 h-3.5" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onOpenExport(batch)}
              title="Export batch playlist"
              aria-label="Export batch playlist"
              className="p-1.5 rounded-md text-slate-400 dark:text-zinc-500 hover:text-slate-800 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onDeleteBatch(batch.id)}
              title="Delete batch"
              aria-label="Delete batch"
              className="p-1.5 rounded-md text-slate-400 dark:text-zinc-500 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-5">
      {/* Full-Width Search Input */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search batches by name, class, subject, faculty..."
          className="w-full pl-11 pr-10 py-3 text-sm rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500/60"
        />
        <kbd className="hidden sm:inline-block absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400 dark:text-zinc-500 border border-slate-200 dark:border-zinc-800 rounded px-1.5 py-0.5">
          /
        </kbd>
      </div>

      {/* Primary Tabs (All Batches | Favorite Batches | Archived) + Category / Smart Group / Sort */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeTab('all')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'all'
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-950/30'
                : 'bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
            }`}
          >
            All Batches ({counts.all})
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('favorites')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'favorites'
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-950/30'
                : 'bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
            }`}
          >
            Favorite Batches ({counts.favorites})
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('archived')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'archived'
                ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-950/30'
                : 'bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 text-slate-700 dark:text-zinc-300 hover:border-indigo-500/40'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Archived ({counts.archived})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 overflow-x-auto">
            {EXAM_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setExamFilter(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  examFilter === cat
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Smart Group Toggle + Mode Switch */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleSmartGroup}
              aria-pressed={smartGroupBy !== 'off'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                smartGroupBy !== 'off'
                  ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm shadow-indigo-950/30'
                  : 'bg-white dark:bg-[#0F1015] border-slate-200 dark:border-zinc-800/90 text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Smart Group</span>
            </button>

            {smartGroupBy !== 'off' && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90">
                <button
                  type="button"
                  onClick={() => handleSwitchGroupMode('subject')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    smartGroupBy === 'subject'
                      ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Subject
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchGroupMode('faculty')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    smartGroupBy === 'faculty'
                      ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Faculty
                </button>
              </div>
            )}
          </div>

          <select
            aria-label="Sort batches"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 text-slate-700 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          >
            <option value="date-added">Date Added</option>
            <option value="name">Name</option>
            <option value="progress">Completion Progress</option>
          </select>
        </div>
      </div>

      {/* Continue Studying & Last Uploaded Quick-Resume Strips */}
      {(continueContext || lastUploadedContext) && activeTab !== 'archived' && (
        <div
          className={`grid grid-cols-1 ${
            continueContext && lastUploadedContext ? 'lg:grid-cols-2' : ''
          } gap-4`}
        >
          {continueContext && (
            <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-medium text-indigo-600 dark:text-indigo-400 truncate">
                  Continue Studying · {continueContext.subjectName} · {continueContext.chapterTitle}
                </div>
                <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                  {continueContext.lecture.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 truncate tabular-nums">
                  {continueContext.batch.title} · {formatDuration(continueContext.lecture.watchedSeconds)} /{' '}
                  {formatDuration(continueContext.lecture.durationSec)}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenBatch(continueContext.batch.id)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40 whitespace-nowrap"
                >
                  Open Batch
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onWatchLecture(continueContext.batch.id, continueContext.lecture.id)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Resume</span>
                </button>
              </div>
            </div>
          )}

          {lastUploadedContext && (
            <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <FolderUp className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Last Uploaded · {lastUploadedContext.summary.fileCount} lecture
                    {lastUploadedContext.summary.fileCount === 1 ? '' : 's'} ·{' '}
                    {formatRelativeTime(lastUploadedContext.summary.uploadedAt)}
                  </span>
                </div>
                <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                  {lastUploadedContext.lecture?.title ||
                    lastUploadedContext.summary.lectureTitle ||
                    lastUploadedContext.batch.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                  {lastUploadedContext.batch.title}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenBatch(lastUploadedContext.batch.id)}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40 whitespace-nowrap"
                >
                  Open Batch
                </button>
                {lastUploadedContext.lecture && (
                  <button
                    type="button"
                    onClick={() =>
                      onWatchLecture(
                        lastUploadedContext.batch.id,
                        lastUploadedContext.lecture!.id
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Play Upload</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Batch Cards Grid (Ungrouped OR Smart Grouped with Collapsible Headers) */}
      {visibleBatches.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 py-16 px-6 text-center space-y-3">
          <div className="flex justify-center">
            {activeTab === 'favorites' ? (
              <Heart className="w-9 h-9 text-indigo-500" />
            ) : activeTab === 'archived' ? (
              <Archive className="w-9 h-9 text-indigo-500" />
            ) : (
              <BookOpen className="w-9 h-9 text-indigo-500" />
            )}
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {activeTab === 'favorites'
              ? 'No Favorite Batches'
              : activeTab === 'archived'
                ? 'No Archived Batches'
                : 'No Matching Batches'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-sm mx-auto leading-relaxed">
            {activeTab === 'favorites'
              ? "You haven't added any batches to your favorites yet. Click the heart icon on any batch card to pin it here."
              : activeTab === 'archived'
                ? 'Archive inactive batches from the catalog to hide them without deleting your progress.'
                : 'Try switching back to All or clearing your search query.'}
          </p>
          <div className="pt-2">
            {activeTab !== 'all' ? (
              <button
                type="button"
                onClick={() => onChangeTab('all')}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                Browse All Batches
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setExamFilter('All');
                  setSearchQuery('');
                }}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      ) : smartGroupBy !== 'off' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
            <span className="tabular-nums">
              Grouped by {smartGroupBy === 'subject' ? 'Subject' : 'Faculty Tag'} ·{' '}
              {smartGroups.length} group{smartGroups.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={handleToggleCollapseAll}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
            >
              {allGroupsCollapsed ? 'Expand all' : 'Collapse all'}
            </button>
          </div>

          <div className="space-y-4">
            {smartGroups.map((group) => {
              const isCollapsed = Boolean(collapsedGroups[group.key]);

              return (
                <section
                  key={group.key}
                  className="rounded-xl bg-slate-50/70 dark:bg-[#0B0C10] border border-slate-200 dark:border-zinc-800/80 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleGroupCollapsed(group.key)}
                    aria-expanded={!isCollapsed}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left bg-white dark:bg-[#0F1015] hover:bg-slate-50 dark:hover:bg-zinc-900/70 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-indigo-500 shrink-0" />
                      )}

                      {smartGroupBy === 'subject' ? (
                        <BookOpen className="w-4 h-4 text-indigo-500 shrink-0" />
                      ) : (
                        <Users className="w-4 h-4 text-indigo-500 shrink-0" />
                      )}

                      <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {group.label}
                      </span>

                      <span className="hidden sm:inline text-xs text-slate-500 dark:text-zinc-400 truncate tabular-nums">
                        · {group.batches.length}{' '}
                        {group.batches.length === 1 ? 'batch' : 'batches'} ·{' '}
                        {group.totalLectures} lectures
                        {group.secondaryTags.length > 0
                          ? ` · ${group.secondaryTags.join(', ')}`
                          : ''}
                      </span>
                    </div>

                    <span className="sm:hidden text-xs font-mono tabular-nums text-slate-500 dark:text-zinc-400 shrink-0">
                      {group.batches.length}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="p-4 border-t border-slate-200 dark:border-zinc-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {group.batches.map((batch) => renderBatchCard(batch))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {visibleBatches.map((batch) => renderBatchCard(batch))}
        </div>
      )}
    </div>
  );
}
