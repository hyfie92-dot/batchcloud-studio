import React, { useState } from 'react';
import { X } from 'lucide-react';
import { ExamCategory } from '../types/batch';
import { BATCH_ACCENT_PRESETS } from '../data/sampleData';
import { parseBulkInput } from '../utils/parser';

interface BatchModalProps {
  isOpen: boolean;
  stripTrackingParams: boolean;
  onClose: () => void;
  onCreateBatch: (payload: {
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
  }) => void;
}

const COVER_OPTIONS = [
  {
    label: 'Physics & Optics',
    url: '/src/assets/images/course_physics_optics_1795792266938.jpg',
  },
  {
    label: 'Chemistry Molecular',
    url: '/src/assets/images/course_chemistry_molecular_1795792267767.jpg',
  },
  {
    label: 'Mathematics Surface',
    url: '/src/assets/images/course_math_calculus_1795792268280.jpg',
  },
  {
    label: 'Systems & Cloud',
    url: '/src/assets/images/course_systems_cloud_1795792269067.jpg',
  },
];

export function BatchModal({
  isOpen,
  stripTrackingParams,
  onClose,
  onCreateBatch,
}: BatchModalProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [exam, setExam] = useState<Exclude<ExamCategory, 'All'>>('JEE');
  const [level, setLevel] = useState('Class 12 · Target 2026');
  const [language, setLanguage] = useState('English');
  const [coverImage, setCoverImage] = useState(COVER_OPTIONS[0].url);
  const [accentColor, setAccentColor] = useState<string>('#6366f1');
  const [subjectName, setSubjectName] = useState('Physics');
  const [faculty, setFaculty] = useState('Prof. A. Verma');
  const [chapterTitle, setChapterTitle] = useState('Ch 01: Core Foundations');
  const [initialLinksText, setInitialLinksText] = useState('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const parsedCount = initialLinksText.trim()
    ? parseBulkInput(initialLinksText, {
        stripTrackingParams,
        existingNormalizedUrls: new Set(),
        allowTitleOnly: true,
      }).filter((i) => i.isValid && !i.isDuplicateInInput).length
    : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a batch title.');
      return;
    }
    onCreateBatch({
      title: title.trim(),
      subtitle: subtitle.trim() || 'Custom curated lecture & study batch.',
      exam,
      level: level.trim() || 'Self-Paced',
      language: language.trim() || 'English',
      coverImage,
      accentColor: accentColor || undefined,
      subjectName: subjectName.trim() || 'General',
      faculty: faculty.trim() || 'Course Faculty',
      chapterTitle: chapterTitle.trim() || 'Ch 01: Module One',
      initialLinksText,
    });
    setTitle('');
    setSubtitle('');
    setInitialLinksText('');
    setError('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-batch-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="create-batch-title"
            className="font-display text-base font-semibold text-slate-900 dark:text-white"
          >
            Create Custom Study Batch
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Batch Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Prayas Physics Crash Revision 2026"
                autoFocus
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Category
              </label>
              <select
                value={exam}
                onChange={(e) => setExam(e.target.value as Exclude<ExamCategory, 'All'>)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="JEE">JEE</option>
                <option value="NEET">NEET</option>
                <option value="Foundation">Foundation</option>
                <option value="Engineering">Engineering</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Description
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Short syllabus summary or study focus..."
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Initial Subject
              </label>
              <input
                type="text"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Faculty / Instructor
              </label>
              <input
                type="text"
                value={faculty}
                onChange={(e) => setFaculty(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Level / Target
              </label>
              <input
                type="text"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                First Chapter Name
              </label>
              <input
                type="text"
                value={chapterTitle}
                onChange={(e) => setChapterTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Language
              </label>
              <input
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Cover Artwork
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {COVER_OPTIONS.map((cov) => (
                <button
                  key={cov.url}
                  type="button"
                  onClick={() => setCoverImage(cov.url)}
                  className={`rounded-lg overflow-hidden border text-left transition-all ${
                    coverImage === cov.url
                      ? 'border-blue-500 ring-2 ring-blue-500/30'
                      : 'border-slate-200 dark:border-slate-800 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={cov.url}
                    alt={cov.label}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-video object-cover"
                  />
                  <span className="block px-2 py-1 text-[11px] font-medium truncate text-slate-700 dark:text-slate-300">
                    {cov.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Card Accent Color (optional)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {BATCH_ACCENT_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setAccentColor(preset.value)}
                  title={preset.label}
                  aria-label={`Select ${preset.label} accent`}
                  className={`w-6 h-6 rounded-full border transition-transform ${
                    accentColor === preset.value
                      ? 'scale-110 ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#131B2B] ring-slate-900 dark:ring-white border-white'
                      : 'border-slate-300 dark:border-slate-700 opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: preset.value }}
                />
              ))}
              <button
                type="button"
                onClick={() => setAccentColor('')}
                className={`px-2 py-1 text-[11px] rounded border ${
                  !accentColor
                    ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-500/10'
                    : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                None
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Paste Lecture Links (optional, one per line)
              </label>
              {parsedCount > 0 && (
                <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {parsedCount} lecture{parsedCount === 1 ? '' : 's'} detected
                </span>
              )}
            </div>
            <textarea
              rows={3}
              value={initialLinksText}
              onChange={(e) => setInitialLinksText(e.target.value)}
              placeholder={'01. Intro Lecture - https://cdn.example.org/lec01.m3u8\n02. Problem Session - https://cdn.example.org/lec02.mp4'}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
            >
              Create Batch
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
