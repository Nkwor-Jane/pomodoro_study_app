import { useEffect, useState } from "react";
import { ArrowLeft, BookOpen } from "lucide-react";
import { Link } from "react-router-dom";
import { api, type Progress, type RevisionLog } from "../lib/api";
import { useAuthStore } from "../middleware/useAuthStore";

export default function ProgressPage() {
  const token = useAuthStore((s) => s.token);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [logs, setLogs] = useState<RevisionLog[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const [p, l] = await Promise.all([
          api.getProgress(token),
          api.listRevisionLogs(token),
        ]);
        setProgress(p);
        setLogs(l);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load progress");
      }
    })();
  }, [token]);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#e8f1ff_0%,_#f7fafc_50%,_#eef6f2_100%)]">
      <header className="border-b border-slate-200/80 bg-white/70 backdrop-blur">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BookOpen className="w-5 h-5 text-[#1f4b99]" />
            <h1 className="text-lg font-semibold font-[family-name:Georgia,serif]">
              Your progress
            </h1>
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            Dashboard
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {progress && (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <Tile label="Focus sessions" value={progress.total_focus_sessions} />
            <Tile label="Focus minutes" value={progress.total_focus_minutes} />
            <Tile label="Current streak" value={`${progress.current_streak_days} days`} />
            <Tile label="Best streak" value={`${progress.best_streak_days} days`} />
            <Tile label="This week" value={progress.sessions_this_week} />
            <Tile label="Revision logs" value={progress.revision_log_count} />
          </div>
        )}

        <section className="bg-white/80 border border-slate-200 rounded-2xl p-5">
          <h2 className="font-semibold text-slate-900 mb-3">Revision logs</h2>
          {logs.length === 0 ? (
            <p className="text-sm text-slate-500">
              After each focus block you’ll be asked what you studied. Those notes show up here.
            </p>
          ) : (
            <ul className="space-y-3">
              {logs.map((log) => (
                <li key={log.id} className="border-b border-slate-100 pb-3 last:border-0">
                  <div className="text-xs text-slate-400 mb-1">
                    {new Date(log.created_at).toLocaleString()}
                  </div>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap">{log.content}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-white/80 border border-slate-200 rounded-2xl px-4 py-3">
      <div className="text-xl font-semibold text-slate-900">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{label}</div>
    </div>
  );
}
