import { Component, type ErrorInfo, type ReactNode } from "react";

/** Last-resort screen for a render crash. Plain <a> and reload: the router may be what failed. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="al-notfound" role="alert">
        <h1>Something went wrong</h1>
        <p>Reload the page to try again.</p>
        <div className="al-notfound__actions">
          <button type="button" className="al-btn al-btn--primary" onClick={() => window.location.reload()}>Reload</button>
          <a href="/" className="al-btn al-btn--secondary">Go to the home page</a>
        </div>
      </div>
    );
  }
}
