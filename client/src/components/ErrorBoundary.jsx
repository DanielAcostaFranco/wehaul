import { Component } from 'react';
import { reportClientError } from '../services/errors.js';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    reportClientError(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="link-screen"><main className="link-card">
      <h1>Something went wrong</h1>
      <p>WeHaul hit an unexpected error. We've been notified. Reload the page to keep going.</p>
      <button className="primary-button" onClick={() => window.location.reload()}>Reload WeHaul</button>
    </main></div>;
  }
}
