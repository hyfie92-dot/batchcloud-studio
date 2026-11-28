import { useRef, useState } from 'react';
import { Download, Info, Moon, RotateCcw, Sun, Upload } from 'lucide-react';
import { StudySettings, VideoQuality } from '../types/batch';

interface SettingsViewProps {
  settings: StudySettings;
  onUpdateSettings: (patch: Partial<StudySettings>) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetToSampleData: () => void;
}

export function SettingsView({
  settings,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetToSampleData,
}: SettingsViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Portal Settings &amp; Backup
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Configure appearance, default player quality and speed, and export or restore your local study workspace.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Interface Theme
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Dark mode reduces eye strain during long lecture study sessions.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onUpdateSettings({ theme: 'dark' })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              settings.theme === 'dark'
                ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Dark</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ theme: 'light' })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              settings.theme === 'light'
                ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Light</span>
          </button>
        </div>
      </section>

      {/* Player & Parser Defaults */}
      <section className="rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Video Player &amp; Link Import Defaults
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Set preferred stream quality, default playback speed, and URL normalization rules.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Default Stream Quality
            </label>
            <select
              value={settings.defaultQuality}
              onChange={(e) =>
                onUpdateSettings({ defaultQuality: e.target.value as VideoQuality })
              }
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              <option value="1080p">1080p HD</option>
              <option value="720p">720p Standard</option>
              <option value="480p">480p Data Saver</option>
              <option value="360p">360p Low Bandwidth</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Default Playback Speed
            </label>
            <select
              value={settings.defaultSpeed}
              onChange={(e) =>
                onUpdateSettings({
                  defaultSpeed: Number(e.target.value) as StudySettings['defaultSpeed'],
                })
              }
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              <option value={1}>1.0x Normal</option>
              <option value={1.25}>1.25x Fast</option>
              <option value={1.5}>1.5x Revision</option>
              <option value={2}>2.0x Rapid</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-5 pt-2 border-t border-slate-200 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.stripTrackingParams}
              onChange={(e) => onUpdateSettings({ stripTrackingParams: e.target.checked })}
              className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
            />
            <span>Strip tracking parameters when importing links</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoDetectDuplicates}
              onChange={(e) => onUpdateSettings({ autoDetectDuplicates: e.target.checked })}
              className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
            />
            <span>Auto-skip duplicate URLs during playlist import</span>
          </label>
        </div>
      </section>

      {/* Backup & Reset */}
      <section className="rounded-xl bg-white dark:bg-[#131B2B] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Backup, Restore &amp; Sample Reset
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            All batches, watch progress, DPP quiz scores, and timestamped notes persist automatically in <span className="font-mono">localStorage</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON Backup</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportBackup(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON Backup</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Sample Data</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetToSampleData();
                  setConfirmReset(false);
                }}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-rose-600 hover:bg-rose-700 text-white whitespace-nowrap"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Educational Notice */}
      <section className="rounded-xl bg-slate-100/80 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 flex items-start gap-3">
        <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
        <div className="space-y-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-white">
            Educational Study Portal Notice
          </p>
          <p>
            VidCloud Study runs locally in your browser with curated sample STEM batches, interactive DPPs, formula sheets, and user-imported playlists. It operates purely on local/open study data and does not bypass DRM, paywalls, or restricted third-party servers.
          </p>
        </div>
      </section>
    </div>
  );
}
