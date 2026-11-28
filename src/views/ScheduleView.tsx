import { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Play } from 'lucide-react';
import { Batch, LectureItem } from '../types/batch';
import { formatDuration } from '../data/sampleData';

interface ScheduleViewProps {
  batches: Batch[];
  onWatchLecture: (batchId: string, lectureId: string) => void;
  onOpenBatch: (batchId: string) => void;
}

export function ScheduleView({
  batches,
  onWatchLecture,
  onOpenBatch,
}: ScheduleViewProps) {
  const [filterScope, setFilterScope] = useState<'enrolled' | 'all'>('enrolled');

  const scheduleRows = useMemo(() => {
    const rows: Array<{
      batch: Batch;
      subjectName: string;
      chapterTitle: string;
      lecture: LectureItem;
    }> = [];

    for (const batch of batches) {
      if (filterScope === 'enrolled' && !batch.enrolled) continue;
      for (const subj of batch.subjects) {
        for (const ch of subj.chapters) {
          for (const lec of ch.lectures) {
            rows.push({
              batch,
              subjectName: subj.name,
              chapterTitle: ch.title,
              lecture: lec,
            });
          }
        }
      }
    }

    rows.sort((a, b) => {
      const aToday = a.lecture.scheduledLabel?.startsWith('Today') ? 0 : 1;
      const bToday = b.lecture.scheduledLabel?.startsWith('Today') ? 0 : 1;
      if (aToday !== bToday) return aToday - bToday;
      return Number(a.lecture.watched) - Number(b.lecture.watched);
    });

    return rows;
  }, [batches, filterScope]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Today&apos;s Class Schedule
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Track upcoming live/recorded lectures across your enrolled batches and jump straight into playback.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setFilterScope('enrolled')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filterScope === 'enrolled'
                ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Enrolled Only
          </button>
          <button
            type="button"
            onClick={() => setFilterScope('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filterScope === 'all'
                ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            All Catalog
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 overflow-hidden divide-y divide-slate-200 dark:divide-slate-800/80">
        {scheduleRows.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            No scheduled classes found. Enroll in a batch from <span className="font-mono">#batches</span> to populate your daily schedule.
          </div>
        ) : (
          scheduleRows.map(({ batch, subjectName, chapterTitle, lecture }) => (
            <div
              key={lecture.id}
              className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <CalendarDays className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {lecture.scheduledLabel || 'On-Demand'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{subjectName}</span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => onOpenBatch(batch.id)}
                    className="hover:text-blue-500 truncate"
                  >
                    {batch.title}
                  </button>
                </div>

                <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {lecture.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {chapterTitle} · {lecture.instructor} · {formatDuration(lecture.durationSec)}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {lecture.watched && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Watched</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onWatchLecture(batch.id, lecture.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Watch Now</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
