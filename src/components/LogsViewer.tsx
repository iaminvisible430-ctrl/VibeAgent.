import React, { useState, useEffect } from 'react';
import {
  FileText,
  Trash2,
  RefreshCw,
  Search,
  Filter,
  ShieldCheck,
} from 'lucide-react';

interface LogEntry {
  id: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error' | 'security';
  category: string;
  message: string;
  meta?: any;
}

export function LogsViewer() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const fetchLogs = async () => {
    try {
      const url = levelFilter === 'all' ? '/api/logs' : `/api/logs?level=${levelFilter}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
      }
    } catch {
      // Ignored
    }
  };

  useEffect(() => {
    void fetchLogs();
    if (!autoRefresh) return;

    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/events');
      es.addEventListener('init', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data);
          if (Array.isArray(payload.logs)) {
            setLogs(
              levelFilter === 'all'
                ? payload.logs
                : payload.logs.filter((l: LogEntry) => l.level === levelFilter)
            );
          }
        } catch {
          // Ignore parse errors
        }
      });
      es.addEventListener('log', (ev) => {
        try {
          const entry = JSON.parse((ev as MessageEvent).data) as LogEntry;
          if (levelFilter !== 'all' && entry.level !== levelFilter) return;
          setLogs((prev) => {
            if (prev.some((x) => x.id === entry.id)) return prev;
            return [entry, ...prev].slice(0, 500);
          });
        } catch {
          // Ignore parse errors
        }
      });
      es.addEventListener('logs_cleared', () => {
        setLogs([]);
      });
    } catch {
      // Fallback polling below
    }

    const interval = setInterval(() => void fetchLogs(), 15000);
    return () => {
      if (es) es.close();
      clearInterval(interval);
    };
  }, [levelFilter, autoRefresh]);

  const handleClear = async () => {
    try {
      await fetch('/api/logs', { method: 'DELETE' });
      setLogs([]);
    } catch {
      // Ignored
    }
  };

  const filteredLogs = logs.filter((l) =>
    l.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getLevelStyle = (lvl: LogEntry['level']) => {
    switch (lvl) {
      case 'error':
        return 'text-rose-600 dark:text-rose-400 font-semibold';
      case 'warn':
        return 'text-amber-600 dark:text-amber-400 font-medium';
      case 'security':
        return 'text-purple-600 dark:text-purple-400 font-semibold';
      default:
        return 'text-zinc-600 dark:text-zinc-400';
    }
  };

  return (
    <div className="glow-outline surface-shine rounded-3xl p-6">
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-emerald-950/10 dark:border-emerald-900/40">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-[#11241a] dark:to-emerald-950 border border-emerald-200/90 dark:border-emerald-700/60 shadow-[0_6px_14px_-8px_rgba(21,128,61,0.45)] flex items-center justify-center text-[#15803D] dark:text-emerald-300 shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-zinc-950 dark:text-white">
              Sanitized{' '}
              <span className="font-serif-accent shimmer-text-emerald font-normal">
                Operational
              </span>{' '}
              Logs
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Auto-redacted real-time audit log. Phone numbers and credentials are masked.
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Level filter */}
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="text-xs px-3 py-2 rounded-xl bg-emerald-50/35 dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D]"
          >
            <option value="all">All Levels</option>
            <option value="info">Info</option>
            <option value="warn">Warnings</option>
            <option value="error">Errors</option>
            <option value="security">Security</option>
          </select>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-zinc-400" />
            <input
              type="text"
              placeholder="Search logs..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="text-xs pl-8 pr-3 py-2 rounded-xl bg-emerald-50/35 dark:bg-[#0B120E] border border-zinc-300/90 dark:border-emerald-900/60 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-[#15803D] w-40"
            />
          </div>

          <button
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={
              autoRefresh
                ? 'btn-3d-mint !px-3 !py-1.5 !text-[11px] flex items-center gap-1.5'
                : 'btn-3d-outline !px-3 !py-1.5 !text-[11px] flex items-center gap-1.5'
            }
          >
            <RefreshCw className="w-3 h-3" />
            <span>Auto-refresh: {autoRefresh ? 'ON' : 'OFF'}</span>
          </button>

          <button
            onClick={handleClear}
            className="btn-3d-outline !px-3 !py-1.5 !text-[11px] !text-rose-700 dark:!text-rose-300 flex items-center gap-1.5"
            title="Clear current log buffer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      {/* Log Feed */}
      <div className="relative z-10 mt-5 rounded-2xl overflow-hidden border border-emerald-900/50 shadow-[0_14px_34px_-18px_rgba(5,46,22,0.55)]">
        <div className="flex items-center justify-between px-4 py-2 bg-[#07120C] border-b border-emerald-900/50 text-[11px] font-mono text-emerald-300/80">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            audit-stream.log
          </span>
          <span className="text-emerald-500/70">{filteredLogs.length} entries</span>
        </div>
        <div className="font-mono text-xs bg-[#0B120E] text-emerald-50 p-4 h-72 overflow-y-auto space-y-1.5 select-text">
          {filteredLogs.length === 0 ? (
            <div className="text-emerald-200/40 py-8 text-center italic font-sans text-xs">
              No log entries matching criteria.
            </div>
          ) : (
            filteredLogs.map((log) => {
              const timeStr = new Date(log.timestamp).toLocaleTimeString();
              return (
                <div key={log.id} className="flex items-start gap-2.5 leading-relaxed hover:bg-emerald-950/40 px-1.5 py-0.5 rounded-lg transition-colors">
                  <span className="text-emerald-500/60 shrink-0 text-[11px]">{timeStr}</span>
                  <span className={`uppercase font-semibold text-[10px] shrink-0 w-18 ${getLevelStyle(log.level)}`}>
                    [{log.level}]
                  </span>
                  <span className="text-emerald-300/70 shrink-0 text-[11px]">[{log.category}]</span>
                  <span className="text-zinc-100 break-all">{log.message}</span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
