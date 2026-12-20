import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { installDemo } from './demo';
import { IncomingTrip } from './components/IncomingTrip';
import { installKeyHeader } from './lib/geminiKey';
import { installLocalTrips } from './lib/localTrips';
import { restoreRoads } from './lib/offline';

installKeyHeader();
if (import.meta.env.VITE_DEMO) installDemo();
installLocalTrips();
void restoreRoads();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <IncomingTrip />
  </StrictMode>,
);
