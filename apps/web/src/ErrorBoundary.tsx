import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    console.error("Unhandled error in board UI:", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="page page-error">
          <h2>Something went wrong</h2>
          <p>{this.state.error.message}</p>
          <button onClick={() => this.setState({ error: null })}>Try again</button>
          <a href="/workspaces">Back to workspaces</a>
        </div>
      );
    }
    return this.props.children;
  }
}
