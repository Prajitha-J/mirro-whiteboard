import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { ApiError } from "../lib/api";
import { Logo } from "../components/Logo";
import { takePendingJoinToken } from "./JoinBoardPage";

export function AuthPage() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { login, signup } = useAuth();
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await signup(email, password, name);
      }
      const pendingJoin = takePendingJoinToken();
      navigate(pendingJoin ? `/join/${pendingJoin}` : "/workspaces");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
    }
  };

  return (
    <div className="auth-split">
      <main className="auth-left">
        <div className="auth-left-inner">
          <div className="auth-logo">
            <Logo />
            Mirro
          </div>
          <h1>{mode === "login" ? "Sign in to your boards" : "Create your account"}</h1>
          <p className="auth-subtitle">
            {mode === "login"
              ? "Open your workspace and keep collaborating in real time."
              : "Set up your account to start a new board."}
          </p>
          <form onSubmit={submit}>
            {mode === "signup" && (
              <label className="auth-field">
                Name
                <input value={name} onChange={(e) => setName(e.target.value)} required />
              </label>
            )}
            <label className="auth-field">
              Email
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="auth-field">
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            {error && <p className="error">{error}</p>}
            <button type="submit">{mode === "login" ? "Sign in" : "Sign up"}</button>
          </form>
          <div>
            {mode === "login" ? "New here? " : "Already have an account? "}
            <button className="link" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </div>
        </div>
      </main>
      <div aria-hidden="true" className="auth-right">
        <div className="auth-preview-header">What slowed us down, and what helped?</div>
        <div className="auth-preview-columns">
          <div className="auth-preview-column">
            <h4>Build and test reliability</h4>
            <div className="auth-sticky" style={{ background: "var(--note-rose)" }}>
              Staging went down twice in release week
            </div>
            <div className="auth-sticky" style={{ background: "var(--note-rose)" }}>
              Flaky checkout test blocked merges
            </div>
          </div>
          <div className="auth-preview-column">
            <h4>Working together</h4>
            <div className="auth-sticky" style={{ background: "var(--note-green)" }}>
              Pairing on the payment bug was great
            </div>
            <div className="auth-sticky" style={{ background: "var(--note-green)" }}>
              Daily demo kept everyone aligned
            </div>
          </div>
          <div className="auth-preview-column">
            <h4>Scope and ownership</h4>
            <div className="auth-sticky" style={{ background: "var(--note-yellow)" }}>
              Scope changed after design freeze
            </div>
            <div className="auth-sticky" style={{ background: "var(--note-yellow)" }}>
              Release notes written at midnight
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
