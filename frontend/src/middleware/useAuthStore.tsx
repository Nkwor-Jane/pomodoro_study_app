import { create } from "zustand";
import { api, type User } from "../lib/api";

const TOKEN_KEY = "studytogether_token";
const USER_KEY = "studytogether_user";

type AuthState = {
  token: string | null;
  user: User | null;
  loading: boolean;
  error: string | null;
  hydrate: () => Promise<void>;
  login: (login: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  clearError: () => void;
};

function persist(token: string, user: User) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearPersist() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export const useAuthStore = create<AuthState>((set) => ({
  token: localStorage.getItem(TOKEN_KEY),
  user: (() => {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  })(),
  loading: false,
  error: null,

  hydrate: async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      set({ token: null, user: null });
      return;
    }
    try {
      const user = await api.me(token);
      persist(token, user);
      set({ token, user, error: null });
    } catch {
      clearPersist();
      set({ token: null, user: null });
    }
  },

  login: async (login, password) => {
    set({ loading: true, error: null });
    try {
      const res = await api.login(login, password);
      persist(res.access_token, res.user);
      set({ token: res.access_token, user: res.user, loading: false });
    } catch (e) {
      set({
        loading: false,
        error: e instanceof Error ? e.message : "Login failed",
      });
      throw e;
    }
  },

  register: async (username, email, password) => {
    set({ loading: true, error: null });
    try {
      const res = await api.register(username, email, password);
      persist(res.access_token, res.user);
      set({ token: res.access_token, user: res.user, loading: false });
    } catch (e) {
      set({
        loading: false,
        error: e instanceof Error ? e.message : "Registration failed",
      });
      throw e;
    }
  },

  logout: () => {
    clearPersist();
    set({ token: null, user: null, error: null });
  },

  clearError: () => set({ error: null }),
}));
