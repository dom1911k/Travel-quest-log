import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { ensureSeed } from './lib/db';
import { installErrorLogging } from './lib/errors';

installErrorLogging();

// Quests and the itinerary from seed-quests.json: on first launch, and after an update that changed it.
void ensureSeed().catch((e) => console.error('Seed import failed', e));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
