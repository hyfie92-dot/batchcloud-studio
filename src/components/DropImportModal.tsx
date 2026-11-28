import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Film,
  FolderOpen,
  Loader2,
  Plus,
  UploadCloud,
  X,
} from 'lucide-react';
import { Batch, ExamCategory } from '../types/batch';
import { BATCH_ACCENT_PRESETS } from '../data/sampleData';
import { DroppedMediaScanResult, DroppedVideoFile } from '../utils/dropScanner';
import { probeVideoFileDuration, saveMediaFile } from '../utils/mediaStore';

export interface PersistedDroppedLecture {
  title: string;
  streamUrl: string;
  sourceFileName: string;
  durationSec: number;
  subjectName: string;
  chapterTitle: string;
}

export interface DropImportCommitPayload {
  mode: 'new' | 'existing';
  newBatchTitle: string;
  newBatchExam: Exclude<ExamCategory, 'All'>;
  faculty: string;
  accentColor?: string;
  targetBatchId?: string;
  targetSubjectId?: string;
  targetChapterId?: string;
  preserveFolderStructure: boolean;
  lectures: PersistedDroppedLecture[];
}

interface DropImportModalProps {
  scanResult: DroppedMediaScanResult | null;
  batches: Batch[];
  defaultBatchId?: string | null;
  onClose: () => void;
  onConfirmImport: (payload: DropImportCommitPayload) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function DropImportModal({
  scanResult,
  batches,
  defaultBatchId,
  onClose,
  onConfirmImport,
}: DropImportModalProps) {
  const [mode, setMode] = useState<'new' | 'existing'>(
    defaultBatchId ? 'existing' : scanResult?.hasFolders || batches.length === 0 ? 'new' : 'existing'
  );
  const [newBatchTitle, setNewBatchTitle] = useState('');
  const [newBatchExam, setNewBatchExam] = useState<Exclude<ExamCategory, 'All'>>('JEE');
  const [faculty, setFaculty] = useState('Local Instructor');
  const [accentColor, setAccentColor] = useState<string | undefined>(
    BATCH_ACCENT_PRESETS[0].value
  );

  const [targetBatchId, setTargetBatchId] = useState(
    defaultBatchId || batches[0]?.id || ''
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
  const [preserveFolderStructure, setPreserveFolderStructure] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  useEffect(() => {
    if (!scanResult) return;
    const defaultTitle =
      scanResult.rootFolderName?.replace(/[-_]+/g, ' ').trim() ||
      (scanResult.videoFiles.length === 1
        ? scanResult.videoFiles[0].title
        : `Uploaded Batch (${scanResult.videoFiles.length} Lectures)`);
    setNewBatchTitle(defaultTitle);

    const preferExisting = Boolean(defaultBatchId) || (!scanResult.hasFolders && batches.length > 0);
    setMode(preferExisting ? 'existing' : 'new');
    if (defaultBatchId) {
      setTargetBatchId(defaultBatchId);
    }
    setPreserveFolderStructure(scanResult.hasFolders);
    setIsSaving(false);
    setProgress({ done: 0, total: scanResult.videoFiles.length });
  }, [scanResult, defaultBatchId, batches.length]);

  useEffect(() => {
    if (selectedBatch) {
      setTargetSubjectId(selectedBatch.subjects[0]?.id || '');
    }
  }, [selectedBatch?.id]);

  useEffect(() => {
    if (selectedSubject) {
      setTargetChapterId(selectedSubject.chapters[0]?.id || '');
    }
  }, [selectedSubject?.id]);

  const folderGroups = useMemo(() => {
    if (!scanResult) return [];
    const map = new Map<string, { label: string; files: DroppedVideoFile[] }>();
    for (const vf of scanResult.videoFiles) {
      const key =
        vf.subjectName !== 'General'
          ? `${vf.subjectName} / ${vf.chapterTitle}`
          : vf.chapterTitle;
      const existing = map.get(key);
      if (existing) {
        existing.files.push(vf);
      } else {
        map.set(key, { label: key, files: [vf] });
      }
    }
    return Array.from(map.values());
  }, [scanResult]);

  const totalSizeBytes = useMemo(
    () =>
      scanResult
        ? scanResult.videoFiles.reduce((acc, item) => acc + item.file.size, 0)
        : 0,
    [scanResult]
  );

  if (!scanResult) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || scanResult.videoFiles.length === 0) return;

    setIsSaving(true);
    setProgress({ done: 0, total: scanResult.videoFiles.length });

    const persisted: PersistedDroppedLecture[] = [];
    for (let i = 0; i < scanResult.videoFiles.length; i++) {
      const item = scanResult.videoFiles[i];
      const [streamUrl, durationSec] = await Promise.all([
        saveMediaFile(item.file, item.file.name),
        probeVideoFileDuration(item.file, item.file.name),
      ]);
      persisted.push({
        title: item.title,
        streamUrl,
        sourceFileName: item.file.name,
        durationSec,
        subjectName: item.subjectName,
        chapterTitle: item.chapterTitle,
      });
      setProgress({ done: i + 1, total: scanResult.videoFiles.length });
    }

    onConfirmImport({
      mode,
      newBatchTitle: newBatchTitle.trim() || 'Uploaded Lectures',
      newBatchExam,
      faculty: faculty.trim() || 'Local Instructor',
      accentColor,
      targetBatchId: selectedBatch?.id,
      targetSubjectId: selectedSubject?.id,
      targetChapterId: selectedSubject?.chapters.find((c) => c.id === targetChapterId)?.id ||
        selectedSubject?.chapters[0]?.id,
      preserveFolderStructure,
      lectures: persisted,
    });
    setIsSaving(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import dropped lectures and folders"
    >
      <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <UploadCloud className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                Import Dropped Lectures &amp; Folders
              </h2>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                {scanResult.videoFiles.length} video
                {scanResult.videoFiles.length === 1 ? '' : 's'} ·{' '}
                {folderGroups.length} folder{folderGroups.length === 1 ? '' : 's'} ·{' '}
                {formatBytes(totalSizeBytes)} · Saved locally across restarts
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close drop import modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Destination Mode Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setMode('new')}
              className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                mode === 'new'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create New Batch</span>
            </button>

            <button
              type="button"
              disabled={isSaving || batches.length === 0}
              onClick={() => setMode('existing')}
              className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40 ${
                mode === 'existing'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Add to Existing Batch</span>
            </button>
          </div>

          {mode === 'new' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  Batch Title
                </label>
                <input
                  type="text"
                  required
                  disabled={isSaving}
                  value={newBatchTitle}
                  onChange={(e) => setNewBatchTitle(e.target.value)}
                  placeholder="e.g., Physics Rotational Motion Folder"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  Exam Category
                </label>
                <select
                  disabled={isSaving}
                  value={newBatchExam}
                  onChange={(e) =>
                    setNewBatchExam(e.target.value as Exclude<ExamCategory, 'All'>)
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                >
                  <option value="JEE">JEE</option>
                  <option value="NEET">NEET</option>
                  <option value="Foundation">Foundation</option>
                  <option value="Engineering">Engineering</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  Instructor / Faculty
                </label>
                <input
                  type="text"
                  disabled={isSaving}
                  value={faculty}
                  onChange={(e) => setFaculty(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                />
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  Card Accent:
                </span>
                {BATCH_ACCENT_PRESETS.map((preset) => {
                  const selected = accentColor === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      disabled={isSaving}
                      onClick={() => setAccentColor(preset.value)}
                      title={preset.label}
                      className={`w-6 h-6 rounded-full border-2 transition-transform ${
                        selected
                          ? 'scale-110 border-slate-900 dark:border-white'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: preset.value }}
                    />
                  );
                })}
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setAccentColor(undefined)}
                  className="px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400"
                >
                  None
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                    Target Batch
                  </label>
                  <select
                    disabled={isSaving}
                    value={selectedBatch?.id || ''}
                    onChange={(e) => setTargetBatchId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                </div>

                {scanResult.hasFolders && (
                  <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isSaving}
                      checked={preserveFolderStructure}
                      onChange={(e) => setPreserveFolderStructure(e.target.checked)}
                      className="rounded accent-indigo-600"
                    />
                    <span>Create chapters automatically from dropped folder names</span>
                  </label>
                )}

                {(!scanResult.hasFolders || !preserveFolderStructure) && selectedBatch && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                        Subject
                      </label>
                      <select
                        disabled={isSaving}
                        value={selectedSubject?.id || ''}
                        onChange={(e) => setTargetSubjectId(e.target.value)}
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
                      <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                        Chapter
                      </label>
                      <select
                        disabled={isSaving}
                        value={selectedSubject?.chapters.find((c) => c.id === targetChapterId)?.id || selectedSubject?.chapters[0]?.id || ''}
                        onChange={(e) => setTargetChapterId(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100"
                      >
                        {selectedSubject?.chapters.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Dropped Tree Preview */}
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800/90 bg-slate-50/70 dark:bg-[#09090B] overflow-hidden">
            <div className="px-3.5 py-2 border-b border-slate-200 dark:border-zinc-800/80 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-zinc-400">
              <span>Detected Folders &amp; Lectures</span>
              <span>{scanResult.videoFiles.length} files</span>
            </div>
            <div className="max-h-52 overflow-y-auto divide-y divide-slate-200/70 dark:divide-zinc-800/70">
              {folderGroups.map((group) => (
                <div key={group.label} className="p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-zinc-200">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <FolderOpen className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span className="truncate">{group.label}</span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-zinc-400 shrink-0">
                      {group.files.length} lec
                    </span>
                  </div>
                  <div className="pl-5 space-y-1">
                    {group.files.slice(0, 8).map((f, idx) => (
                      <div
                        key={`${f.relativePath}-${idx}`}
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-zinc-400"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Film className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{f.title}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                          {formatBytes(f.file.size)}
                        </span>
                      </div>
                    ))}
                    {group.files.length > 8 && (
                      <div className="text-[10px] font-mono text-indigo-500">
                        + {group.files.length - 8} more video files in folder
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {isSaving && (
            <div className="rounded-lg bg-indigo-600/10 border border-indigo-500/30 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-indigo-700 dark:text-indigo-300">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving lectures persistently for offline playback...</span>
              </span>
              <span className="font-mono tabular-nums">
                {progress.done} / {progress.total}
              </span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-900 disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || scanResult.videoFiles.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {isSaving
                  ? `Saving ${progress.done}/${progress.total}...`
                  : `Import ${scanResult.videoFiles.length} Lecture${scanResult.videoFiles.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
