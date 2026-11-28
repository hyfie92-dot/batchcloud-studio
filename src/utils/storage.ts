import { WorkspaceState } from '../types/batch';
import { createSampleWorkspace, generate30DayStudyMetrics } from '../data/sampleData';

export const STORAGE_KEY = 'vidcloud_study_v1';
export const LAST_HASH_KEY = 'vidcloud_study_last_hash_v1';

export function loadLastHash(): string | null {
  try {
    const val = localStorage.getItem(LAST_HASH_KEY);
    return val && val.startsWith('#') ? val : null;
  } catch {
    return null;
  }
}

export function saveLastHash(hash: string): void {
  try {
    if (hash && hash.startsWith('#')) {
      localStorage.setItem(LAST_HASH_KEY, hash);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWorkspaceState(): WorkspaceState {
  const fallback = createSampleWorkspace();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (!parsed || !Array.isArray(parsed.batches) || parsed.version !== 2) {
      return fallback;
    }
    return {
      version: 2,
      batches: parsed.batches,
      timestampNotes: Array.isArray(parsed.timestampNotes) ? parsed.timestampNotes : [],
      dailyActivity:
        Array.isArray(parsed.dailyActivity) && parsed.dailyActivity.length > 0
          ? parsed.dailyActivity
          : generate30DayStudyMetrics(),
      lastWatched: parsed.lastWatched,
      lastUploaded: parsed.lastUploaded,
      settings: {
        ...fallback.settings,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return fallback;
  }
}

export function saveWorkspaceState(state: WorkspaceState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function validateImportedWorkspace(raw: unknown): WorkspaceState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<WorkspaceState>;
  if (!Array.isArray(candidate.batches)) return null;
  const fallback = createSampleWorkspace();
  return {
    version: 2,
    batches: candidate.batches,
    timestampNotes: Array.isArray(candidate.timestampNotes) ? candidate.timestampNotes : [],
    dailyActivity:
      Array.isArray(candidate.dailyActivity) && candidate.dailyActivity.length > 0
        ? candidate.dailyActivity
        : generate30DayStudyMetrics(),
    lastWatched: candidate.lastWatched,
    lastUploaded: candidate.lastUploaded,
    settings: {
      ...fallback.settings,
      ...(candidate.settings ?? {}),
    },
  };
}
