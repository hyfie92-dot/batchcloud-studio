import { useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { Batch, ExportFormat } from '../types/batch';
import { computeBatchStats } from '../data/sampleData';
import { generateBatchExport, triggerFileDownload } from '../utils/exporter';

interface ExportModalProps {
  batch: Batch | null;
  onClose: () => void;
  onNotify: (title: string, description?: string) => void;
}

const FORMATS: Array<{ id: ExportFormat; label: string }> = [
  { id: 'm3u', label: 'M3U8 Playlist' },
  { id: 'json', label: 'JSON' },
  { id: 'csv', label: 'CSV' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'txt', label: 'Plain Links' },
];

export function ExportModal({ batch, onClose, onNotify }: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('m3u');
  const [copied, setCopied] = useState(false);

  if (!batch) return null;

  const stats = computeBatchStats(batch);
  const { content, filename, mimeType } = generateBatchExport(batch, format);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      onNotify(`Copied ${format.toUpperCase()} export`, `${stats.lectureCount} lectures copied.`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Clipboard unavailable', 'Use Download to save the file.');
    }
  };

  const handleDownload = () => {
    triggerFileDownload(content, filename, mimeType);
    onNotify('Playlist downloaded', filename);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2
              id="export-modal-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white truncate"
            >
              Export Batch: {batch.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {stats.subjectCount} subjects · {stats.lectureCount} lectures
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] overflow-x-auto">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFormat(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  format === f.id
                    ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5 bg-slate-50 dark:bg-[#0B0F17]">
          <pre className="text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all leading-relaxed">
            {content}
          </pre>
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131B2B]">
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
            {filename}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Output'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download {format.toUpperCase()}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
