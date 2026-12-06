// Fixture harness: mounts ResultsDashboard with complete and incomplete psychometrics.
// Served by the vite dev server so JSX/i18n resolve exactly as in the app.
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../src/i18n';
import '../src/index.css';
import ResultsDashboard from '../src/components/ResultsDashboard';

const telemetry = { username: 'fixture_operator' };
const dbSync = { mode: 'postgres', id: 424242, practice: { report: 'recorded', returnUrl: 'https://zetheta.online/candidate/games' } };
const session = { origin: 'zetheta', returnUrl: 'https://zetheta.online/candidate/games' };

createRoot(document.getElementById('root-complete')).render(
  <ResultsDashboard
    telemetry={telemetry}
    dbSyncStatus={dbSync}
    session={session}
    psychometrics={{ complete: true, fluidReasoning: 0.8, visualSpatialMemory: 0.5, sustainedAttention: 0.9 }}
    onRestart={() => {}}
  />
);

createRoot(document.getElementById('root-incomplete')).render(
  <ResultsDashboard
    telemetry={telemetry}
    dbSyncStatus={null}
    psychometrics={{ complete: false, fluidReasoning: null, visualSpatialMemory: 0.5, sustainedAttention: null }}
    onRestart={() => {}}
  />
);
