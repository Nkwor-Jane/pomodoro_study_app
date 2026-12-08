import { Sparkles, ListChecks, Target } from "lucide-react";
import type { BreakNote } from "../lib/api";

type Props = {
  notes: BreakNote[];
  generating: boolean;
  onGenerate: () => void;
  canGenerate: boolean;
  selectedNoteId: number | null;
  onSelectNote: (id: number) => void;
};

export default function AINotesPanel({
  notes,
  generating,
  onGenerate,
  canGenerate,
  selectedNoteId,
  onSelectNote,
}: Props) {
  const active =
    notes.find((n) => n.id === selectedNoteId) || notes[0] || null;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4 h-full flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            AI break notes
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Captured from break chat — action points and next focus ideas.
          </p>
        </div>
        <button
          onClick={onGenerate}
          disabled={!canGenerate || generating}
          className="shrink-0 text-xs px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-500/30 hover:bg-amber-500/30 disabled:opacity-40"
        >
          {generating ? "Summarizing…" : "Summarize break"}
        </button>
      </div>

      {notes.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {notes.map((note, idx) => (
            <button
              key={note.id}
              onClick={() => onSelectNote(note.id)}
              className={`text-xs px-2.5 py-1 rounded-full border whitespace-nowrap ${
                (active?.id === note.id)
                  ? "bg-sky-600 border-sky-500 text-white"
                  : "border-slate-700 text-slate-300"
              }`}
            >
              Break {notes.length - idx}
            </button>
          ))}
        </div>
      )}

      {!active ? (
        <p className="text-sm text-slate-500 flex-1">
          During a break, discuss what you studied. When the break ends (or tap
          Summarize), AI will draft notes for the room.
        </p>
      ) : (
        <div className="space-y-4 overflow-y-auto flex-1 pr-1">
          {active.used_fallback && (
            <p className="text-[11px] text-amber-200/80 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1">
              Using offline/fallback notes until OPENAI_API_KEY is configured.
            </p>
          )}
          <section>
            <h4 className="text-xs uppercase tracking-wide text-slate-400 mb-1">
              Meeting notes
            </h4>
            <p className="text-sm text-slate-200 whitespace-pre-wrap">
              {active.summary}
            </p>
          </section>
          <section>
            <h4 className="text-xs uppercase tracking-wide text-slate-400 mb-2 flex items-center gap-1.5">
              <ListChecks className="w-3.5 h-3.5" />
              Action points
            </h4>
            <ul className="space-y-1.5">
              {(active.action_points || []).map((item) => (
                <li
                  key={item}
                  className="text-sm text-slate-200 bg-slate-800/80 rounded-lg px-3 py-2"
                >
                  {item}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h4 className="text-xs uppercase tracking-wide text-slate-400 mb-2 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5" />
              Focus recommendations
            </h4>
            <ul className="space-y-1.5">
              {(active.focus_recommendations || []).map((item) => (
                <li
                  key={item}
                  className="text-sm text-sky-100 bg-sky-950/50 border border-sky-800/50 rounded-lg px-3 py-2"
                >
                  {item}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
