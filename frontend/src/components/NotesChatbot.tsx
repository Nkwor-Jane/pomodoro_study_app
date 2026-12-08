import { useState, type FormEvent } from "react";
import { Bot, Send } from "lucide-react";
import { api, type NotesChatTurn } from "../lib/api";

type Props = {
  token: string;
  roomId: number;
  noteId?: number | null;
};

export default function NotesChatbot({ token, roomId, noteId }: Props) {
  const [history, setHistory] = useState<NotesChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || loading) return;
    const question = input.trim();
    setInput("");
    setError(null);
    const nextHistory = [...history, { role: "user" as const, content: question }];
    setHistory(nextHistory);
    setLoading(true);
    try {
      const res = await api.askNotesChat(token, {
        room_id: roomId,
        question,
        note_id: noteId ?? undefined,
        history: nextHistory.slice(0, -1),
      });
      setHistory([
        ...nextHistory,
        { role: "assistant", content: res.answer },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chat failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col h-full min-h-[18rem]">
      <div className="mb-3">
        <h3 className="font-semibold text-white flex items-center gap-2">
          <Bot className="w-4 h-4 text-emerald-300" />
          Ask about the notes
        </h3>
        <p className="text-xs text-slate-400 mt-1">
          Quiz yourself on action points, clarify focus recommendations, or
          recap the last break.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 mb-3">
        {history.length === 0 ? (
          <div className="text-sm text-slate-500 space-y-1">
            <p>Try asking:</p>
            <button
              type="button"
              className="block text-left text-sky-300 hover:underline"
              onClick={() =>
                setInput("What are our action points from the last break?")
              }
            >
              “What are our action points from the last break?”
            </button>
            <button
              type="button"
              className="block text-left text-sky-300 hover:underline"
              onClick={() =>
                setInput("What should we focus on in the next Pomodoro?")
              }
            >
              “What should we focus on in the next Pomodoro?”
            </button>
          </div>
        ) : (
          history.map((turn, i) => (
            <div
              key={`${turn.role}-${i}`}
              className={`text-sm rounded-xl px-3 py-2 whitespace-pre-wrap ${
                turn.role === "user"
                  ? "bg-sky-700/40 text-sky-50 ml-6"
                  : "bg-slate-800 text-slate-100 mr-6"
              }`}
            >
              {turn.content}
            </div>
          ))
        )}
        {loading && (
          <p className="text-xs text-slate-400">Thinking from your notes…</p>
        )}
        {error && (
          <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-800 rounded-lg px-2 py-1">
            {error}
          </p>
        )}
      </div>

      <form onSubmit={ask} className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about the notes…"
          className="flex-1 px-3 py-2 rounded-xl bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
