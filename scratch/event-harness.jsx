// Fixture harness: EventEndScreen states (?state=loading|recorded|pending|failed)
// and the floating leave control. Served by the vite dev server.
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../src/i18n';
import '../src/index.css';
import EventEndScreen from '../src/components/EventEndScreen';
import EventLeaveControl from '../src/components/EventLeaveControl';

const state = new URLSearchParams(window.location.search).get('state') || 'recorded';
const telemetry = { username: 'fixture_player', totalTime: 754, puzzles: {} };
const syncStatus = state === 'loading' ? { loading: true } : {
  success: state !== 'failed', mode: 'event', report: state,
  returnUrl: 'https://www.zeckathon.com/hackathons/38#round-1',
  summary: { completed: true, systemsRestored: 5, systemsTotal: 5, durationSeconds: 754 },
};

createRoot(document.getElementById('root')).render(
  <>
    <EventEndScreen telemetry={telemetry} syncStatus={syncStatus} fallbackReturnUrl="https://www.zeckathon.com" />
    {new URLSearchParams(window.location.search).has('leave') && <EventLeaveControl fallbackReturnUrl="https://www.zeckathon.com" />}
  </>
);
