import { create } from "zustand";
import type { BreakNote, Room } from "../lib/api";

export type TimerPhase = "focus" | "break";

interface LogEntry {
  id: number;
  type: "study" | "break" | "phase" | "note";
  duration: number;
  label?: string;
}

interface Participant {
  id: string;
  stream: MediaStream;
  username?: string;
}

interface ChatMessage {
  id: number;
  sender: string;
  text: string;
  timestamp: number;
}

interface StudyState {
  roomName: string | null;
  roomMeta: Room | null;
  isRunning: boolean;
  timeLeft: number;
  phase: TimerPhase;
  focusSeconds: number;
  breakSeconds: number;
  logs: LogEntry[];
  participants: Participant[];
  localStream: MediaStream | null;
  messages: ChatMessage[];
  memberCount: number;
  activeSessionId: number | null;
  showRevisionPrompt: boolean;
  breakNotes: BreakNote[];
  selectedBreakNoteId: number | null;

  setMemberCount: (count: number) => void;
  setRoom: (room: string | null) => void;
  setRoomMeta: (room: Room | null) => void;
  startTimer: (duration: number) => void;
  tick: () => void;
  addLog: (entry: LogEntry) => void;
  setTimerState: (
    running: boolean,
    timeLeft: number,
    phase?: TimerPhase
  ) => void;
  setPhaseConfig: (focusSeconds: number, breakSeconds: number) => void;
  setPhase: (phase: TimerPhase, duration: number, running?: boolean) => void;
  setLocalStream: (stream: MediaStream | null) => void;
  addParticipant: (id: string, stream: MediaStream, username?: string) => void;
  removeParticipant: (id: string) => void;
  addMessage: (msg: ChatMessage) => void;
  setActiveSessionId: (id: number | null) => void;
  setShowRevisionPrompt: (show: boolean) => void;
  setBreakNotes: (notes: BreakNote[]) => void;
  upsertBreakNote: (note: BreakNote) => void;
  setSelectedBreakNoteId: (id: number | null) => void;
  resetRoomState: () => void;
}

const initialTimer = {
  isRunning: false,
  timeLeft: 25 * 60,
  phase: "focus" as TimerPhase,
  focusSeconds: 25 * 60,
  breakSeconds: 5 * 60,
};

export const useStudyStore = create<StudyState>((set) => ({
  roomName: null,
  roomMeta: null,
  ...initialTimer,
  logs: [],
  participants: [],
  localStream: null,
  messages: [],
  memberCount: 1,
  activeSessionId: null,
  showRevisionPrompt: false,
  breakNotes: [],
  selectedBreakNoteId: null,

  setMemberCount: (count) => set({ memberCount: count }),
  setRoom: (room) => set({ roomName: room }),
  setRoomMeta: (room) =>
    set({
      roomMeta: room,
      focusSeconds: room ? room.focus_minutes * 60 : 25 * 60,
      breakSeconds: room ? room.break_minutes * 60 : 5 * 60,
      timeLeft: room ? room.focus_minutes * 60 : 25 * 60,
      phase: "focus",
      isRunning: false,
    }),

  startTimer: (duration) => set({ isRunning: true, timeLeft: duration }),

  tick: () =>
    set((state) => {
      if (!state.isRunning || state.timeLeft <= 0) {
        return { isRunning: false, timeLeft: 0 };
      }
      const next = state.timeLeft - 1;
      return {
        timeLeft: next,
        isRunning: next > 0,
      };
    }),

  addLog: (entry) =>
    set((state) => ({ logs: [...state.logs, entry] })),

  setTimerState: (running, timeLeft, phase) =>
    set({
      isRunning: running,
      timeLeft,
      ...(phase ? { phase } : {}),
    }),

  setPhaseConfig: (focusSeconds, breakSeconds) =>
    set({ focusSeconds, breakSeconds }),

  setPhase: (phase, duration, running = true) =>
    set({ phase, timeLeft: duration, isRunning: running }),

  setLocalStream: (stream) => set({ localStream: stream }),

  addParticipant: (id, stream, username) =>
    set((state) => {
      const exists = state.participants.some((p) => p.id === id);
      if (exists) {
        return {
          participants: state.participants.map((p) =>
            p.id === id ? { ...p, stream, username: username || p.username } : p
          ),
        };
      }
      const updated = [...state.participants, { id, stream, username }];
      return {
        participants: updated,
        memberCount: updated.length + 1,
      };
    }),

  removeParticipant: (id) =>
    set((state) => {
      const updated = state.participants.filter((p) => p.id !== id);
      return {
        participants: updated,
        memberCount: updated.length + 1,
      };
    }),

  addMessage: (msg) =>
    set((state) => ({ messages: [...state.messages, msg] })),

  setActiveSessionId: (id) => set({ activeSessionId: id }),
  setShowRevisionPrompt: (show) => set({ showRevisionPrompt: show }),
  setBreakNotes: (notes) =>
    set({
      breakNotes: notes,
      selectedBreakNoteId: notes[0]?.id ?? null,
    }),
  upsertBreakNote: (note) =>
    set((state) => {
      const without = state.breakNotes.filter((n) => n.id !== note.id);
      const breakNotes = [note, ...without].sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      return {
        breakNotes,
        selectedBreakNoteId: note.id,
      };
    }),
  setSelectedBreakNoteId: (id) => set({ selectedBreakNoteId: id }),

  resetRoomState: () =>
    set({
      roomName: null,
      roomMeta: null,
      ...initialTimer,
      logs: [],
      participants: [],
      localStream: null,
      messages: [],
      memberCount: 1,
      activeSessionId: null,
      showRevisionPrompt: false,
      breakNotes: [],
      selectedBreakNoteId: null,
    }),
}));
