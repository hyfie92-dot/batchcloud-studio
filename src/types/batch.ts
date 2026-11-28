export type HashRoute =
  | 'batches'
  | 'dashboard'
  | 'my-batches'
  | 'archived'
  | 'batch'
  | 'watch'
  | 'schedule'
  | 'bookmarks'
  | 'parser'
  | 'settings';

export type ExamCategory = 'All' | 'JEE' | 'NEET' | 'Foundation' | 'Engineering';

export type VideoQuality = '1080p' | '720p' | '480p' | '360p';

export type ExportFormat = 'm3u' | 'json' | 'csv' | 'markdown' | 'txt';

export interface LectureItem {
  id: string;
  index: number;
  title: string;
  instructor: string;
  durationSec: number;
  streamUrl: string;
  sourceFileName?: string;
  qualityOptions: VideoQuality[];
  watched: boolean;
  watchedSeconds: number;
  bookmarked: boolean;
  scheduledLabel?: string; // e.g., "Today · 16:00"
  keyTopics: string[];
  updatedAt: string;
}

export interface NoteSheet {
  id: string;
  title: string;
  type: 'Lecture Notes' | 'Formula Sheet' | 'Mind Map' | 'DPP PDF' | 'Solution PDF';
  pages: number;
  url: string;
  summaryPoints: string[];
  formulas: string[];
  updatedAt: string;
}

export interface DppQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface DppSet {
  id: string;
  title: string;
  difficulty: 'Foundation' | 'Moderate' | 'Advanced';
  questions: DppQuestion[];
  completedScore?: number;
  updatedAt: string;
}

export interface Chapter {
  id: string;
  index: number;
  title: string;
  lectures: LectureItem[];
  notes: NoteSheet[];
  dpps: DppSet[];
}

export interface Subject {
  id: string;
  name: string;
  faculty: string;
  chapters: Chapter[];
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  pinned?: boolean;
}

export interface Batch {
  id: string;
  title: string;
  subtitle: string;
  exam: Exclude<ExamCategory, 'All'>;
  level: string;
  language: string;
  coverImage: string;
  enrolled: boolean;
  archived?: boolean;
  accentColor?: string;
  subjects: Subject[];
  announcements: Announcement[];
  createdAt: string;
  updatedAt: string;
}

export interface TimestampNote {
  id: string;
  batchId: string;
  lectureId: string;
  lectureTitle: string;
  batchTitle: string;
  timeSec: number;
  text: string;
  createdAt: string;
}

export interface DailyStudyMetric {
  date: string; // YYYY-MM-DD
  label: string; // e.g., "Nov 14"
  lectureMinutes: number;
  batchCompletionPct: number;
  avgDppScore: number;
  lecturesCompleted: number;
}

export interface StudySettings {
  theme: 'dark' | 'light';
  sidebarCollapsed: boolean;
  defaultQuality: VideoQuality;
  defaultSpeed: 1 | 1.25 | 1.5 | 2;
  stripTrackingParams: boolean;
  autoDetectDuplicates: boolean;
}

export interface LastUploadedSummary {
  batchId: string;
  subjectId?: string;
  chapterId?: string;
  lectureId?: string;
  batchTitle: string;
  lectureTitle?: string;
  fileCount: number;
  uploadedAt: string;
}

export interface WorkspaceState {
  version: number;
  batches: Batch[];
  timestampNotes: TimestampNote[];
  dailyActivity: DailyStudyMetric[];
  lastWatched?: {
    batchId: string;
    subjectId: string;
    chapterId: string;
    lectureId: string;
  };
  lastUploaded?: LastUploadedSummary;
  settings: StudySettings;
}

export interface ParsedPreviewItem {
  tempId: string;
  index: number;
  title: string;
  rawInput: string;
  sourceUrl: string;
  normalizedUrl: string;
  sourceFileName?: string;
  domain: string;
  estimatedDurationSec: number;
  isValid: boolean;
  isDuplicateInInput: boolean;
  isDuplicateInTarget: boolean;
  selected: boolean;
  errorReason?: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  title: string;
  description?: string;
}
