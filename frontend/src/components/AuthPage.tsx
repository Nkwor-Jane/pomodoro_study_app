import { useState, type FormEvent } from "react";
import { BookOpen } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuthStore } from "../middleware/useAuthStore";

type Mode = "login" | "register";

export default function AuthPage({ mode }: { mode: Mode }) {
  const navigate = useNavigate();
  const { token, login, register, loading, error, clearError } = useAuthStore();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginValue, setLoginValue] = useState("");

  if (token) return <Navigate to="/" replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearError();
    try {
      if (mode === "login") {
        await login(loginValue.trim(), password);
      } else {
        await register(username.trim(), email.trim(), password);
      }
      navigate("/");
    } catch {
      /* error shown from store */
    }
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#e8f1ff_0%,_#f7fafc_45%,_#eef6f2_100%)] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#1f4b99] text-white mb-4 shadow-lg shadow-blue-900/20">
            <BookOpen className="w-7 h-7" />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900 font-[family-name:Georgia,serif]">
            StudyTogether
          </h1>
          <p className="text-slate-600 mt-2">
            {mode === "login"
              ? "Sign in to join focused study rooms"
              : "Create an account to start studying together"}
          </p>
        </div>

        <form
          onSubmit={onSubmit}
          className="bg-white/80 backdrop-blur border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4"
        >
          {mode === "register" ? (
            <>
              <Field
                label="Username"
                value={username}
                onChange={setUsername}
                autoComplete="username"
              />
              <Field
                label="Email"
                type="email"
                value={email}
                onChange={setEmail}
                autoComplete="email"
              />
            </>
          ) : (
            <Field
              label="Username or email"
              value={loginValue}
              onChange={setLoginValue}
              autoComplete="username"
            />
          )}
          <Field
            label="Password"
            type="password"
            value={password}
            onChange={setPassword}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />

          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#1f4b99] hover:bg-[#183d7d] disabled:opacity-60 text-white font-medium py-3 rounded-xl transition-colors"
          >
            {loading
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>

        <p className="text-center text-sm text-slate-600 mt-4">
          {mode === "login" ? (
            <>
              New here?{" "}
              <Link className="text-[#1f4b99] font-medium" to="/register">
                Create an account
              </Link>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <Link className="text-[#1f4b99] font-medium" to="/login">
                Sign in
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-slate-700 mb-1.5">
        {label}
      </span>
      <input
        type={type}
        value={value}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        required
        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1f4b99]/30 focus:border-[#1f4b99]"
      />
    </label>
  );
}
