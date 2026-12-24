import React, { useState, useEffect, useRef } from 'react';
import WelcomeScreen from './components/WelcomeScreen';
import GameScene2D from './components/GameScene2D';
import PuzzleHUD from './components/PuzzleHUD';
import ResultsDashboard from './components/ResultsDashboard';
import EventEndScreen from './components/EventEndScreen';
import EventLeaveControl from './components/EventLeaveControl';
import { loadSession } from './session';
import { initTelemetry, logMicroAction, finalizeTelemetry } from './utils/telemetry';
import { calculatePsychometrics } from './utils/scoring';
import { saveRun, expireOldCopies } from './saveRun';
import { loadConsent, loadNoticeInfo } from './consent';
import NoticeScreen from './components/NoticeScreen';
import MyData from './components/MyData';

const CARD_TYPES = [
  { shape: 'sphere', color: '#00e5ff' },
  { shape: 'cone', color: '#39ff14' },
  { shape: 'cylinder', color: '#ff2a5f' },
  { shape: 'box', color: '#ffe600' },
  { shape: 'torus', color: '#a855f7' },
  { shape: 'octahedron', color: '#f97316' }
];

// Seeded RNG (mulberry32) so layouts/shuffles are reproducible from a recorded seed
const mulberry32 = (seed) => () => {
  seed |= 0;
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const generateP4Cards = (seed = Date.now()) => {
  const rand = mulberry32(seed);
  const cards = [];

  CARD_TYPES.forEach((type, idx) => {
    // Add two cards for each type: Card 1 and Card 2 are both shape cards sharing same color
    cards.push({
      id: idx * 2,
      pairId: idx,
      type: 'shape',
      shape: type.shape,
      color: type.color,
      isFlipped: false,
      isMatched: false,
      gridIndex: idx * 2
    });
    cards.push({
      id: idx * 2 + 1,
      pairId: idx,
      type: 'shape',
      shape: type.shape,
      color: type.color,
      isFlipped: false,
      isMatched: false,
      gridIndex: idx * 2 + 1
    });
  });

  // Shuffle grid indices
  const indices = Array.from({ length: 12 }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  cards.forEach((card, i) => {
    card.gridIndex = indices[i];
  });

  return cards;
};

export const generateP5Cones = () => {
  const cones = [];
  const conesCount = 6;
  const ballsCount = 1;

  // Choose exactly 2 random indices to contain the balls
  const ballIndices = new Set();
  while (ballIndices.size < ballsCount) {
    ballIndices.add(Math.floor(Math.random() * conesCount));
  }

  // Pre-calculate semicircle slots in 3D space
  for (let i = 0; i < conesCount; i++) {
    const angle = (i - (conesCount - 1) / 2) * 0.28; // Slight arc layout
    const x = Math.sin(angle) * 1.5;
    const z = -2.3 - Math.cos(angle) * 0.45;

    cones.push({
      id: `cone_${i}`,
      initialSlotIndex: i,
      currentSlotIndex: i, // starts matching its slot
      x: x,
      y: 1.5, // raised initially to show the balls
      z: z,
      hasBall: ballIndices.has(i),
      isSelected: false
    });
  }

  return cones;
};

export const generateP1Layout = (seed = Date.now()) => {
  const rand = mulberry32(seed);
  // Spawn x: [-1.2, -0.8], y: [1.9, 2.2]
  const spawnX = -1.2 + rand() * 0.4;
  const spawnY = 1.9 + rand() * 0.3;

  // Target x: [0.8, 1.2], y: [0.6, 1.2]
  const targetX = 0.8 + rand() * 0.4;
  const targetY = 0.6 + rand() * 0.6;

  const obstacles = [
    // 1. Moving Divider: y starts at 1.25, oscillates vertically. x: [0.15, 0.4]
    {
      id: 'divider',
      x: 0.15 + rand() * 0.25,
      y: 1.25,
      w: 0.1,
      h: 1.1 + rand() * 0.4,
      isMoving: true
    },
    // 2. Left platform under spawn (so it doesn't fall immediately)
    {
      id: 'left_shelf',
      x: spawnX,
      y: spawnY - 0.7 - rand() * 0.2,
      w: 0.4 + rand() * 0.15,
      h: 0.1
    },
    // 3. Right platform above target
    {
      id: 'right_roof',
      x: targetX,
      y: targetY + 0.4 + rand() * 0.2,
      w: 0.5 + rand() * 0.15,
      h: 0.1
    },
    // 4. A floating blocker to restrict straight drop paths
    {
      id: 'floating_blocker',
      x: -0.4 - rand() * 0.3,
      y: 0.9 + rand() * 0.5,
      w: 0.25 + rand() * 0.25,
      h: 0.25 + rand() * 0.25
    }
  ];

  return {
    spawnPoint: { x: spawnX, y: spawnY },
    target: { x: targetX, y: targetY, radius: 0.15 },
    obstacles
  };
};

const initializePuzzleState = () => {
  const p1Seed = Math.floor(Math.random() * 2147483647);
  const p4Seed = Math.floor(Math.random() * 2147483647);
  const layout = generateP1Layout(p1Seed);
  return {
    // Phase 1 (Physics Sandbox Challenge)
    p1Items: [], // { id, type, x, y, rotation, angle, omega }
    p1SelectedItem: null,
    p1Ball: { x: layout.spawnPoint.x, y: layout.spawnPoint.y, vx: 0, vy: 0, active: false, status: 'idle' },
    p1BallTrail: [],
    p1SpawnPoint: layout.spawnPoint,
    p1Target: layout.target,
    p1Obstacles: layout.obstacles,
    p1LayoutSeed: p1Seed,
    p1Attempts: 0,
    p1StartTime: Date.now(),
    p1FirstSimTime: null,
    p1AdjustmentsCount: 0,

    // Phase 2 (Pattern Core)
    p2CurrentTrialIndex: 0,
    p2Score: 0,
    p2IncorrectCount: 0,
    p2Streak: 0,
    p2MaxStreak: 0,
    p2ResponseTimes: [],
    p2Status: 'briefing', // 'briefing' | 'playing' | 'success'
    p2StartTime: null,
    p2TrialStartTime: null,
    p2TotalTrials: 15,
    p2TrialResults: [], // [{ correct, responseTime }] per trial

    // Phase 3 (Crew Comms story scene, not scored)
    p3NPCs: [
      { id: 'scientist', name: 'Dr. Evelyn (Scientist)', status: 'trapped', dialogueState: 'initial' },
      { id: 'engineer', name: 'Marcus (Engineer)', status: 'trapped', dialogueState: 'initial' },
      { id: 'child', name: 'Leo (Child)', status: 'trapped', dialogueState: 'initial' }
    ],
    p3DiscoveredNPCs: [],
    p3SelectedNPC: null,
    p3StartTime: null,
    p3RepliesSent: 0, // count only; which reply or rescue was chosen is never stored
    p3Status: 'briefing',

    // Phase 4 (Holographic Memory Match)
    p4Cards: generateP4Cards(p4Seed),
    p4ShuffleSeed: p4Seed,
    p4SelectedCards: [],
    p4State: 'briefing', // 'briefing' | 'playing' | 'success' | 'failed'
    p4MemorizeTimeRemaining: 10,
    p4TimeRemaining: 60,
    p4IncorrectAttempts: 0,
    p4PairsMatched: 0,
    p4TotalMoves: 0,
    p4MismatchesSinceShuffle: 0,
    p4ShuffleNotification: false,

    // Phase 5 (Follow the Ball)
    p5State: 'briefing', // 'briefing' | 'lowering' | 'shuffling' | 'guess' | 'reveal' | 'success' | 'failed'
    p5Cones: generateP5Cones(),
    p5TrialIndex: 1,
    p5TotalTrials: 10,
    p5TrialConfig: null, // { swaps, speed } randomized per trial
    p5SelectedCones: [], // Selected cone IDs
    p5IncorrectAttempts: 0, // In current trial
    p5TotalErrors: 0, // Total across all trials
    p5Successes: 0,
    p5TrialResults: [], // [{ trial, success }] — one guess per trial
    p5History: [],

    // Virtual input handlers for testing/sandbox mode injection
    p1InputHandler: null,
    p2InputHandler: null,
    p3InputHandler: null,
    p4InputHandler: null,
    p5InputHandler: null,
  };
};

export const PUZZLE_SEQUENCE = [2, 4, 3, 1, 5];

export default function App() {
  const [screen, setScreen] = useState('welcome'); // 'welcome' | 'notice' | 'playing' | 'results' | 'mydata'
  const [username, setUsername] = useState('');
  const [playMode, setPlayMode] = useState('sandbox');
  const [activePuzzle, setActivePuzzle] = useState(PUZZLE_SEQUENCE[0]);
  const [telemetry, setTelemetry] = useState(null);

  const [doorStatus, setDoorStatus] = useState('closed'); // 'closed' | 'opening' | 'open'
  
  // Results details
  const [psychometrics, setPsychometrics] = useState(null);
  const [dbSyncStatus, setDbSyncStatus] = useState(null);

  // Dynamic communication state for A-Frame entities
  const [puzzleState, setPuzzleState] = useState(() => initializePuzzleState());

  // Server session view (GET /auth/me): origin decides the end screen and the
  // "back" button — 'zeckathon' contest run, 'zetheta' practice, 'other'.
  const [session, setSession] = useState(null);
  const sessionRef = useRef(null);
  useEffect(() => {
    loadSession().then((user) => { sessionRef.current = user; setSession(user); });
  }, []);
  const isEventSession = session?.origin === 'zeckathon';
  const pendingStart = useRef(null); // { username, playMode } while the notice is open
  const [startError, setStartError] = useState(false);
  useEffect(() => {
    loadNoticeInfo().then((n) => expireOldCopies(n.retentionDays)).catch(() => {});
  }, []);

  useEffect(() => {
    window.puzzleState = puzzleState;
  }, [puzzleState]);

  // Re-generate a fresh, dynamic path layout every time player enters or switches to Puzzle 1
  useEffect(() => {
    if (activePuzzle === 1) {
      const newSeed = Math.floor(Math.random() * 2147483647);
      const newLayout = generateP1Layout(newSeed);
      setPuzzleState(prev => ({
        ...prev,
        p1SpawnPoint: newLayout.spawnPoint,
        p1Target: newLayout.target,
        p1Obstacles: newLayout.obstacles,
        p1LayoutSeed: newSeed,
        p1Ball: { x: newLayout.spawnPoint.x, y: newLayout.spawnPoint.y, vx: 0, vy: 0, active: false, status: 'idle' },
        p1Items: [],
        p1SelectedItem: null,
        p1BallTrail: [],
        p1Attempts: 0,
        p1StartTime: Date.now(),
        p1FirstSimTime: null,
        p1AdjustmentsCount: 0
      }));
    }
  }, [activePuzzle]);

  // Every start goes through the consent check: the notice opens before the
  // first run and again when its wording version changes.
  const handleStartGame = async (start) => {
    setStartError(false);
    // The player may have just signed in (guest/local) — refresh the session view.
    const user = await loadSession({ refresh: true });
    sessionRef.current = user;
    setSession(user);
    try {
      const { consent } = await loadConsent();
      if (consent.needed) {
        pendingStart.current = start;
        setScreen('notice');
        return;
      }
      beginRun(start);
    } catch {
      setStartError(true);
    }
  };

  const beginRun = ({ username, playMode }) => {
    setUsername(username);
    setPlayMode(playMode);
    
    const initialTelemetry = initTelemetry(username);
    logMicroAction(initialTelemetry, `puzzle${PUZZLE_SEQUENCE[0]}`, 'start');
    setTelemetry(initialTelemetry);
    
    setPuzzleState(initializePuzzleState());
    setDoorStatus('closed');
    setActivePuzzle(PUZZLE_SEQUENCE[0]);
    setScreen('playing');
  };

  const handlePuzzleComplete = (puzzleId, completionDetails = {}) => {
    if (telemetry) {
      logMicroAction(telemetry, puzzleId, 'complete', completionDetails);
    }
    
    const currentNum = parseInt(puzzleId.replace('puzzle', ''));
    const currentIndex = PUZZLE_SEQUENCE.indexOf(currentNum);
    
    if (currentIndex < PUZZLE_SEQUENCE.length - 1) {
      setDoorStatus('opening');
      
      setTimeout(() => {
        const nextPuzzleNum = PUZZLE_SEQUENCE[currentIndex + 1];
        const nextPuzzleId = `puzzle${nextPuzzleNum}`;
        logMicroAction(telemetry, nextPuzzleId, 'start');
        
        setDoorStatus('closed');
        setActivePuzzle(nextPuzzleNum);
      }, 2500);
      
    } else {
      setDoorStatus('opening');
      
      setTimeout(() => {
        const completedTelemetry = finalizeTelemetry({ ...telemetry });
        const computedTraits = calculatePsychometrics(completedTelemetry);

        setTelemetry(completedTelemetry);
        setPsychometrics(computedTraits);
        setDoorStatus('closed');
        setScreen('results');

        setDbSyncStatus({ loading: true });
        saveRun(completedTelemetry, computedTraits)
          .then(status => {
            setDbSyncStatus(status);
          })
          .catch(err => {
            setDbSyncStatus({ success: false, report: 'failed', error: err.message });
          });
      }, 3000);
    }
  };

  const handleMicroAction = (puzzleId, actionType, details = {}) => {
    if (!telemetry) return;
    logMicroAction(telemetry, puzzleId, actionType, details);
  };

  const handleRestart = () => {
    setScreen('welcome');
    setTelemetry(null);
    setPsychometrics(null);
    setDbSyncStatus(null);
  };

  return (
    <>
      {screen === 'welcome' && (
        <WelcomeScreen onStart={handleStartGame} startError={startError} onOpenMyData={() => setScreen('mydata')} />
      )}

      {screen === 'notice' && (
        <NoticeScreen
          onAccepted={() => {
            const start = pendingStart.current;
            pendingStart.current = null;
            if (start) beginRun(start);
            else setScreen('mydata'); // opened from My data to answer again
          }}
          onCancel={() => { setScreen(pendingStart.current ? 'welcome' : 'mydata'); pendingStart.current = null; }}
        />
      )}

      {screen === 'mydata' && (
        <MyData
          onBack={() => setScreen('welcome')}
          onAnswerAgain={() => { pendingStart.current = null; setScreen('notice'); }}
          onDeleted={async () => {
            sessionRef.current = await loadSession({ refresh: true });
            setSession(sessionRef.current);
            handleRestart();
          }}
        />
      )}
      
      {screen === 'playing' && (
        <PuzzleHUD
          activePuzzle={activePuzzle}
          onPuzzleComplete={handlePuzzleComplete}
          onMicroAction={handleMicroAction}
          puzzleState={puzzleState}
          setPuzzleState={setPuzzleState}
          doorStatus={doorStatus}
          playMode={playMode}
        >
          {isEventSession && <EventLeaveControl fallbackReturnUrl={session.returnUrl} />}
          <GameScene2D
            activePuzzle={activePuzzle}
            onPuzzleComplete={handlePuzzleComplete}
            onMicroAction={handleMicroAction}
            playMode={playMode}
            puzzleState={puzzleState}
            setPuzzleState={setPuzzleState}
            doorStatus={doorStatus}
          />
        </PuzzleHUD>
      )}
      
      {screen === 'results' && isEventSession && (
        <EventEndScreen
          telemetry={telemetry}
          syncStatus={dbSyncStatus}
          fallbackReturnUrl={session.returnUrl}
        />
      )}

      {screen === 'results' && !isEventSession && (
        <ResultsDashboard
          telemetry={telemetry}
          psychometrics={psychometrics}
          dbSyncStatus={dbSyncStatus}
          onRestart={handleRestart}
          onOpenMyData={() => setScreen('mydata')}
          session={session}
        />
      )}
    </>
  );
}