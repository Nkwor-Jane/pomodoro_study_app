const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export type User = {
  id: number;
  username: string;
  email: string;
  created_at: string;
};

export type Room = {
  id: number;
  name: string;
  owner_id: number;
  focus_minutes: number;
  break_minutes: number;
  is_active: boolean;
  created_at: string;
  owner_username?: string | null;
};

export type Progress = {
  total_focus_sessions: number;
  total_focus_minutes: number;
  current_streak_days: number;
  best_streak_days: number;
  sessions_this_week: number;
  revision_log_count: number;
};

export type RevisionLog = {
  id: number;
  user_id: number;
  room_id?: number | null;
  session_id?: number | null;
  content: string;
  created_at: string;
};

export type StudySession = {
  id: number;
  user_id: number;
  room_id?: number | null;
  phase: string;
  planned_seconds: number;
  completed: boolean;
  started_at: string;
  ended_at?: string | null;
};

export type BreakNote = {
  id: number;
  room_id: number;
  session_id?: number | null;
  created_by: number;
  transcript: string;
  summary: string;
  action_points: string[];
  focus_recommendations: string[];
  created_at: string;
  used_fallback?: boolean;
};

export type NotesChatTurn = {
  role: "user" | "assistant";
  content: string;
};

function authHeaders(token?: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...authHeaders(token),
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let detail = "Request failed";
    try {
      const body = await res.json();
      detail = body.detail || detail;
      if (Array.isArray(detail)) {
        detail = detail.map((d: { msg?: string }) => d.msg || String(d)).join(", ");
      }
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  register: (username: string, email: string, password: string) =>
    request<{ access_token: string; user: User }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    }),

  login: (login: string, password: string) =>
    request<{ access_token: string; user: User }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ login, password }),
    }),

  me: (token: string) => request<User>("/auth/me", {}, token),

  listRooms: (token: string) => request<Room[]>("/rooms/", {}, token),

  createRoom: (
    token: string,
    data: { name: string; focus_minutes: number; break_minutes: number }
  ) =>
    request<Room>(
      "/rooms/",
      { method: "POST", body: JSON.stringify(data) },
      token
    ),

  getRoomByName: (token: string, name: string) =>
    request<Room>(`/rooms/by-name/${encodeURIComponent(name)}`, {}, token),

  startSession: (
    token: string,
    data: { room_id?: number; phase: string; planned_seconds: number }
  ) =>
    request<StudySession>(
      "/sessions/",
      { method: "POST", body: JSON.stringify(data) },
      token
    ),

  completeSession: (token: string, sessionId: number, completed = true) =>
    request<StudySession>(
      `/sessions/${sessionId}/complete`,
      { method: "POST", body: JSON.stringify({ completed }) },
      token
    ),

  getProgress: (token: string) =>
    request<Progress>("/progress/me", {}, token),

  createRevisionLog: (
    token: string,
    data: { content: string; room_id?: number; session_id?: number }
  ) =>
    request<RevisionLog>(
      "/progress/revision-logs",
      { method: "POST", body: JSON.stringify(data) },
      token
    ),

  listRevisionLogs: (token: string) =>
    request<RevisionLog[]>("/progress/revision-logs", {}, token),

  generateBreakNotes: (
    token: string,
    data: {
      room_id: number;
      session_id?: number;
      transcript: { sender: string; text: string }[];
      revision_notes?: string[];
    }
  ) =>
    request<BreakNote>(
      "/ai/break-notes",
      { method: "POST", body: JSON.stringify(data) },
      token
    ),

  listBreakNotes: (token: string, roomId: number) =>
    request<BreakNote[]>(`/ai/break-notes?room_id=${roomId}`, {}, token),

  askNotesChat: (
    token: string,
    data: {
      room_id: number;
      question: string;
      note_id?: number;
      history?: NotesChatTurn[];
    }
  ) =>
    request<{ answer: string; note_ids: number[] }>(
      "/ai/chat",
      { method: "POST", body: JSON.stringify(data) },
      token
    ),
};

export function getWsUrl(roomName: string): string {
  const base = import.meta.env.VITE_WS_URL || "ws://localhost:8000";
  return `${base.replace(/\/$/, "")}/ws/${encodeURIComponent(roomName)}`;
}
