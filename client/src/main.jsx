import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { watchForErrors } from './services/errors.js';
import { registerServiceWorker } from './services/push.js';
import './components/InstallApp.jsx'; // starts listening for the install prompt early
import './styles/index.css';

watchForErrors();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);

// Lets WeHaul show notifications and be added to the Home Screen.
registerServiceWorker();
