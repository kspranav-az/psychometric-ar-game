import React, { useState, useEffect, useRef } from 'react';
import WelcomeScreen from './components/WelcomeScreen';
import GameScene2D from './components/GameScene2D';
import PuzzleHUD from './components/PuzzleHUD';
import ResultsDashboard from './components/ResultsDashboard';
import { initTelemetry, logMicroAction, finalizeTelemetry } from './utils/telemetry';
import { calculatePsychometrics } from './utils/scoring';
import { saveAssessmentResult } from './firebase';

const CARD_TYPES = [
  { shape: 'sphere', color: '#00e5ff' },
  { shape: 'cone', color: '#39ff14' },
  { shape: 'cylinder', color: '#ff2a5f' },
  { shape: 'box', color: '#ffe600' },
  { shape: 'torus', color: '#a855f7' },
  { shape: 'octahedron', color: '#f97316' }
];

export const generateP4Cards = () => {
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
    const j = Math.floor(Math.random() * (i + 1));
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

export const generateP1Layout = () => {
  // Spawn x: [-1.2, -0.8], y: [1.9, 2.2]
  const spawnX = -1.2 + Math.random() * 0.4;
  const spawnY = 1.9 + Math.random() * 0.3;

  // Target x: [0.8, 1.2], y: [0.6, 1.2]
  const targetX = 0.8 + Math.random() * 0.4;
  const targetY = 0.6 + Math.random() * 0.6;

  const obstacles = [
    // 1. Moving Divider: y starts at 1.25, oscillates vertically. x: [0.15, 0.4]
    { 
      id: 'divider', 
      x: 0.15 + Math.random() * 0.25, 
      y: 1.25, 
      w: 0.1, 
      h: 1.1 + Math.random() * 0.4, 
      isMoving: true 
    },
    // 2. Left platform under spawn (so it doesn't fall immediately)
    { 
      id: 'left_shelf', 
      x: spawnX, 
      y: spawnY - 0.7 - Math.random() * 0.2, 
      w: 0.4 + Math.random() * 0.15, 
      h: 0.1 
    },
    // 3. Right platform above target
    { 
      id: 'right_roof', 
      x: targetX, 
      y: targetY + 0.4 + Math.random() * 0.2, 
      w: 0.5 + Math.random() * 0.15, 
      h: 0.1 
    },
    // 4. A floating blocker to restrict straight drop paths
    {
      id: 'floating_blocker',
      x: -0.4 - Math.random() * 0.3,
      y: 0.9 + Math.random() * 0.5,
      w: 0.25 + Math.random() * 0.25,
      h: 0.25 + Math.random() * 0.25
    }
  ];

  return {
    spawnPoint: { x: spawnX, y: spawnY },
    target: { x: targetX, y: targetY, radius: 0.15 },
    obstacles
  };
};

const initializePuzzleState = () => {
  const layout = generateP1Layout();
  return {
    // Phase 1 (Physics Sandbox Challenge)
    p1Items: [], // { id, type, x, y, rotation, angle, omega }
    p1SelectedItem: null,
    p1Ball: { x: layout.spawnPoint.x, y: layout.spawnPoint.y, vx: 0, vy: 0, active: false, status: 'idle' },
    p1BallTrail: [],
    p1SpawnPoint: layout.spawnPoint,
    p1Target: layout.target,
    p1Obstacles: layout.obstacles,
    p1Attempts: 0,
    p1StartTime: Date.now(),
    p1FirstSimTime: null,
    p1AdjustmentsCount: 0,

    // Phase 2 (Pattern Prediction Game - Logical Reasoning & Pattern Recognition)
    p2CurrentTrialIndex: 0,
    p2Score: 0,
    p2IncorrectCount: 0,
    p2Streak: 0,
    p2MaxStreak: 0,
    p2ResponseTimes: [],
    p2Status: 'briefing', // 'briefing' | 'playing' | 'success'
    p2StartTime: null,
    p2TrialStartTime: null,
    p2TotalTrials: 5,

    // Phase 3 (AR Survivor Rescue - Emotional Intelligence)
    p3NPCs: [
      { id: 'scientist', name: 'Dr. Evelyn (Scientist)', status: 'trapped', dialogueState: 'initial' },
      { id: 'engineer', name: 'Marcus (Engineer)', status: 'trapped', dialogueState: 'initial' },
      { id: 'child', name: 'Leo (Child)', status: 'trapped', dialogueState: 'initial' }
    ],
    p3DiscoveredNPCs: [],
    p3SelectedNPC: null,
    p3DialogueChoices: [],
    p3Prioritization: null,
    p3StartTime: null,
    p3HelpCount: 0,
    p3Status: 'briefing',

    // Phase 4 (Holographic Memory Match)
    p4Cards: generateP4Cards(),
    p4SelectedCards: [],
    p4State: 'briefing', // 'briefing' | 'playing' | 'success' | 'failed'
    p4MemorizeTimeRemaining: 10,
    p4TimeRemaining: 60,
    p4IncorrectAttempts: 0,
    p4PairsMatched: 0,
    p4TotalMoves: 0,
    p4MaxDigitSpan: 3,
    p4MismatchesSinceShuffle: 0,
    p4ShuffleNotification: false,

    // Phase 5 (Follow the Ball Game - Attention Tracking)
    p5State: 'briefing', // 'briefing' | 'lowering' | 'shuffling' | 'guess' | 'reveal' | 'success' | 'failed'
    p5Cones: generateP5Cones(),
    p5TrialIndex: 1,
    p5TotalTrials: 1,
    p5SelectedCones: [], // Selected cone IDs
    p5IncorrectAttempts: 0, // In current trial
    p5TotalErrors: 0, // Total across all trials
    p5Successes: 0,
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
  const [screen, setScreen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('bypass') === 'true' ? 'playing' : 'welcome';
  }); // 'welcome' | 'playing' | 'results'
  const [username, setUsername] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('bypass') === 'true' ? 'bypass_operator' : '';
  });
  const [playMode, setPlayMode] = useState('sandbox');
  const [activePuzzle, setActivePuzzle] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const puzzleParam = parseInt(params.get('puzzle') || '2', 10);
    return (puzzleParam >= 1 && puzzleParam <= 5) ? puzzleParam : 2;
  });
  const [telemetry, setTelemetry] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('bypass') === 'true') {
      return initTelemetry('bypass_operator');
    }
    return null;
  });

  const [doorStatus, setDoorStatus] = useState('closed'); // 'closed' | 'opening' | 'open'
  
  // Results details
  const [psychometrics, setPsychometrics] = useState(null);
  const [dbSyncStatus, setDbSyncStatus] = useState(null);

  // Dynamic communication state for A-Frame entities
  const [puzzleState, setPuzzleState] = useState(() => initializePuzzleState());

  useEffect(() => {
    window.puzzleState = puzzleState;
  }, [puzzleState]);

  // Re-generate a fresh, dynamic path layout every time player enters or switches to Puzzle 1
  useEffect(() => {
    if (activePuzzle === 1) {
      const newLayout = generateP1Layout();
      setPuzzleState(prev => ({
        ...prev,
        p1SpawnPoint: newLayout.spawnPoint,
        p1Target: newLayout.target,
        p1Obstacles: newLayout.obstacles,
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

  const handleStartGame = ({ username, playMode }) => {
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
        saveAssessmentResult(completedTelemetry, computedTraits)
          .then(status => {
            setDbSyncStatus(status);
          })
          .catch(err => {
            setDbSyncStatus({ success: false, mode: 'local', error: err.message });
          });
      }, 3000);
    }
  };

  const handleMicroAction = (puzzleId, actionType, details = {}) => {
    if (!telemetry) return;
    logMicroAction(telemetry, puzzleId, actionType, details);
  };

  // Autosolve testing hook for canvas/WebGL test automation
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autosolve') === 'true' && screen === 'playing') {
      const timer = setTimeout(() => {
        if (activePuzzle === 1) {
          handlePuzzleComplete('puzzle1', {
            attempts: 2,
            itemsCount: 3,
            itemTypesUsedCount: 3,
            planningTime: 12000,
            adjustments: 6,
            completed: true
          });
        } else if (activePuzzle === 2) {
          handlePuzzleComplete('puzzle2', {
            correctAnswers: 5,
            totalTrials: 5,
            incorrectAnswers: 0,
            averageResponseTime: 1200,
            maxStreak: 5,
            completed: true
          });
        } else if (activePuzzle === 3) {
          handlePuzzleComplete('puzzle3', {
            prioritization: 'child',
            dialogueChoices: ['empathic', 'analytical'],
            helpFrequency: 3,
            completed: true
          });
        } else if (activePuzzle === 4) {
          handlePuzzleComplete('puzzle4', {
            maxDigitSpan: 6,
            incorrectAttempts: 0,
            totalAttempts: 4
          });
        } else if (activePuzzle === 5) {
          handlePuzzleComplete('puzzle5', {
            accuracy: 1.0,
            incorrectAttempts: 0,
            totalErrors: 0,
            successes: 1,
            completed: true
          });
        }
      }, 2000); // Wait 2 seconds per stage so it's clearly recorded
      return () => clearTimeout(timer);
    }
  }, [screen, activePuzzle, telemetry]);

  const handleRestart = () => {
    setScreen('welcome');
    setTelemetry(null);
    setPsychometrics(null);
    setDbSyncStatus(null);
  };

  return (
    <>
      {screen === 'welcome' && (
        <WelcomeScreen onStart={handleStartGame} />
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
      
      {screen === 'results' && (
        <ResultsDashboard
          telemetry={telemetry}
          psychometrics={psychometrics}
          dbSyncStatus={dbSyncStatus}
          onRestart={handleRestart}
        />
      )}
    </>
  );
}