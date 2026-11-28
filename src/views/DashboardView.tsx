import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Play,
  TrendingUp,
} from 'lucide-react';
import { Batch, DailyStudyMetric } from '../types/batch';
import { computeBatchStats, formatDuration } from '../data/sampleData';

interface DashboardViewProps {
  batches: Batch[];
  dailyActivity: DailyStudyMetric[];
  theme: 'dark' | 'light';
  onOpenBatch: (batchId: string) => void;
  onWatchLecture: (batchId: string, lectureId: string) => void;
  onExploreBatches: () => void;
}

type WindowRange = 7 | 14 | 30;

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    dataKey?: string;
    payload?: DailyStudyMetric;
  }>;
  label?: string;
  unit: string;
}

function ChartTooltip({ active, payload, label, unit }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  const metric = item.payload;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0F1522]/95 px-3 py-2 shadow-lg text-xs">
      <div className="font-medium text-slate-900 dark:text-white mb-1">{label}</div>
      <div className="flex items-center gap-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: item.color || '#3b82f6' }}
        />
        <span>
          {item.name}: <strong>{item.value}</strong>
          {unit}
        </span>
      </div>
      {metric && (
        <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {metric.lecturesCompleted} lecture{metric.lecturesCompleted === 1 ? '' : 's'} completed
        </div>
      )}
    </div>
  );
}

export function DashboardView({
  batches,
  dailyActivity,
  theme,
  onOpenBatch,
  onWatchLecture,
  onExploreBatches,
}: DashboardViewProps) {
  const [range, setRange] = useState<WindowRange>(30);

  const slicedData = useMemo(() => {
    if (dailyActivity.length <= range) return dailyActivity;
    return dailyActivity.slice(dailyActivity.length - range);
  }, [dailyActivity, range]);

  const workspaceSummary = useMemo(() => {
    let totalLectures = 0;
    let watchedLectures = 0;
    let totalNotes = 0;
    let totalDpps = 0;
    let scoredDpps = 0;
    let dppScoreSum = 0;
    let totalDurationSec = 0;

    for (const batch of batches) {
      const s = computeBatchStats(batch);
      totalLectures += s.lectureCount;
      watchedLectures += s.watchedCount;
      totalNotes += s.notesCount;
      totalDpps += s.dppCount;
      totalDurationSec += s.totalDurationSec;

      for (const subj of batch.subjects) {
        for (const ch of subj.chapters) {
          for (const dpp of ch.dpps) {
            if (typeof dpp.completedScore === 'number') {
              scoredDpps += 1;
              dppScoreSum += dpp.completedScore;
            }
          }
        }
      }
    }

    const overallCompletion =
      totalLectures > 0 ? Math.round((watchedLectures / totalLectures) * 100) : 0;

    const totalMinutesWindow = slicedData.reduce((acc, d) => acc + d.lectureMinutes, 0);
    const avgDailyMinutes =
      slicedData.length > 0 ? Math.round(totalMinutesWindow / slicedData.length) : 0;

    const firstDpp = slicedData[0]?.avgDppScore ?? 0;
    const latestDpp = slicedData[slicedData.length - 1]?.avgDppScore ?? 0;
    const dppDelta = latestDpp - firstDpp;
    const currentAvgDpp =
      scoredDpps > 0 ? Math.round(dppScoreSum / scoredDpps) : latestDpp;

    const firstCompletion = slicedData[0]?.batchCompletionPct ?? 0;
    const latestCompletion = slicedData[slicedData.length - 1]?.batchCompletionPct ?? overallCompletion;
    const completionDelta = latestCompletion - firstCompletion;

    return {
      totalLectures,
      watchedLectures,
      totalNotes,
      totalDpps,
      totalDurationSec,
      overallCompletion,
      completionDelta,
      totalHoursWindow: (totalMinutesWindow / 60).toFixed(1),
      avgDailyMinutes,
      currentAvgDpp,
      dppDelta,
      enrolledCount: batches.filter((b) => b.enrolled).length,
    };
  }, [batches, slicedData]);

  const gridStroke = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const axisTickColor = theme === 'dark' ? '#94A3B8' : '#64748B';

  return (
    <div className="space-y-6">
      {/* Header + Window Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Study Analytics Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Track batch completion trends, daily lecture watch time, and DPP score progression over the last {range} days.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90">
            {([7, 14, 30] as WindowRange[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setRange(w)}
                className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  range === w
                    ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {w}D
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onExploreBatches}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Open Batches</span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Overall Batch Completion</span>
            <CheckCircle2 className="w-4 h-4 text-blue-500" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {workspaceSummary.overallCompletion}%
            </span>
            <span className="font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
              {workspaceSummary.completionDelta >= 0 ? '+' : ''}
              {workspaceSummary.completionDelta}% in {range}d
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {workspaceSummary.watchedLectures}/{workspaceSummary.totalLectures} lectures ·{' '}
            {workspaceSummary.enrolledCount} enrolled
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{range}-Day Lecture Watch Time</span>
            <Clock className="w-4 h-4 text-cyan-500" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {workspaceSummary.totalHoursWindow}h
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {workspaceSummary.avgDailyMinutes}m / day avg
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Daily study target: 90m / day
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>DPP Accuracy &amp; Score</span>
            <Award className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {workspaceSummary.currentAvgDpp}%
            </span>
            <span
              className={`font-mono text-xs tabular-nums ${
                workspaceSummary.dppDelta >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-500'
              }`}
            >
              {workspaceSummary.dppDelta >= 0 ? '+' : ''}
              {workspaceSummary.dppDelta}% trend
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {workspaceSummary.totalDpps} DPP sheets · {workspaceSummary.totalNotes} PDF notes
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Catalog Curriculum Depth</span>
            <TrendingUp className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatDuration(workspaceSummary.totalDurationSec)}
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {batches.length} batches
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Across Physics, Chemistry, Math &amp; Systems
          </div>
        </div>
      </div>

      {/* Primary Charts Grid: Batch Completion + Daily Viewing Time */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Chart 1: Batch Completion Trends */}
        <section className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Batch Completion Trend
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Cumulative syllabus completion percentage over the last {range} days
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400">
              Latest: {slicedData[slicedData.length - 1]?.batchCompletionPct ?? 0}%
            </span>
          </div>

          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={slicedData}
                margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="batchCompletionGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={22}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<ChartTooltip unit="%" />} />
                <Area
                  type="monotone"
                  dataKey="batchCompletionPct"
                  name="Completion"
                  stroke="#3B82F6"
                  strokeWidth={2.25}
                  fill="url(#batchCompletionGrad)"
                  activeDot={{ r: 5, strokeWidth: 0, fill: '#60A5FA' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Chart 2: Daily Lecture Viewing Time */}
        <section className="rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Daily Lecture Viewing Time
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Minutes spent watching classroom lectures compared against a 90m daily goal
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-cyan-600 dark:text-cyan-400">
              Avg: {workspaceSummary.avgDailyMinutes}m/day
            </span>
          </div>

          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={slicedData}
                margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={22}
                />
                <YAxis
                  tickFormatter={(v) => `${v}m`}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<ChartTooltip unit=" min" />} />
                <ReferenceLine
                  y={90}
                  stroke="#94A3B8"
                  strokeDasharray="4 4"
                  label={{
                    value: '90m goal',
                    position: 'insideTopRight',
                    fill: axisTickColor,
                    fontSize: 10,
                  }}
                />
                <Bar
                  dataKey="lectureMinutes"
                  name="Watch Time"
                  fill="#06B6D4"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Bottom Row: DPP Score Improvements + Active Batch Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Chart 3: DPP Score Improvements */}
        <section className="xl:col-span-7 rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                DPP Score Improvements
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Daily Practice Problem accuracy trajectory over the last {range} days
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
              {workspaceSummary.dppDelta >= 0 ? '+' : ''}
              {workspaceSummary.dppDelta}% improvement
            </span>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={slicedData}
                margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={22}
                />
                <YAxis
                  domain={[40, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: axisTickColor }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<ChartTooltip unit="%" />} />
                <ReferenceLine y={80} stroke="#10B981" strokeDasharray="3 3" strokeOpacity={0.5} />
                <Line
                  type="monotone"
                  dataKey="avgDppScore"
                  name="DPP Score"
                  stroke="#10B981"
                  strokeWidth={2.25}
                  dot={range <= 14 ? { r: 3, fill: '#10B981' } : false}
                  activeDot={{ r: 5, fill: '#34D399', strokeWidth: 0 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Per-Batch Classroom Breakdown */}
        <section className="xl:col-span-5 rounded-xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800/90 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Batch Completion Breakdown
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Jump directly into any classroom or resume the next lecture
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {batches.map((batch) => {
              const s = computeBatchStats(batch);
              const nextUnwatched =
                batch.subjects
                  .flatMap((subj) => subj.chapters)
                  .flatMap((ch) => ch.lectures)
                  .find((l) => !l.watched) ??
                batch.subjects[0]?.chapters[0]?.lectures[0] ??
                null;

              return (
                <div key={batch.id} className="p-4 sm:px-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenBatch(batch.id)}
                        className="text-left text-sm font-medium text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 truncate block w-full"
                      >
                        {batch.title}
                      </button>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {batch.exam} · {s.watchedCount}/{s.lectureCount} lectures · {s.dppCount} DPPs
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
                      {s.progressPercent}%
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                      style={{ width: `${s.progressPercent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenBatch(batch.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      <span>Classroom</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>

                    {nextUnwatched && (
                      <button
                        type="button"
                        onClick={() => onWatchLecture(batch.id, nextUnwatched.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                      >
                        <Play className="w-3 h-3" />
                        <span>Resume</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
