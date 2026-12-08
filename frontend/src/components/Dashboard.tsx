import { useEffect, useState, type FormEvent } from "react";
import { BookOpen, LogOut, Plus, Users } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { api, type Progress, type Room } from "../lib/api";
import { useAuthStore } from "../middleware/useAuthStore";

export default function Dashboard() {
  const navigate = useNavigate();
  const { token, user, logout } = useAuthStore();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState("");
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [creating, setCreating] = useState(false);
  const [joinName, setJoinName] = useState("");

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const [roomList, prog] = await Promise.all([
          api.listRooms(token),
          api.getProgress(token),
        ]);
        if (!cancelled) {
          setRooms(roomList);
          setProgress(prog);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load dashboard");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const createRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const room = await api.createRoom(token, {
        name: name.trim(),
        focus_minutes: focusMinutes,
        break_minutes: breakMinutes,
      });
      navigate(`/room/${encodeURIComponent(room.name)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#e8f1ff_0%,_#f7fafc_50%,_#eef6f2_100%)]">
      <header className="border-b border-slate-200/80 bg-white/70 backdrop-blur">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1f4b99] text-white flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 font-[family-name:Georgia,serif]">
                StudyTogether
              </h1>
              <p className="text-xs text-slate-500">Signed in as {user?.username}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/progress"
              className="text-sm text-[#1f4b99] hover:underline font-medium"
            >
              Progress
            </Link>
            <button
              onClick={() => {
                logout();
                navigate("/login");
              }}
              className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 space-y-8">
        {progress && (
          <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="Focus sessions" value={String(progress.total_focus_sessions)} />
            <Stat label="Focus minutes" value={String(progress.total_focus_minutes)} />
            <Stat label="Current streak" value={`${progress.current_streak_days}d`} />
            <Stat label="This week" value={String(progress.sessions_this_week)} />
          </section>
        )}

        <section className="grid md:grid-cols-2 gap-6">
          <form
            onSubmit={createRoom}
            className="bg-white/80 border border-slate-200 rounded-2xl p-5 space-y-4"
          >
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Plus className="w-5 h-5 text-[#1f4b99]" />
              Create a room
            </h2>
            <label className="block">
              <span className="text-sm text-slate-700">Room name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Math Revision Room"
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300"
                required
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-sm text-slate-700">Focus (min)</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={focusMinutes}
                  onChange={(e) => setFocusMinutes(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300"
                />
              </label>
              <label className="block">
                <span className="text-sm text-slate-700">Break (min)</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={breakMinutes}
                  onChange={(e) => setBreakMinutes(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-300"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={creating}
              className="w-full bg-[#1f4b99] hover:bg-[#183d7d] text-white py-2.5 rounded-xl font-medium disabled:opacity-60"
            >
              {creating ? "Creating…" : "Create & join"}
            </button>
          </form>

          <div className="bg-white/80 border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">Join by name</h2>
            <p className="text-sm text-slate-600">
              Enter an existing room name to jump straight in.
            </p>
            <div className="flex gap-2">
              <input
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                placeholder="Room name"
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-300"
              />
              <button
                onClick={() => {
                  if (!joinName.trim()) return;
                  navigate(`/room/${encodeURIComponent(joinName.trim())}`);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-900 text-white font-medium"
              >
                Join
              </button>
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-slate-900 mb-3 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#1f4b99]" />
            Active rooms
          </h2>
          {error && (
            <p className="mb-3 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          {loading ? (
            <p className="text-slate-500 text-sm">Loading rooms…</p>
          ) : rooms.length === 0 ? (
            <p className="text-slate-500 text-sm">No rooms yet — create the first one.</p>
          ) : (
            <ul className="space-y-2">
              {rooms.map((room) => (
                <li key={room.id}>
                  <button
                    onClick={() =>
                      navigate(`/room/${encodeURIComponent(room.name)}`)
                    }
                    className="w-full text-left bg-white/80 border border-slate-200 hover:border-[#1f4b99]/40 rounded-xl px-4 py-3 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium text-slate-900">{room.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Hosted by {room.owner_username || "unknown"} ·{" "}
                          {room.focus_minutes}/{room.break_minutes} min
                        </div>
                      </div>
                      <span className="text-sm text-[#1f4b99] font-medium">Join</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white/80 border border-slate-200 rounded-2xl px-4 py-3">
      <div className="text-2xl font-semibold text-slate-900">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{label}</div>
    </div>
  );
}
