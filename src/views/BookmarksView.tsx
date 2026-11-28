import { useMemo, useState } from 'react';
import { Bookmark, Play, Search, Trash2 } from 'lucide-react';
import { Batch, LectureItem, TimestampNote } from '../types/batch';
import { formatDuration } from '../data/sampleData';

interface BookmarksViewProps {
  batches: Batch[];
  timestampNotes: TimestampNote[];
  onWatchLecture: (batchId: string, lectureId: string) => void;
  onToggleLectureBookmark: (batchId: string, lectureId: string) => void;
  onDeleteTimestampNote: (noteId: string) => void;
}

export function BookmarksView({
  batches,
  timestampNotes,
  onWatchLecture,
  onToggleLectureBookmark,
  onDeleteTimestampNote,
}: BookmarksViewProps) {
  const [query, setQuery] = useState('');

  const bookmarkedLectures = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items: Array<{
      batch: Batch;
      subjectName: string;
      chapterTitle: string;
      lecture: LectureItem;
    }> = [];

    for (const batch of batches) {
      for (const subj of batch.subjects) {
        for (const ch of subj.chapters) {
          for (const lec of ch.lectures) {
            if (!lec.bookmarked) continue;
            if (
              q &&
              !lec.title.toLowerCase().includes(q) &&
              !batch.title.toLowerCase().includes(q) &&
              !subj.name.toLowerCase().includes(q)
            ) {
              continue;
            }
            items.push({
              batch,
              subjectName: subj.name,
              chapterTitle: ch.title,
              lecture: lec,
            });
          }
        }
      }
    }
    return items;
  }, [batches, query]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return timestampNotes;
    return timestampNotes.filter(
      (n) =>
        n.text.toLowerCase().includes(q) ||
        n.lectureTitle.toLowerCase().includes(q) ||
        n.batchTitle.toLowerCase().includes(q)
    );
  }, [timestampNotes, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Saved Lectures &amp; Timestamp Notes
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Quick access to your bookmarked lectures and personal timestamped study notes across all batches.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter saved lectures or notes..."
            className="w-full pl-8 pr-3 py-2 text-xs rounded-lg bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>
      </div>

      {/* Bookmarked Lectures */}
      <section className="rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Bookmarked Lectures ({bookmarkedLectures.length})
          </h2>
        </div>

        {bookmarkedLectures.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No bookmarked lectures found. Click the bookmark button on any lecture to save it here.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {bookmarkedLectures.map(({ batch, subjectName, chapterTitle, lecture }) => (
              <div
                key={lecture.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/35"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {batch.title} · {subjectName} · {chapterTitle}
                  </div>
                  <h3 className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {lecture.title}
                  </h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {lecture.instructor} · {formatDuration(lecture.durationSec)}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleLectureBookmark(batch.id, lecture.id)}
                    title="Remove bookmark"
                    className="p-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onWatchLecture(batch.id, lecture.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Watch</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Timestamped Study Notes */}
      <section className="rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Timestamped Study Notes ({filteredNotes.length})
          </h2>
        </div>

        {filteredNotes.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No timestamped notes saved yet. Add notes inside the Lecture Player while watching.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {filteredNotes.map((note) => (
              <div
                key={note.id}
                className="p-4 sm:px-5 flex items-start justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/35"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <button
                      type="button"
                      onClick={() => onWatchLecture(note.batchId, note.lectureId)}
                      className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline tabular-nums"
                    >
                      @{formatDuration(note.timeSec)}
                    </button>
                    <span aria-hidden="true">·</span>
                    <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                      {note.lectureTitle}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    {note.text}
                  </p>
                  <p className="text-xs text-slate-400 truncate">{note.batchTitle}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteTimestampNote(note.id)}
                  title="Delete note"
                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
