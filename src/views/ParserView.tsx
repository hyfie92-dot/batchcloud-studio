import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Film,
  Plus,
  PlusCircle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Batch, ExamCategory, ParsedPreviewItem } from '../types/batch';
import { formatDuration } from '../data/sampleData';
import { createLocalStageUrl, parseBulkInput } from '../utils/parser';
import { probeVideoFileDuration, saveMediaFile } from '../utils/mediaStore';
import { captureDropPayloadSync, scanCapturedDropPayload } from '../utils/dropScanner';

interface ParserViewProps {
  batches: Batch[];
  preselectedBatchId: string | null;
  stripTrackingParams: boolean;
  autoDetectDuplicates: boolean;
  onImportLectures: (payload: {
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
  }) => void;
  onNotify: (title: string, description?: string) => void;
}

const SAMPLE_PASTE = `# Sample lecture playlist (.ts / .m3u8 / .mp4 / Markdown / CSV)
01. Alternating Current & Phasor Diagrams - https://cdn.vidcloud-study.local/jee/physics/ac-01-phasors.m3u8?utm_source=portal
02. [RLC Resonance & Power Factor](https://cdn.vidcloud-study.local/jee/physics/ac-02-resonance.ts)
03, Transformer Efficiency & Eddy Currents, https://cdn.vidcloud-study.local/jee/physics/ac-03-transformer.mp4
https://cdn.vidcloud-study.local/jee/physics/ac-01-phasors.m3u8`;

const VIDEO_FILE_REGEX = /\.(ts|mp4|m4v|webm|mkv|mov|ogv|ogg|avi)$/i;

export function ParserView({
  batches,
  preselectedBatchId,
  stripTrackingParams: initialStrip,
  autoDetectDuplicates: initialDupDetect,
  onImportLectures,
  onNotify,
}: ParserViewProps) {
  const [rawText, setRawText] = useState('');
  const [stripTracking, setStripTracking] = useState(initialStrip);
  const [dedupeEnabled, setDedupeEnabled] = useState(initialDupDetect);
  const [allowTitleOnly, setAllowTitleOnly] = useState(true);

  // Quick single-lecture composer
  const [quickTitle, setQuickTitle] = useState('');
  const [quickUrl, setQuickUrl] = useState('');

  // Queued local video files (via Object URL)
  const [localVideoItems, setLocalVideoItems] = useState<ParsedPreviewItem[]>([]);

  const [targetMode, setTargetMode] = useState<'existing' | 'new'>(
    preselectedBatchId || batches.length > 0 ? 'existing' : 'new'
  );
  const [targetBatchId, setTargetBatchId] = useState(
    preselectedBatchId || batches[0]?.id || ''
  );

  const selectedBatch = useMemo(
    () => batches.find((b) => b.id === targetBatchId) || batches[0] || null,
    [batches, targetBatchId]
  );

  const [targetSubjectId, setTargetSubjectId] = useState(
    selectedBatch?.subjects[0]?.id || ''
  );

  const selectedSubject = useMemo(
    () =>
      selectedBatch?.subjects.find((s) => s.id === targetSubjectId) ||
      selectedBatch?.subjects[0] ||
      null,
    [selectedBatch, targetSubjectId]
  );

  const [targetChapterId, setTargetChapterId] = useState(
    selectedSubject?.chapters[0]?.id || ''
  );
  const [createNewChapterInExisting, setCreateNewChapterInExisting] = useState(false);
  const [newChapterForExisting, setNewChapterForExisting] = useState('');

  const [newBatchTitle, setNewBatchTitle] = useState('');
  const [newBatchExam, setNewBatchExam] = useState<Exclude<ExamCategory, 'All'>>('JEE');
  const [newSubjectName, setNewSubjectName] = useState('Physics');
  const [newChapterTitle, setNewChapterTitle] = useState('Ch 01: Imported Module');

  const [isDragging, setIsDragging] = useState(false);
  const [titleOverrides, setTitleOverrides] = useState<Record<string, string>>({});
  const [selectionOverrides, setSelectionOverrides] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const quickVideoInputRef = useRef<HTMLInputElement>(null);

  // Keep preselectedBatchId -> subject -> chapter synchronized
  useEffect(() => {
    if (preselectedBatchId) {
      const b = batches.find((item) => item.id === preselectedBatchId);
      if (b) {
        setTargetMode('existing');
        setTargetBatchId(b.id);
        const firstSubj = b.subjects[0];
        setTargetSubjectId(firstSubj?.id ?? '');
        setTargetChapterId(firstSubj?.chapters[0]?.id ?? '');
      }
    }
  }, [preselectedBatchId, batches]);

  const existingUrls = useMemo(() => {
    if (!dedupeEnabled || targetMode !== 'existing' || !selectedBatch) {
      return new Set<string>();
    }
    const set = new Set<string>();
    selectedBatch.subjects.forEach((s) =>
      s.chapters.forEach((c) => c.lectures.forEach((l) => set.add(l.streamUrl)))
    );
    return set;
  }, [dedupeEnabled, targetMode, selectedBatch]);

  const parsedItems = useMemo(() => {
    const textItems = rawText.trim()
      ? parseBulkInput(rawText, {
          stripTrackingParams: stripTracking,
          existingNormalizedUrls: existingUrls,
          allowTitleOnly,
        })
      : [];

    const combined = [...localVideoItems, ...textItems];
    return combined.map((item, idx) => {
      const key = item.tempId.startsWith('local-')
        ? item.tempId
        : `${idx}:${item.normalizedUrl || item.rawInput}`;
      const overrideTitle = titleOverrides[key];
      const overrideSelected = selectionOverrides[key];
      const defaultSelect =
        item.isValid &&
        (!dedupeEnabled || (!item.isDuplicateInInput && !item.isDuplicateInTarget));

      return {
        ...item,
        index: item.index || idx + 1,
        tempId: key,
        title: overrideTitle !== undefined ? overrideTitle : item.title,
        selected: overrideSelected !== undefined ? overrideSelected : defaultSelect,
      };
    });
  }, [
    rawText,
    localVideoItems,
    stripTracking,
    dedupeEnabled,
    allowTitleOnly,
    existingUrls,
    titleOverrides,
    selectionOverrides,
  ]);

  const stats = useMemo(() => {
    let valid = 0;
    let duplicates = 0;
    let invalid = 0;
    let selected = 0;
    for (const item of parsedItems) {
      if (!item.isValid) invalid += 1;
      else valid += 1;
      if (item.isDuplicateInInput || item.isDuplicateInTarget) duplicates += 1;
      if (item.selected && item.isValid) selected += 1;
    }
    return { total: parsedItems.length, valid, duplicates, invalid, selected };
  }, [parsedItems]);

  const appendVideoFiles = async (files: File[]) => {
    const startIdx = localVideoItems.length;
    const added: ParsedPreviewItem[] = await Promise.all(
      files.map(async (file, idx) => {
        const [persistedUrl, durationSec] = await Promise.all([
          saveMediaFile(file, file.name),
          probeVideoFileDuration(file, file.name),
        ]);
        const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        const index = startIdx + idx + 1;
        return {
          tempId: `local-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          index,
          title: cleanTitle || `Local Lecture ${index}`,
          rawInput: file.name,
          sourceUrl: persistedUrl,
          normalizedUrl: persistedUrl,
          sourceFileName: file.name,
          domain: 'local-video',
          estimatedDurationSec: durationSec > 0 ? durationSec : 0,
          isValid: true,
          isDuplicateInInput: false,
          isDuplicateInTarget: false,
          selected: true,
        };
      })
    );
    setLocalVideoItems((prev) => [...prev, ...added]);
    onNotify(
      `Saved ${files.length} video file${files.length === 1 ? '' : 's'}`,
      files.map((f) => f.name).join(', ')
    );
  };

  const handleFilesLoad = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const videoFiles = files.filter(
      (f) => VIDEO_FILE_REGEX.test(f.name) || f.type.startsWith('video/')
    );
    const textFiles = files.filter((f) => !videoFiles.includes(f));

    if (videoFiles.length > 0) {
      await appendVideoFiles(videoFiles);
    }

    for (const file of textFiles) {
      if (file.size > 2_000_000) {
        onNotify('File too large', `${file.name} exceeds 2 MB.`);
        continue;
      }
      const text = await file.text();
      setRawText((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
      onNotify('Playlist loaded', `${file.name} parsed.`);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const captured = captureDropPayloadSync(e.dataTransfer);
    const scanned = await scanCapturedDropPayload(captured);
    if (scanned.videoFiles.length > 0) {
      await appendVideoFiles(scanned.videoFiles.map((v) => v.file));
    }
    for (const file of scanned.textFiles) {
      if (file.size > 2_000_000) continue;
      const text = await file.text();
      setRawText((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
      onNotify('Playlist loaded', `${file.name} parsed.`);
    }
  };

  const buildQuickLine = () => {
    const title = quickTitle.trim();
    const url = quickUrl.trim();
    if (!title && !url) return '';
    return title && url
      ? `${title} - ${url}`
      : url
        ? url
        : `${title} - ${createLocalStageUrl(title, parsedItems.length + 1)}`;
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const line = buildQuickLine();
    if (!line) return;

    setRawText((prev) => (prev.trim() ? `${prev.trim()}\n${line}` : line));
    setQuickTitle('');
    setQuickUrl('');
    onNotify('Lecture queued for import', quickTitle.trim() || quickUrl.trim());
  };

  const handleQuickImportNow = () => {
    const line = buildQuickLine();
    if (!line || targetMode !== 'existing' || !selectedBatch) return;
    if (createNewChapterInExisting && !newChapterForExisting.trim()) {
      onNotify('Chapter name required', 'Enter a name for the new chapter.');
      return;
    }

    const parsed = parseBulkInput(line, {
      stripTrackingParams: stripTracking,
      existingNormalizedUrls: new Set(),
      allowTitleOnly: true,
    }).filter((i) => i.isValid);

    if (parsed.length === 0) {
      onNotify('Invalid lecture URL', 'Please check the stream URL or leave it blank.');
      return;
    }

    onImportLectures({
      mode: 'existing',
      targetBatchId: selectedBatch.id,
      targetSubjectId: selectedSubject?.id,
      targetChapterId: createNewChapterInExisting
        ? undefined
        : selectedSubject?.chapters.find((c) => c.id === targetChapterId)?.id ||
          selectedSubject?.chapters[0]?.id,
      newChapterTitleForExisting: createNewChapterInExisting
        ? newChapterForExisting.trim()
        : undefined,
      items: parsed,
    });
    setQuickTitle('');
    setQuickUrl('');
  };

  const handleCommit = () => {
    const selectedItems = parsedItems.filter((i) => i.selected && i.isValid);
    if (selectedItems.length === 0) {
      onNotify(
        'No valid lectures selected',
        'Use Quick Add, drop video files, or paste links above.'
      );
      return;
    }
    if (targetMode === 'new' && !newBatchTitle.trim()) {
      onNotify('Batch title required', 'Enter a title for the new study batch.');
      return;
    }
    if (
      targetMode === 'existing' &&
      createNewChapterInExisting &&
      !newChapterForExisting.trim()
    ) {
      onNotify('Chapter name required', 'Enter a name for the new chapter.');
      return;
    }

    onImportLectures({
      mode: targetMode,
      targetBatchId: selectedBatch?.id,
      targetSubjectId: selectedSubject?.id,
      targetChapterId: createNewChapterInExisting
        ? undefined
        : selectedSubject?.chapters.find((c) => c.id === targetChapterId)?.id ||
          selectedSubject?.chapters[0]?.id,
      newChapterTitleForExisting: createNewChapterInExisting
        ? newChapterForExisting.trim()
        : undefined,
      newBatchTitle: newBatchTitle.trim(),
      newBatchExam,
      newSubjectName: newSubjectName.trim() || 'General',
      newChapterTitle: newChapterTitle.trim() || 'Ch 01: Module One',
      items: selectedItems,
    });
    setRawText('');
    setLocalVideoItems([]);
    setTitleOverrides({});
    setSelectionOverrides({});
    setNewBatchTitle('');
    setNewChapterForExisting('');
    setCreateNewChapterInExisting(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Add &amp; Import Lectures
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Add individual lectures, load local video files (.ts, .mp4, .mkv, .webm), or bulk-import playlists (.m3u8, .txt, .csv).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setRawText(SAMPLE_PASTE);
              setTitleOverrides({});
              setSelectionOverrides({});
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0F1015] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/40 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>Load Sample Playlist</span>
          </button>
          {(rawText || localVideoItems.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setRawText('');
                setLocalVideoItems([]);
                setTitleOverrides({});
                setSelectionOverrides({});
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Add Single Lecture Bar */}
      <form
        onSubmit={handleQuickAdd}
        className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        <div className="md:col-span-4">
          <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
            Quick Add Lecture Title
          </label>
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="e.g., Lec 04: Electromagnetic Induction"
            className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>

        <div className="md:col-span-5">
          <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
            Video / Stream URL (optional — .ts, .m3u8, .mp4, YouTube)
          </label>
          <input
            type="text"
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            placeholder="https://... (leave blank for Study Stage lecture)"
            className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>

        <div className="md:col-span-3 flex items-center gap-2">
          <input
            ref={quickVideoInputRef}
            type="file"
            multiple
            accept="video/*,.ts,.mp4,.m4v,.webm,.mkv,.mov,.ogv,.ogg,.avi,.m3u8"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) handleFilesLoad(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => quickVideoInputRef.current?.click()}
            title="Pick local video files (.ts, .mp4, .mkv)"
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:border-indigo-500/50 hover:text-indigo-500 shrink-0"
          >
            <Film className="w-4 h-4" />
          </button>
          <button
            type="submit"
            disabled={!quickTitle.trim() && !quickUrl.trim()}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#09090B] hover:border-indigo-500/50 disabled:opacity-45 text-slate-700 dark:text-zinc-200 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Queue</span>
          </button>
          {targetMode === 'existing' && selectedBatch && (
            <button
              type="button"
              onClick={handleQuickImportNow}
              disabled={!quickTitle.trim() && !quickUrl.trim()}
              className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white whitespace-nowrap"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Add Now</span>
            </button>
          )}
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Bulk Input & File Dropzone */}
        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 flex flex-col gap-3.5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-lg border border-dashed px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
              isDragging
                ? 'border-indigo-500 bg-indigo-500/10'
                : 'border-slate-300 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#09090B]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FileUp className="w-4 h-4 text-indigo-500 shrink-0" />
              <span className="text-xs text-slate-600 dark:text-zinc-300 truncate">
                Drop <span className="font-mono">.ts / .mp4 / .mkv</span> videos or{' '}
                <span className="font-mono">.txt / .csv / .m3u8</span> playlists here
              </span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.csv,.m3u,.m3u8,.md,video/*,.ts,.mp4,.m4v,.webm,.mkv,.mov,.ogv,.ogg,.avi"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleFilesLoad(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#14151D] text-slate-700 dark:text-zinc-200 hover:border-indigo-500/50 whitespace-nowrap shrink-0"
            >
              Choose Files
            </button>
          </div>

          <textarea
            rows={8}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={
              'Paste URLs, M3U8 lines, CSV, or plain lecture titles (one per line):\n01. Electrostatics Recap - https://cdn.example.org/lec01.ts\n02. Gauss Law Problems'
            }
            className="w-full flex-1 px-3.5 py-3 text-xs font-mono leading-relaxed rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-600 dark:text-zinc-300">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowTitleOnly}
                  onChange={(e) => setAllowTitleOnly(e.target.checked)}
                  className="rounded border-slate-300 dark:border-zinc-600 text-indigo-600"
                />
                <span>Allow title-only lines</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stripTracking}
                  onChange={(e) => setStripTracking(e.target.checked)}
                  className="rounded border-slate-300 dark:border-zinc-600 text-indigo-600"
                />
                <span>Strip tracking params</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dedupeEnabled}
                  onChange={(e) => setDedupeEnabled(e.target.checked)}
                  className="rounded border-slate-300 dark:border-zinc-600 text-indigo-600"
                />
                <span>Auto-skip duplicates</span>
              </label>
            </div>

            {stats.total > 0 && (
              <span className="font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                {stats.valid} valid · {stats.duplicates} dup · {stats.invalid} invalid
              </span>
            )}
          </div>
        </div>

        {/* Target Classroom Assignment */}
        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Target Batch &amp; Chapter
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Assign queued lectures into an existing chapter or create a new study batch.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#09090B]">
              <button
                type="button"
                onClick={() => setTargetMode('existing')}
                disabled={batches.length === 0}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  targetMode === 'existing'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                Existing Batch
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('new')}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  targetMode === 'new'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400'
                }`}
              >
                Create New Batch
              </button>
            </div>

            {targetMode === 'existing' && selectedBatch ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                    Batch
                  </label>
                  <select
                    value={selectedBatch.id}
                    onChange={(e) => {
                      const nextBatch = batches.find((b) => b.id === e.target.value);
                      setTargetBatchId(e.target.value);
                      const firstSubj = nextBatch?.subjects[0];
                      setTargetSubjectId(firstSubj?.id ?? '');
                      setTargetChapterId(firstSubj?.chapters[0]?.id ?? '');
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title}
                        {b.archived ? ' (Archived)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      Subject
                    </label>
                    <select
                      value={selectedSubject?.id ?? ''}
                      onChange={(e) => {
                        const subj = selectedBatch.subjects.find(
                          (s) => s.id === e.target.value
                        );
                        setTargetSubjectId(e.target.value);
                        setTargetChapterId(subj?.chapters[0]?.id ?? '');
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    >
                      {selectedBatch.subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                        Chapter
                      </label>
                      <button
                        type="button"
                        onClick={() => setCreateNewChapterInExisting((v) => !v)}
                        className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        {createNewChapterInExisting ? 'Pick Existing' : '+ New Chapter'}
                      </button>
                    </div>
                    {createNewChapterInExisting ? (
                      <input
                        type="text"
                        value={newChapterForExisting}
                        onChange={(e) => setNewChapterForExisting(e.target.value)}
                        placeholder="Ch 03: New Topic"
                        className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                      />
                    ) : (
                      <select
                        value={
                          selectedSubject?.chapters.find((c) => c.id === targetChapterId)
                            ?.id ||
                          selectedSubject?.chapters[0]?.id ||
                          ''
                        }
                        onChange={(e) => setTargetChapterId(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                      >
                        {selectedSubject?.chapters.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      Batch Title
                    </label>
                    <input
                      type="text"
                      value={newBatchTitle}
                      onChange={(e) => setNewBatchTitle(e.target.value)}
                      placeholder="e.g., Crash Physics 2026"
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      Exam
                    </label>
                    <select
                      value={newBatchExam}
                      onChange={(e) =>
                        setNewBatchExam(e.target.value as Exclude<ExamCategory, 'All'>)
                      }
                      className="w-full px-2.5 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    >
                      <option value="JEE">JEE</option>
                      <option value="NEET">NEET</option>
                      <option value="Foundation">Foundation</option>
                      <option value="Engineering">Engineering</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      Subject
                    </label>
                    <input
                      type="text"
                      value={newSubjectName}
                      onChange={(e) => setNewSubjectName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                      Chapter
                    </label>
                    <input
                      type="text"
                      value={newChapterTitle}
                      onChange={(e) => setNewChapterTitle(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-2">
            {stats.selected === 0 && (
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Add a lecture above, drop video files, or paste links to enable import.
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                {stats.selected} lecture{stats.selected === 1 ? '' : 's'} selected
              </span>
              <button
                type="button"
                onClick={handleCommit}
                disabled={stats.selected === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white whitespace-nowrap"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>
                  Import {stats.selected} Lecture{stats.selected === 1 ? '' : 's'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Preview Table */}
      <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-zinc-800/90 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Parsed Lectures Preview
          </h2>
          {parsedItems.length > 0 && (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-zinc-400">
              {parsedItems.length} item{parsedItems.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {parsedItems.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-zinc-400">
            Use Quick Add above, drop video files (.ts, .mp4, .mkv), or paste stream URLs/titles to preview and edit lectures before importing.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 text-[11px] font-medium text-slate-500 dark:text-zinc-400 bg-slate-50/70 dark:bg-[#09090B]">
                  <th className="py-2.5 pl-4 pr-2 w-9">Add</th>
                  <th className="py-2.5 px-3 w-12">#</th>
                  <th className="py-2.5 px-3">Lecture Title (editable)</th>
                  <th className="py-2.5 px-3">Stream / Video Source</th>
                  <th className="py-2.5 px-3 text-right">Est. Duration</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800/80 text-xs">
                {parsedItems.map((item) => {
                  const isDup = item.isDuplicateInInput || item.isDuplicateInTarget;
                  return (
                    <tr
                      key={item.tempId}
                      className={
                        !item.isValid
                          ? 'bg-rose-500/5'
                          : isDup
                            ? 'bg-amber-500/5'
                            : 'hover:bg-slate-50 dark:hover:bg-zinc-900/60'
                      }
                    >
                      <td className="py-2.5 pl-4 pr-2">
                        <input
                          type="checkbox"
                          disabled={!item.isValid}
                          checked={item.selected}
                          onChange={(e) =>
                            setSelectionOverrides((prev) => ({
                              ...prev,
                              [item.tempId]: e.target.checked,
                            }))
                          }
                          className="rounded border-slate-300 dark:border-zinc-600 text-indigo-600"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                        {String(item.index).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 px-3 min-w-[220px]">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setTitleOverrides((prev) => ({
                              ...prev,
                              [item.tempId]: e.target.value,
                            }))
                          }
                          className="w-full px-2 py-1 text-xs rounded bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 focus:border-indigo-500 focus:bg-white dark:focus:bg-[#09090B] text-slate-900 dark:text-zinc-100 focus:outline-none"
                        />
                      </td>
                      <td className="py-2.5 px-3 max-w-[300px]">
                        <span className="font-mono text-slate-600 dark:text-zinc-300 block truncate">
                          {item.normalizedUrl || item.sourceUrl}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-zinc-300 whitespace-nowrap">
                        {item.isValid ? formatDuration(item.estimatedDurationSec) : '—'}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                        {!item.isValid ? (
                          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>{item.errorReason || 'Invalid'}</span>
                          </span>
                        ) : isDup ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Duplicate</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Ready</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
