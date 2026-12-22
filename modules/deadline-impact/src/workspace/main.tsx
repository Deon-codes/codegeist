import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import { AuthProvider } from './auth';
import { Shell } from './Shell';
import { startTheme } from './theme';

// The session cookie and the Google and Atlassian callbacks belong to 127.0.0.1.
if (location.hostname === 'localhost') location.hostname = '127.0.0.1';
else {
  startTheme();
  createRoot(document.getElementById('root')!).render(<StrictMode><AuthProvider><Shell /></AuthProvider></StrictMode>);
}
