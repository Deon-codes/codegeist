import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createDemoSource } from '../fixtures/demo';
import { WorkspaceProvider } from '../services/workspace';
import '../styles.css';
import { Shell } from './Shell';

// Local Project Lead Workspace on demo data. The shared app can mount each page itself.
const source = createDemoSource();
createRoot(document.getElementById('root')!).render(
  <StrictMode><WorkspaceProvider source={source}><Shell /></WorkspaceProvider></StrictMode>,
);
