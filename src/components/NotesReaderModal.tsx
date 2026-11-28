import { Copy, Download, FileText, X } from 'lucide-react';
import { NoteSheet } from '../types/batch';
import { triggerFileDownload } from '../utils/exporter';

interface NotesReaderModalProps {
  note: NoteSheet | null;
  subjectName?: string;
  onClose: () => void;
  onNotify: (title: string, description?: string) => void;
}

export function NotesReaderModal({
  note,
  subjectName,
  onClose,
  onNotify,
}: NotesReaderModalProps) {
  if (!note) return null;

  const markdownText = [
    `# ${note.title}`,
    subjectName ? `Subject: ${subjectName} · ${note.type} · ${note.pages} pages` : `${note.type} · ${note.pages} pages`,
    '',
    '## Key Takeaways',
    ...note.summaryPoints.map((p) => `- ${p}`),
    '',
    '## Key Formulas & Rules',
    ...note.formulas.map((f) => `- ${f}`),
  ].join('\n');

  const handleDownload = () => {
    const slug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'notes';
    triggerFileDownload(markdownText, `${slug}.md`, 'text/markdown;charset=utf-8');
    onNotify('Notes downloaded', `${slug}.md`);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdownText);
      onNotify('Copied study notes', note.title);
    } catch {
      onNotify('Clipboard unavailable', 'Use Download Notes to save locally.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notes-reader-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {subjectName ? `${subjectName} · ` : ''}
              {note.type} · {note.pages} pages
            </div>
            <h2
              id="notes-reader-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white mt-0.5 truncate"
            >
              {note.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notes reader"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="space-y-2.5">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Summary &amp; Core Concepts</span>
            </h3>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-5">
              {note.summaryPoints.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          </div>

          {note.formulas.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Key Formulas &amp; Relations
              </h3>
              <div className="space-y-2">
                {note.formulas.map((f, idx) => (
                  <div
                    key={idx}
                    className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 font-mono text-xs text-blue-700 dark:text-blue-300"
                  >
                    {f}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#0F1522]">
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
            {note.url}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Notes</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .md</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
