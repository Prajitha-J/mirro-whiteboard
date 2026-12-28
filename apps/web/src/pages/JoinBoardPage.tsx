import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { api, ApiError } from "../lib/api";

const PENDING_JOIN_KEY = "mirro_pending_join";

export function JoinBoardPage() {
  const { token } = useParams<{ token: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    if (!user) {
      sessionStorage.setItem(PENDING_JOIN_KEY, token);
      navigate("/login");
      return;
    }
    api<{ boardId: string }>(`/boards/join/${token}`, { method: "POST" })
      .then((res) => {
        sessionStorage.removeItem(PENDING_JOIN_KEY);
        navigate(`/boards/${res.boardId}`, { replace: true });
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not open that board."));
  }, [token, user, navigate]);

  if (error) {
    return (
      <div className="page page-error">
        <p>{error}</p>
        <Link to="/workspaces">Back to workspaces</Link>
      </div>
    );
  }

  return <div className="page">Joining board...</div>;
}

export function takePendingJoinToken(): string | null {
  const token = sessionStorage.getItem(PENDING_JOIN_KEY);
  if (token) sessionStorage.removeItem(PENDING_JOIN_KEY);
  return token;
}
