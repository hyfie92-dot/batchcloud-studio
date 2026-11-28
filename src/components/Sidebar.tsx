import {
  BarChart3,
  Bookmark,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileInput,
  Settings,
} from 'lucide-react';
import { HashRoute } from '../types/batch';

interface SidebarProps {
  activeRoute: HashRoute;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNavigate: (route: HashRoute) => void;
  counts: {
    allBatches: number;
    myBatches: number;
    bookmarks: number;
  };
}

const NAV_ITEMS: Array<{
  route: HashRoute;
  label: string;
  mobileLabel: string;
  icon: typeof Compass;
}> = [
  { route: 'batches', label: 'Batches', mobileLabel: 'Batches', icon: Compass },
  { route: 'dashboard', label: 'Analytics', mobileLabel: 'Analytics', icon: BarChart3 },
  { route: 'my-batches', label: 'My Batches', mobileLabel: 'Enrolled', icon: BookOpen },
  { route: 'schedule', label: 'Today Schedule', mobileLabel: 'Schedule', icon: CalendarDays },
  { route: 'bookmarks', label: 'Saved & Notes', mobileLabel: 'Saved', icon: Bookmark },
  { route: 'parser', label: 'Import Links', mobileLabel: 'Import', icon: FileInput },
  { route: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
];

export function Sidebar({
  activeRoute,
  collapsed,
  onToggleCollapse,
  onNavigate,
  counts,
}: SidebarProps) {
  const isRouteActive = (itemRoute: HashRoute) => {
    if (itemRoute === 'batches' && (activeRoute === 'batch' || activeRoute === 'watch')) {
      return true;
    }
    return activeRoute === itemRoute;
  };

  const getCount = (route: HashRoute): number | null => {
    if (route === 'batches') return counts.allBatches;
    if (route === 'my-batches') return counts.myBatches;
    if (route === 'bookmarks' && counts.bookmarks > 0) return counts.bookmarks;
    return null;
  };

  return (
    <>
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0F1522] transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800/80">
          {!collapsed && (
            <a
              href="#batches"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('batches');
              }}
              className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate"
            >
              VidCloud Study
            </a>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/70 transition-colors ${
              collapsed ? 'mx-auto' : ''
            }`}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 py-4 px-2.5 space-y-1" aria-label="Study portal navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item.route);
            const count = getCount(item.route);

            return (
              <a
                key={item.route}
                href={`#${item.route}`}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.route);
                }}
                title={collapsed ? item.label : undefined}
                className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/50'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && count !== null && (
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {count}
                  </span>
                )}
              </a>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 space-y-1">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              Open Study Workspace
            </p>
            <p className="leading-relaxed">
              Watch progress, DPPs, and notes persist locally in your browser.
            </p>
          </div>
        )}
      </aside>

      {/* Mobile Compact Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/95 dark:bg-[#0F1522]/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 flex items-center justify-around px-1"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(item.route);
          return (
            <a
              key={item.route}
              href={`#${item.route}`}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(item.route);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap ${
                active
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.mobileLabel}</span>
            </a>
          );
        })}
      </nav>
    </>
  );
}
