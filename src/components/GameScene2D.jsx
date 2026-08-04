import React, { useEffect, useRef, useState } from 'react';
import { generateP4Cards, generateP1Layout } from '../App';
import { Shield, Sparkles, User, Activity, Heart, RefreshCw, Zap, Award, HelpCircle } from 'lucide-react';

const CANVAS_COLORS = {
  cyan: '#00e5ff',
  pink: '#ff2a5f',
  green: '#39ff14',
  yellow: '#ffe600',
  purple: '#a855f7',
  blue: '#00a2ff', // Distinct portal blue color
  orange: '#f97316',
  white: '#ffffff',
  slate: '#64748b',
  darkBg: 'rgba(13, 17, 39, 0.85)'
};

const P3_NPCS = [
  {
    id: 'scientist',
    name: 'Dr. Evelyn (Scientist)',
    title: 'Dr. Evelyn (Scientist)',
    role: 'Doctor & Scientist',
    x: -2.4, y: 1.2, z: -2.5,
    color: '#00f2fe',
    type: 'scientist',
    desc: 'Station doctor trapped in Room 1.',
    plea: '“The air machine broke! Dangerous gas is filling my room fast. Save me first so we can fix the oxygen together!”',
    choices: [
      { type: 'analytical', text: '“Can we fix the air machine remotely from my computer?”' },
      { type: 'empathic', text: '“Are you hurt? Stay calm, I am working on saving you.”' },
      { type: 'strategic', text: '“Can you turn off the main gas valve right now?”' },
      { type: 'direct', text: '“Push the red emergency button on your wall to stop the gas!”' }
    ]
  },
  {
    id: 'engineer',
    name: 'Marcus (Engineer)',
    title: 'Marcus (Engineer)',
    role: 'Head Engineer',
    x: 2.5, y: 1.2, z: -1.8,
    color: '#00f2fe',
    type: 'engineer',
    desc: 'Chief engineer trapped near the generator in Room 2.',
    plea: '“The power generator is getting too hot! It could explode in 3 minutes! I need to press the stop button. If you save someone else first, the whole building might explode!”',
    choices: [
      { type: 'analytical', text: '“How much time do we have before the generator overheats?”' },
      { type: 'empathic', text: '“Your safety is important to us. Don\'t panic, we will save you.”' },
      { type: 'strategic', text: '“Can you lock the safety doors to block the fire?”' },
      { type: 'direct', text: '“Pull the big emergency handle to turn off the power now!”' }
    ]
  },
  {
    id: 'child',
    name: 'Leo (Child)',
    title: 'Leo (Child)',
    role: 'Trapped Child',
    x: -0.5, y: 1.2, z: -3.8,
    color: '#00f2fe',
    type: 'child',
    desc: '8-year-old boy trapped under heavy furniture in Room 3.',
    plea: '“*crying* I\'m scared! A heavy cabinet fell down and I can\'t move my leg! Loud alarms are ringing everywhere. Please help me get out!”',
    choices: [
      { type: 'analytical', text: '“Leo, look around your room. Can you see a green door handle?”' },
      { type: 'empathic', text: '“It\'s going to be okay, Leo! I\'m right here. Don\'t worry, I won\'t leave you.”' },
      { type: 'strategic', text: '“Try to crawl inside the small metal shelter under the desk.”' },
      { type: 'direct', text: '“Listen to me, Leo! Take a deep breath and slide your legs out slowly.”' }
    ]
  }
];

const P5_SLOT_POSITIONS = [
  { x: -1.25, y: 1.1, z: -2.2 },
  { x: -0.75, y: 1.1, z: -2.4 },
  { x: -0.25, y: 1.1, z: -2.5 },
  { x: 0.25, y: 1.1, z: -2.5 },
  { x: 0.75, y: 1.1, z: -2.4 },
  { x: 1.25, y: 1.1, z: -2.2 }
];

const PATTERNS = [
  {
    id: 1,
    sequence: [
      { shape: "sphere", color: "#00e5ff", label: "3" },
      { shape: "cone", color: "#39ff14", label: "6" },
      { shape: "cylinder", color: "#ff2a5f", label: "9" },
      { shape: "box", color: "#ffe600", label: "12" },
      { shape: "question", color: "#a855f7", label: "?" }
    ]
  },
  {
    id: 2,
    sequence: [
      { shape: "torus", color: "#39ff14", label: "1", spinSpeed: 20 },
      { shape: "torus", color: "#00e5ff", label: "2", spinSpeed: 40 },
      { shape: "torus", color: "#ff2a5f", label: "3", spinSpeed: 60 },
      { shape: "torus", color: "#ffe600", label: "5", spinSpeed: 80 },
      { shape: "question", color: "#f97316", label: "?", spinSpeed: 0 }
    ]
  },
  {
    id: 3,
    sequence: [
      { shape: "box", color: "#ef4444", label: "2", rotation: "30 0 0" },
      { shape: "cylinder", color: "#3b82f6", label: "6", rotation: "0 30 0" },
      { shape: "torus", color: "#22c55e", label: "18", rotation: "0 0 30" },
      { shape: "box", color: "#f97316", label: "22", rotation: "30 30 0" },
      { shape: "question", color: "#a855f7", label: "?" }
    ]
  },
  {
    id: 4,
    sequence: [
      { shape: "cone", color: "#eab308", label: "1", heightOffset: -0.3 },
      { shape: "torus", color: "#ec4899", label: "4", heightOffset: 0.0 },
      { shape: "sphere", color: "#06b6d4", label: "7", heightOffset: 0.3 },
      { shape: "cylinder", color: "#22c55e", label: "10", heightOffset: 0.6 },
      { shape: "question", color: "#ffe600", label: "?", heightOffset: 0.9 }
    ]
  },
  {
    id: 5,
    sequence: [
      { shape: "sphere", color: "#3b82f6", label: "24", scale: "0.15 0.15 0.15" },
      { shape: "box", color: "#a855f7", label: "22", scale: "0.25 0.25 0.25" },
      { shape: "sphere", color: "#3b82f6", label: "20", scale: "0.4 0.4 0.4" },
      { shape: "box", color: "#a855f7", label: "18", scale: "0.6 0.6 0.6" },
      { shape: "question", color: "#39ff14", label: "?" }
    ]
  }
];

export default function GameScene2D({
  activePuzzle,
  onPuzzleComplete,
  onMicroAction,
  playMode,
  puzzleState,
  setPuzzleState,
  doorStatus
}) {
  const onPuzzleCompleteRef = useRef(onPuzzleComplete);
  const onMicroActionRef = useRef(onMicroAction);
  useEffect(() => {
    onPuzzleCompleteRef.current = onPuzzleComplete;
    onMicroActionRef.current = onMicroAction;
  }, [onPuzzleComplete, onMicroAction]);

  // Phase 5 shuffling states
  const [p5ActiveSwapIndex, setP5ActiveSwapIndex] = useState(0);
  const [p5Swaps, setP5Swaps] = useState([]);
  const [p5SwapCounter, setP5SwapCounter] = useState(0);

  // Phase 3 Story Guide Modal state
  const [showP3StoryGuide, setShowP3StoryGuide] = useState(false);

  const puzzleStateRef = useRef(puzzleState);
  useEffect(() => {
    puzzleStateRef.current = puzzleState;
  }, [puzzleState]);

  // Phase 1 Canvas rendering & dragging references
  const canvasRef = useRef(null);
  const dragRef = useRef(null); // { id, lastX, lastY }

  // Canvas world coordinate helper functions
  // World space: X [-1.5, 1.5], Y [0.0, 2.5]
  // Canvas size: 600 x 400
  const cw = 880;
  const ch = 560;
  const toCanvasX = (x) => ((x - (-1.5)) / 3.0) * (cw - 40) + 20;
  const toCanvasY = (y) => (ch - 20) - (y / 2.5) * (ch - 40);
  const toWorldX = (cx) => ((cx - 20) / (cw - 40)) * 3.0 - 1.5;
  const toWorldY = (cy) => ((ch - 20 - cy) / (ch - 40)) * 2.5;

  // Set up Sandbox Input Handlers (simulators)
  useEffect(() => {
    const handleP1Sandbox = (action, val) => {
      onMicroActionRef.current('puzzle1', `sandbox_${action}`, val || {});
      
      setPuzzleState(prev => {
        let items = [...(prev.p1Items || [])];
        let selectedId = prev.p1SelectedItem;
        let ball = { ...prev.p1Ball };
        let attempts = prev.p1Attempts;
        let firstSimTime = prev.p1FirstSimTime;
        let adjustments = prev.p1AdjustmentsCount;

        if (action === 'add') {
          const type = val.type;
          const newId = `${type}-${Date.now()}`;
          if (type === 'portal') {
            const stamp = Date.now();
            const idOrange = `portal-orange-${stamp}`;
            const idBlue = `portal-blue-${stamp}`;
            const portalOrange = {
              id: idOrange,
              type: 'portal-orange',
              x: -0.35,
              y: 1.25,
              rotation: 0,
              angle: 0,
              omega: 0,
              pairId: stamp
            };
            const portalBlue = {
              id: idBlue,
              type: 'portal-blue',
              x: 0.35,
              y: 1.25,
              rotation: 0,
              angle: 0,
              omega: 0,
              pairId: stamp
            };
            items.push(portalOrange, portalBlue);
            selectedId = idOrange;
          } else {
            const item = {
              id: newId,
              type,
              x: 0.0,
              y: 1.25,
              rotation: type === 'ramp' ? 30 : 0,
              angle: 0,
              omega: 0
            };
            items.push(item);
            selectedId = newId;
          }
          adjustments++;
        }
        else if (action === 'select') {
          selectedId = val.id;
        }
        else if (action === 'drag') {
          const { id, dx, dy } = val;
          items = items.map(item => {
            if (item.id === id) {
              return {
                ...item,
                x: Math.max(-1.3, Math.min(1.3, item.x + dx)),
                y: Math.max(0.2, Math.min(2.3, item.y + dy))
              };
            }
            return item;
          });
        }
        else if (action === 'end_drag') {
          adjustments++;
        }
        else if (action === 'adjust') {
          const { id, field, change } = val;
          items = items.map(item => {
            if (item.id === id) {
              adjustments++;
              if (field === 'rotation') {
                return { ...item, rotation: (item.rotation + change + 360) % 360 };
              }
            }
            return item;
          });
        }
        else if (action === 'delete') {
          const itemToDelete = items.find(item => item.id === val.id);
          if (itemToDelete && (itemToDelete.type === 'portal-orange' || itemToDelete.type === 'portal-blue')) {
            items = items.filter(item => item.pairId !== itemToDelete.pairId);
          } else {
            items = items.filter(item => item.id !== val.id);
          }
          if (selectedId === val.id || (itemToDelete && items.every(it => it.id !== selectedId))) {
            selectedId = null;
          }
          adjustments++;
        }
        else if (action === 'launch') {
          if (!ball.active) {
            attempts++;
            if (firstSimTime === null) {
              firstSimTime = Date.now() - prev.p1StartTime;
            }
            ball = {
              x: prev.p1SpawnPoint.x,
              y: prev.p1SpawnPoint.y,
              vx: 0.8,
              vy: 0.0,
              active: true,
              status: 'simulating',
              lastPortalId: null
            };
          }
        }
        else if (action === 'reset') {
          ball = {
            x: prev.p1SpawnPoint.x,
            y: prev.p1SpawnPoint.y,
            vx: 0,
            vy: 0,
            active: false,
            status: 'idle',
            lastPortalId: null
          };
          items = items.map(item => {
            if (item.type === 'lever') {
              return { ...item, angle: 0, omega: 0 };
            }
            return item;
          });
        }
        else if (action === 'new_layout') {
          const layout = generateP1Layout();
          return {
            ...prev,
            p1SpawnPoint: layout.spawnPoint,
            p1Target: layout.target,
            p1Obstacles: layout.obstacles,
            p1Ball: { x: layout.spawnPoint.x, y: layout.spawnPoint.y, vx: 0, vy: 0, active: false, status: 'idle' },
            p1Items: [],
            p1SelectedItem: null,
            p1BallTrail: [],
            p1Attempts: 0
          };
        }

        return {
          ...prev,
          p1Items: items,
          p1SelectedItem: selectedId,
          p1Ball: ball,
          p1BallTrail: [],
          p1Attempts: attempts,
          p1FirstSimTime: firstSimTime,
          p1AdjustmentsCount: adjustments
        };
      });
    };

    const handleP3Sandbox = (action, val) => {
      if (action === 'inspect') {
        const { id } = val;
        onMicroActionRef.current('puzzle3', 'inspect_npc', { id });
        
        setPuzzleState(prev => {
          const discovered = prev.p3DiscoveredNPCs || [];
          const nextDiscovered = !discovered.includes(id) ? [...discovered, id] : discovered;
          return {
            ...prev,
            p3Status: 'inspecting',
            p3DiscoveredNPCs: nextDiscovered,
            p3SelectedNPC: id
          };
        });
      } else if (action === 'select_choice') {
        const { type } = val;
        onMicroActionRef.current('puzzle3', 'dialogue_choice', { type });
        setPuzzleState(prev => {
          const currentNPC = prev.p3SelectedNPC;
          const discovered = prev.p3DiscoveredNPCs || [];
          const nextDiscovered = currentNPC && !discovered.includes(currentNPC)
            ? [...discovered, currentNPC]
            : discovered;
          return {
            ...prev,
            p3DialogueChoices: [...(prev.p3DialogueChoices || []), type],
            p3DiscoveredNPCs: nextDiscovered,
            p3SelectedNPC: null,
            p3HelpCount: (prev.p3HelpCount || 0) + 1
          };
        });
      }
    };

    const handleP4Sandbox = (action, val) => {
      if (action === 'flip') {
        const cardId = val;
        setPuzzleState(prev => {
          if (prev.p4State !== 'playing') return prev;
          const card = prev.p4Cards.find(c => c.id === cardId);
          if (!card || card.isMatched || card.isFlipped) return prev;
          if (prev.p4SelectedCards.length >= 2) return prev;

          const updatedCards = prev.p4Cards.map(c => c.id === cardId ? { ...c, isFlipped: true } : c);
          const nextSelected = [...prev.p4SelectedCards, cardId];

          onMicroActionRef.current('puzzle4', 'card_flip', { cardId, shape: card.shape });

          if (nextSelected.length === 2) {
            const card1 = prev.p4Cards.find(c => c.id === nextSelected[0]);
            const card2 = card;
            const isMatch = card1.pairId === card2.pairId;
            const nextMoves = prev.p4TotalMoves + 1;

            if (isMatch) {
              onMicroActionRef.current('puzzle4', 'card_match', { card1Id: card1.id, card2Id: card2.id, shape: card.shape });
              const matchedCards = updatedCards.map(c => 
                (c.id === card1.id || c.id === card2.id) ? { ...c, isMatched: true, isFlipped: false } : c
              );
              const nextMatchedCount = prev.p4PairsMatched + 1;
              const nextSpan = Math.min(6, 3 + nextMatchedCount);

              if (nextMatchedCount === 6) {
                return {
                  ...prev,
                  p4Cards: matchedCards,
                  p4SelectedCards: [],
                  p4PairsMatched: nextMatchedCount,
                  p4MaxDigitSpan: 6,
                  p4TotalMoves: nextMoves,
                  p4State: 'success'
                };
              }

              return {
                ...prev,
                p4Cards: matchedCards,
                p4SelectedCards: [],
                p4PairsMatched: nextMatchedCount,
                p4MaxDigitSpan: nextSpan,
                p4TotalMoves: nextMoves,
                p4MismatchesSinceShuffle: 0
              };
            } else {
              onMicroActionRef.current('puzzle4', 'card_mismatch', { card1Id: card1.id, card2Id: card2.id });
              const nextIncorrect = prev.p4IncorrectAttempts + 1;

              setTimeout(() => {
                setPuzzleState(p => {
                  if (p.p4State !== 'playing') return p;
                  const finalCards = p.p4Cards.map(c => 
                    (c.id === card1.id || c.id === card2.id) ? { ...c, isFlipped: false } : c
                  );

                  return {
                    ...p,
                    p4Cards: finalCards,
                    p4SelectedCards: []
                  };
                });
              }, 1200);

              return {
                ...prev,
                p4Cards: updatedCards,
                p4SelectedCards: nextSelected,
                p4IncorrectAttempts: nextIncorrect,
                p4TotalMoves: nextMoves,
                p4MismatchesSinceShuffle: 0
              };
            }
          }

          return {
            ...prev,
            p4Cards: updatedCards,
            p4SelectedCards: nextSelected
          };
        });
      } else if (action === 'reset') {
        setPuzzleState(prev => ({
          ...prev,
          p4Cards: generateP4Cards(),
          p4SelectedCards: [],
          p4State: 'briefing',
          p4MemorizeTimeRemaining: 10,
          p4TimeRemaining: 60,
          p4IncorrectAttempts: 0,
          p4PairsMatched: 0,
          p4TotalMoves: 0,
          p4MaxDigitSpan: 3,
          p4MismatchesSinceShuffle: 0,
          p4ShuffleNotification: false
        }));
      }
    };

    const handleP5Sandbox = (action, val) => {
      if (action === 'select_cone') {
        const coneId = val;
        setPuzzleState(prev => {
          if (prev.p5State !== 'guess') return prev;

          const cones = prev.p5Cones;
          const cone = cones.find(c => c.id === coneId);
          if (!cone) return prev;

          const wasSelected = cone.isSelected;
          const selectedCones = prev.p5SelectedCones;

          let nextSelectedCones;
          if (wasSelected) {
            nextSelectedCones = selectedCones.filter(id => id !== coneId);
          } else {
            if (selectedCones.length >= 1) {
              return prev; // Limit of 1 cone
            }
            nextSelectedCones = [...selectedCones, coneId];
          }

          return {
            ...prev,
            p5SelectedCones: nextSelectedCones,
            p5Cones: cones.map(c => {
              if (c.id === coneId) {
                return { ...c, isSelected: !wasSelected };
              }
              return c;
            })
          };
        });
      }
    };

    setPuzzleState(prev => ({
      ...prev,
      p1InputHandler: handleP1Sandbox,
      p2InputHandler: null,
      p3InputHandler: handleP3Sandbox,
      p4InputHandler: handleP4Sandbox,
      p5InputHandler: handleP5Sandbox,
    }));
  }, [setPuzzleState]);

  // Phase 5 Shuffle Sequence Coordinator
  useEffect(() => {
    if (activePuzzle !== 5) return;

    if (puzzleState.p5State === 'lowering') {
      const timer = setTimeout(() => {
        const swapsCount = 6;
        const generated = [];
        let lastSwapped = [];
        for (let i = 0; i < swapsCount; i++) {
          let a, b;
          do {
            a = Math.floor(Math.random() * 6);
            b = Math.floor(Math.random() * 6);
          } while (a === b || (lastSwapped.includes(a) && lastSwapped.includes(b)));
          generated.push([a, b]);
          lastSwapped = [a, b];
        }

        setP5Swaps(generated);
        setP5ActiveSwapIndex(0);
        setP5SwapCounter(c => c + 1);

        setPuzzleState(prev => ({
          ...prev,
          p5State: 'shuffling',
          p5Cones: prev.p5Cones.map(cone => ({
            ...cone,
            y: 1.1,
            isAnimatingHeight: true,
            isAnimatingSwap: false
          }))
        }));
      }, 1000);

      return () => clearTimeout(timer);
    }

    if (puzzleState.p5State === 'shuffling') {
      if (p5ActiveSwapIndex < p5Swaps.length) {
        const [slotA, slotB] = p5Swaps[p5ActiveSwapIndex];
        const swapSpeed = puzzleState.p5TrialIndex === 1 ? 700 : puzzleState.p5TrialIndex === 2 ? 550 : 400;

        setPuzzleState(prev => {
          const cones = prev.p5Cones;
          const coneA = cones.find(c => c.currentSlotIndex === slotA);
          const coneB = cones.find(c => c.currentSlotIndex === slotB);

          if (!coneA || !coneB) return prev;

          const posA = P5_SLOT_POSITIONS[slotA];
          const posB = P5_SLOT_POSITIONS[slotB];

          return {
            ...prev,
            p5Cones: cones.map(c => {
              if (c.id === coneA.id) {
                return {
                  ...c,
                  isAnimatingHeight: false,
                  isAnimatingSwap: true,
                  animFromX: posA.x,
                  animFromY: 1.1,
                  animFromZ: posA.z,
                  animToX: posB.x,
                  animToY: 1.1,
                  animToZ: posB.z,
                  animDur: swapSpeed,
                  currentSlotIndex: slotB
                };
              }
              if (c.id === coneB.id) {
                return {
                  ...c,
                  isAnimatingHeight: false,
                  isAnimatingSwap: true,
                  animFromX: posB.x,
                  animFromY: 1.1,
                  animFromZ: posB.z,
                  animToX: posA.x,
                  animToY: 1.1,
                  animToZ: posA.z,
                  animDur: swapSpeed,
                  currentSlotIndex: slotA
                };
              }
              return {
                ...c,
                isAnimatingHeight: false,
                isAnimatingSwap: false
              };
            })
          };
        });

        const timer = setTimeout(() => {
          setP5ActiveSwapIndex(idx => idx + 1);
          setP5SwapCounter(c => c + 1);
        }, swapSpeed + 50);

        return () => clearTimeout(timer);
      } else {
        setPuzzleState(prev => ({
          ...prev,
          p5State: 'guess',
          p5Cones: prev.p5Cones.map(c => ({
            ...c,
            isAnimatingSwap: false,
            isAnimatingHeight: false
          }))
        }));
      }
    }

    if (puzzleState.p5State === 'reveal') {
      setPuzzleState(prev => ({
        ...prev,
        p5Cones: prev.p5Cones.map(cone => ({
          ...cone,
          y: 1.5,
          isAnimatingHeight: true,
          isAnimatingSwap: false
        }))
      }));
    }
  }, [activePuzzle, puzzleState.p5State, puzzleState.p5TrialIndex, p5ActiveSwapIndex, p5Swaps, setPuzzleState]);

  // Phase 1 Physics Simulation Loop (running inside 2D Workspace)
  useEffect(() => {
    if (activePuzzle !== 1 || !puzzleState.p1Ball?.active) return;

    let active = true;
    let stepCount = 0;
    let lowMotionCount = 0;
    const gravity = -3.5;
    const dt = 0.016;
    const obstacles = puzzleState.p1Obstacles || [];

    const getObstaclePos = (obs, time) => {
      if (obs.id === 'divider') {
        const osc = Math.sin((time * 2 * Math.PI) / 5000) * 0.4;
        return { x: obs.x, y: obs.y + osc };
      }
      return { x: obs.x, y: obs.y };
    };

    const runStep = () => {
      if (!active) return;

      setPuzzleState(prev => {
        if (!prev.p1Ball?.active) return prev;

        let bx = prev.p1Ball.x;
        let by = prev.p1Ball.y;
        let vx = prev.p1Ball.vx;
        let vy = prev.p1Ball.vy;

        // Apply Antigravity Lift Zone if ball is in x [-0.25, 0.25], y [0.2, 1.6]
        let currentGravity = gravity;
        if (bx >= -0.25 && bx <= 0.25 && by >= 0.2 && by <= 1.6) {
          currentGravity = 3.0; // upward force inside the lift
        }

        vy += currentGravity * dt;
        bx += vx * dt;
        by += vy * dt;

        let items = (prev.p1Items || []).map(item => ({ ...item }));
        const R = 0.06;
        const time = Date.now();

        obstacles.forEach(obs => {
          const pos = getObstaclePos(obs, time);
          const w_half = obs.w / 2;
          const h_half = obs.h / 2;
          const px = Math.max(pos.x - w_half, Math.min(pos.x + w_half, bx));
          const py = Math.max(pos.y - h_half, Math.min(pos.y + h_half, by));
          const dx = bx - px;
          const dy = by - py;
          const d = Math.sqrt(dx*dx + dy*dy);
          if (d <= R && d > 0.0001) {
            const nx = dx / d;
            const ny = dy / d;
            bx = px + nx * R;
            by = py + ny * R;
            const v_dot_n = vx * nx + vy * ny;
            if (v_dot_n < 0) {
              vx = vx - 1.35 * v_dot_n * nx;
              vy = vy - 1.35 * v_dot_n * ny;
            }
          }
        });

        items.forEach(item => {
          if (item.type === 'ramp') {
            const theta = (item.rotation || 0) * Math.PI / 180;
            const w_half = 0.3;
            const h_half = 0.02;

            const rx_rel = bx - item.x;
            const ry_rel = by - item.y;
            const lx = rx_rel * Math.cos(-theta) - ry_rel * Math.sin(-theta);
            const ly = rx_rel * Math.sin(-theta) + ry_rel * Math.cos(-theta);

            const px = Math.max(-w_half, Math.min(w_half, lx));
            const py = Math.max(-h_half, Math.min(h_half, ly));
            const ldx = lx - px;
            const ldy = ly - py;
            const ld = Math.sqrt(ldx*ldx + ldy*ldy);

            if (ld <= R) {
              const lnx = ld > 0.0001 ? ldx / ld : 0;
              const lny = ld > 0.0001 ? ldy / ld : 1;

              const lx_resolved = px + lnx * R;
              const ly_resolved = py + lny * R;

              bx = item.x + lx_resolved * Math.cos(theta) - ly_resolved * Math.sin(theta);
              by = item.y + lx_resolved * Math.sin(theta) + ly_resolved * Math.cos(theta);

              const lvx = vx * Math.cos(-theta) - vy * Math.sin(-theta);
              const lvy = vx * Math.sin(-theta) + vy * Math.cos(-theta);

              const lv_dot_n = lvx * lnx + lvy * lny;
              if (lv_dot_n < 0) {
                const lvx_tangent = lvx - lv_dot_n * lnx;
                const lvx_new = lvx_tangent * 0.94;
                const lvy_new = -lv_dot_n * 0.35;
                
                const lvx_final = lvx_new;
                const lvy_final = lvy_new * lny;
                vx = lvx_final * Math.cos(theta) - lvy_final * Math.sin(theta);
                vy = lvx_final * Math.sin(theta) + lvy_final * Math.cos(theta);
              }
            }
          }
          else if (item.type === 'spring') {
            const theta = (item.rotation || 0) * Math.PI / 180;
            const w_half = 0.15;
            const h_half = 0.04;

            const rx_rel = bx - item.x;
            const ry_rel = by - item.y;
            const lx = rx_rel * Math.cos(-theta) - ry_rel * Math.sin(-theta);
            const ly = rx_rel * Math.sin(-theta) + ry_rel * Math.cos(-theta);

            const px = Math.max(-w_half, Math.min(w_half, lx));
            const py = Math.max(-h_half, Math.min(h_half, ly));
            const ldx = lx - px;
            const ldy = ly - py;
            const ld = Math.sqrt(ldx*ldx + ldy*ldy);

            if (ld <= R) {
              const lnx = ld > 0.0001 ? ldx / ld : 0;
              const lny = ld > 0.0001 ? ldy / ld : 1;

              const lx_resolved = px + lnx * R;
              const ly_resolved = py + lny * R;

              bx = item.x + lx_resolved * Math.cos(theta) - ly_resolved * Math.sin(theta);
              by = item.y + lx_resolved * Math.sin(theta) + ly_resolved * Math.cos(theta);

              const launchSpeed = 3.8; 
              const lvx = 0;
              const lvy = launchSpeed;

              vx = lvx * Math.cos(theta) - lvy * Math.sin(theta);
              vy = lvx * Math.sin(theta) + lvy * Math.cos(theta);
            }
          }
          else if (item.type === 'lever') {
            const angle = item.angle || 0;
            const w_half = 0.35;
            const h_half = 0.02;

            const rx_rel = bx - item.x;
            const ry_rel = by - item.y;
            const lx = rx_rel * Math.cos(-angle) - ry_rel * Math.sin(-angle);
            const ly = rx_rel * Math.sin(-angle) + ry_rel * Math.cos(-angle);

            const px = Math.max(-w_half, Math.min(w_half, lx));
            const py = Math.max(-h_half, Math.min(h_half, ly));
            const ldx = lx - px;
            const ldy = ly - py;
            const ld = Math.sqrt(ldx*ldx + ldy*ldy);

            if (ld <= R) {
              const lnx = ld > 0.0001 ? ldx / ld : 0;
              const lny = ld > 0.0001 ? ldy / ld : 1;

              const lx_resolved = px + lnx * R;
              const ly_resolved = py + lny * R;
              bx = item.x + lx_resolved * Math.cos(angle) - ly_resolved * Math.sin(angle);
              by = item.y + lx_resolved * Math.sin(angle) + ly_resolved * Math.cos(angle);

              const F_grav = 1.8;
              const torque = lx * F_grav;
              let omega = item.omega || 0;
              omega += torque * dt * 10.0;
              omega = Math.max(-6, Math.min(6, omega * 0.94));
              item.angle = Math.max(-Math.PI / 4, Math.min(Math.PI / 4, angle + omega * dt));
              item.omega = omega;

              const v_lever_x = -omega * lx * Math.sin(item.angle);
              const v_lever_y = omega * lx * Math.cos(item.angle);

              const vx_rel = vx - v_lever_x;
              const vy_rel = vy - v_lever_y;

              const nx_g = -Math.sin(item.angle) * lny;
              const ny_g = Math.cos(item.angle) * lny;

              const v_rel_dot_n = vx_rel * nx_g + vy_rel * ny_g;
              if (v_rel_dot_n < 0) {
                const vx_rel_new = vx_rel - 1.25 * v_rel_dot_n * nx_g;
                const vy_rel_new = vy_rel - 1.25 * v_rel_dot_n * ny_g;
                vx = vx_rel_new + v_lever_x;
                vy = vy_rel_new + v_lever_y;
              }
            } else {
              let omega = item.omega || 0;
              omega -= (item.angle || 0) * dt * 5.0;
              omega *= 0.88;
              item.angle = (item.angle || 0) + omega * dt;
              item.omega = omega;
            }
          }
        });

        // Portals collision & cooldown
        let lastPortalId = prev.p1Ball.lastPortalId || null;
        if (lastPortalId) {
          const lastPortal = items.find(it => it.id === lastPortalId);
          if (lastPortal) {
            const dist = Math.sqrt((bx - lastPortal.x)**2 + (by - lastPortal.y)**2);
            if (dist > 0.15) {
              lastPortalId = null;
            }
          } else {
            lastPortalId = null;
          }
        }

        if (!lastPortalId) {
          for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.type === 'portal-orange' || item.type === 'portal-blue') {
              const dist = Math.sqrt((bx - item.x)**2 + (by - item.y)**2);
              if (dist < 0.08) {
                const pair = items.find(it => it.pairId === item.pairId && it.id !== item.id);
                if (pair) {
                  bx = pair.x;
                  by = pair.y;
                  lastPortalId = pair.id;
                  break;
                }
              }
            }
          }
        }

        // Maintain ball trail
        let nextTrail = [...(prev.p1BallTrail || [])];
        nextTrail.push({ x: bx, y: by });
        if (nextTrail.length > 8) {
          nextTrail.shift();
        }

        const targetDist = Math.sqrt((bx - prev.p1Target.x)**2 + (by - prev.p1Target.y)**2);
        if (targetDist <= prev.p1Target.radius) {
          active = false;
          setTimeout(() => {
            onPuzzleCompleteRef.current('puzzle1', {
              attempts: prev.p1Attempts,
              itemsCount: prev.p1Items.length,
              itemTypesUsedCount: new Set(prev.p1Items.map(it => it.type)).size,
              planningTime: prev.p1FirstSimTime || (Date.now() - prev.p1StartTime),
              adjustments: prev.p1AdjustmentsCount,
              completed: true
            });
          }, 300);

          return {
            ...prev,
            p1Ball: { x: bx, y: by, vx: 0, vy: 0, active: false, status: 'success', lastPortalId: null },
            p1BallTrail: [],
            p1Items: items
          };
        }

        stepCount++;
        const currentSpeed = Math.hypot(vx, vy);
        if (currentSpeed < 0.04) {
          lowMotionCount++;
        } else {
          lowMotionCount = 0;
        }

        if (by < 0.1 || bx < -1.5 || bx > 1.5 || stepCount > 500 || lowMotionCount > 45) {
          active = false;
          return {
            ...prev,
            p1Ball: { x: bx, y: by, vx: 0, vy: 0, active: false, status: 'failed', lastPortalId: null },
            p1BallTrail: [],
            p1Items: items
          };
        }

        return {
          ...prev,
          p1Ball: { ...prev.p1Ball, x: bx, y: by, vx: vx, vy: vy, lastPortalId: lastPortalId },
          p1BallTrail: nextTrail,
          p1Items: items
        };
      });

      if (active) {
        requestAnimationFrame(runStep);
      }
    };

    requestAnimationFrame(runStep);

    return () => {
      active = false;
    };
  }, [activePuzzle, puzzleState.p1Ball?.active]);

  // Phase 1 Canvas Paint loop
  useEffect(() => {
    if (activePuzzle !== 1) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let active = true;

    const draw = () => {
      if (!active) return;
      ctx.clearRect(0, 0, cw, ch);

      // 1. Draw Grid lines
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x < cw; x += 25) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, ch);
        ctx.stroke();
      }
      for (let y = 0; y < ch; y += 25) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(cw, y);
        ctx.stroke();
      }

      // 2. Draw Antigravity Lift Zone
      const liftL = toCanvasX(-0.25);
      const liftR = toCanvasX(0.25);
      const liftT = toCanvasY(1.6);
      const liftB = toCanvasY(0.2);
      
      const grad = ctx.createLinearGradient(0, liftB, 0, liftT);
      grad.addColorStop(0, 'rgba(157, 78, 221, 0.03)');
      grad.addColorStop(1, 'rgba(157, 78, 221, 0.15)');
      ctx.fillStyle = grad;
      ctx.fillRect(liftL, liftT, liftR - liftL, liftB - liftT);

      ctx.strokeStyle = 'rgba(157, 78, 221, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(liftL, liftT, liftR - liftL, liftB - liftT);
      ctx.setLineDash([]);

      // Lift zone rising particles
      ctx.fillStyle = 'rgba(157, 78, 221, 0.5)';
      for (let i = 0; i < 5; i++) {
        const pX = liftL + 5 + ((Date.now() / 15 + i * 40) % (liftR - liftL - 10));
        const pY = liftB - ((Date.now() / 8 + i * 60) % (liftB - liftT));
        ctx.beginPath();
        ctx.arc(pX, pY, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Draw Static Obstacles
      const obsList = puzzleState.p1Obstacles || [];
      const time = Date.now();
      obsList.forEach(obs => {
        let obsY = obs.y;
        if (obs.id === 'divider') {
          const osc = Math.sin((time * 2 * Math.PI) / 5000) * 0.4;
          obsY += osc;
        }

        const oL = toCanvasX(obs.x - obs.w / 2);
        const oR = toCanvasX(obs.x + obs.w / 2);
        const oT = toCanvasY(obs.y + obs.h / 2 + (obsY - obs.y));
        const oB = toCanvasY(obs.y - obs.h / 2 + (obsY - obs.y));

        ctx.fillStyle = obs.id === 'divider' ? 'rgba(255, 42, 95, 0.7)' : 'rgba(13, 17, 39, 0.85)';
        ctx.strokeStyle = obs.id === 'divider' ? CANVAS_COLORS.pink : CANVAS_COLORS.pink;
        ctx.lineWidth = 2;
        ctx.fillRect(oL, oT, oR - oL, oB - oT);
        ctx.strokeRect(oL, oT, oR - oL, oB - oT);
      });

      // 4. Draw Spawn Portal
      const spawnX = toCanvasX(puzzleState.p1SpawnPoint.x);
      const spawnY = toCanvasY(puzzleState.p1SpawnPoint.y);
      ctx.beginPath();
      ctx.arc(spawnX, spawnY, 15, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 229, 255, 0.15)';
      ctx.fill();
      ctx.strokeStyle = CANVAS_COLORS.cyan;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = '8px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SPAWN', spawnX, spawnY);

      // 5. Draw Target Portal
      const targetX = toCanvasX(puzzleState.p1Target.x);
      const targetY = toCanvasY(puzzleState.p1Target.y);
      const targetR = 15;
      const isSuccess = puzzleState.p1Ball.status === 'success';

      ctx.beginPath();
      ctx.arc(targetX, targetY, targetR + Math.sin(Date.now() / 150) * 2, 0, Math.PI * 2);
      ctx.fillStyle = isSuccess ? 'rgba(57, 255, 20, 0.2)' : 'rgba(255, 42, 95, 0.15)';
      ctx.fill();
      ctx.strokeStyle = isSuccess ? CANVAS_COLORS.green : CANVAS_COLORS.pink;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = '8px monospace';
      ctx.fillText('TARGET', targetX, targetY);

      // 6. Draw Placed Sandbox Items
      const items = puzzleState.p1Items || [];
      items.forEach(item => {
        const isSelected = puzzleState.p1SelectedItem === item.id;
        const color = isSelected ? CANVAS_COLORS.pink : 
                      item.type === 'ramp' ? CANVAS_COLORS.cyan : 
                      item.type === 'spring' ? CANVAS_COLORS.green : 
                      item.type === 'lever' ? CANVAS_COLORS.yellow :
                      item.type === 'portal-orange' ? CANVAS_COLORS.orange :
                      CANVAS_COLORS.blue; // portal-blue

        ctx.save();
        ctx.translate(toCanvasX(item.x), toCanvasY(item.y));

        if (item.type === 'ramp') {
          ctx.rotate((-item.rotation * Math.PI) / 180);
          
          // Ramp dimensions in world: w_half = 0.3, h_half = 0.02
          const w = 0.6 * (cw - 40) / 3.0;
          const h = 0.04 * (ch - 40) / 2.5;
          
          // 1. Draw solid plate with neon glow
          ctx.fillStyle = isSelected ? 'rgba(255, 42, 95, 0.25)' : 'rgba(0, 229, 255, 0.15)';
          ctx.fillRect(-w/2, -h/2, w, h);
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.strokeRect(-w/2, -h/2, w, h);
          
          // 2. Truss/Girder Support Structure below the ramp plate
          ctx.strokeStyle = isSelected ? 'rgba(255, 42, 95, 0.4)' : 'rgba(0, 229, 255, 0.4)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          const supportOffset = 12; // struts extend 12px below the deck
          ctx.moveTo(-w/2 + 5, -h/2 + supportOffset);
          ctx.lineTo(w/2 - 5, -h/2 + supportOffset);
          
          const segments = 4;
          for (let i = 0; i <= segments; i++) {
            const x = -w/2 + (i / segments) * w;
            ctx.moveTo(x, -h/2);
            ctx.lineTo(x, -h/2 + supportOffset);
            if (i < segments) {
              ctx.moveTo(x, -h/2);
              ctx.lineTo(x + w / segments, -h/2 + supportOffset);
            }
          }
          ctx.stroke();
        } 
        else if (item.type === 'spring') {
          ctx.rotate((-item.rotation * Math.PI) / 180);
          
          const w = 0.3 * (cw - 40) / 3.0;
          const h = 0.08 * (ch - 40) / 2.5;
          
          // 1. Draw Base Plate (at the bottom, which is positive Y in canvas coordinates)
          ctx.fillStyle = '#475569';
          ctx.fillRect(-w/2, h/2 - 4, w, 4);
          
          // 2. Draw Piston Cap (at the top, negative Y in canvas coordinates)
          ctx.fillStyle = color;
          ctx.fillRect(-w/2 - 2, -h/2, w + 4, 6);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(-w/2 - 2, -h/2, w + 4, 6);
          
          // 3. Draw Spring Coil lines
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          const startY = h/2 - 4;
          const endY = -h/2 + 6;
          const coilHeight = startY - endY;
          ctx.moveTo(0, startY);
          const coilsCount = 5;
          for (let i = 0; i <= coilsCount; i++) {
            const pct = i / coilsCount;
            const cy = startY - pct * coilHeight;
            const cx = (i % 2 === 0 ? -1 : 1) * (w / 3.5);
            ctx.lineTo(cx, cy);
          }
          ctx.stroke();
        } 
        else if (item.type === 'lever') {
          const w = 0.7 * (cw - 40) / 3.0;
          const h = 0.04 * (ch - 40) / 2.5;

          // 1. Triangle pivot stand (drawn BEFORE rotation so it stands vertical)
          ctx.fillStyle = 'rgba(100, 116, 139, 0.65)';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-12, 25);
          ctx.lineTo(12, 25);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Pivot base pin
          ctx.fillStyle = '#94a3b8';
          ctx.beginPath();
          ctx.arc(0, 0, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fff';
          ctx.stroke();

          // 2. Seesaw plank (drawn AFTER rotation)
          ctx.rotate(-(item.angle || 0));
          ctx.fillStyle = isSelected ? 'rgba(255, 42, 95, 0.3)' : 'rgba(255, 230, 0, 0.15)';
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.fillRect(-w/2, -h/2, w, h);
          ctx.strokeRect(-w/2, -h/2, w, h);

          // Balancers on left/right ends
          ctx.fillStyle = color;
          ctx.fillRect(-w/2, -h/2 - 2, 8, h + 4);
          ctx.fillRect(w/2 - 8, -h/2 - 2, 8, h + 4);
        }
        else if (item.type === 'portal-orange' || item.type === 'portal-blue') {
          // Swirling space vortex portals
          ctx.fillStyle = 'rgba(12, 15, 36, 0.9)';
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(0, 0, 12, 18, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          const time = Date.now();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;

          // Inner rotating ellipse 1
          ctx.save();
          ctx.rotate(time / 200);
          ctx.beginPath();
          ctx.ellipse(0, 0, 7, 13, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // Inner rotating ellipse 2 (opposite direction)
          ctx.save();
          ctx.rotate(-time / 140);
          ctx.beginPath();
          ctx.ellipse(0, 0, 3, 7, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = color;
          ctx.font = 'bold 7px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(item.type === 'portal-orange' ? 'PORT A' : 'PORT B', 0, 28);
        }

        ctx.restore();
      });

      // 7. Draw Ball Trail
      const trail = puzzleState.p1BallTrail || [];
      trail.forEach((pos, idx) => {
        const radius = 4 * ((idx + 1) / trail.length);
        const opacity = (idx + 1) / trail.length;
        ctx.fillStyle = `rgba(255, 42, 95, ${opacity * 0.5})`;
        ctx.beginPath();
        ctx.arc(toCanvasX(pos.x), toCanvasY(pos.y), radius, 0, Math.PI * 2);
        ctx.fill();
      });

      // 8. Draw Ball
      if (puzzleState.p1Ball.active || puzzleState.p1Ball.status === 'idle' || puzzleState.p1Ball.status === 'failed') {
        ctx.fillStyle = CANVAS_COLORS.pink;
        ctx.shadowColor = CANVAS_COLORS.pink;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(toCanvasX(puzzleState.p1Ball.x), toCanvasY(puzzleState.p1Ball.y), 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0; // reset
      }

      requestAnimationFrame(draw);
    };

    draw();

    return () => {
      active = false;
    };
  }, [activePuzzle, puzzleState.p1Items, puzzleState.p1SelectedItem, puzzleState.p1Ball, puzzleState.p1BallTrail]);

  // Handle clicking items in the 2D canvas workspace
  const handleCanvasMouseDown = (e) => {
    if (activePuzzle !== 1 || puzzleState.p1Ball.active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    const wx = toWorldX(cx);
    const wy = toWorldY(cy);

    // Find if clicked near an item
    const items = puzzleState.p1Items || [];
    let clickedItem = null;
    let minDist = 0.22; // threshold distance in world coordinates

    items.forEach(item => {
      const dist = Math.hypot(wx - item.x, wy - item.y);
      if (dist < minDist) {
        minDist = dist;
        clickedItem = item;
      }
    });

    if (clickedItem) {
      if (puzzleState.p1SelectedItem !== clickedItem.id) {
        puzzleState.p1InputHandler('select', { id: clickedItem.id });
      }
      dragRef.current = {
        id: clickedItem.id,
        lastX: wx,
        lastY: wy
      };
    } else {
      // Clicked empty space: deselect
      if (puzzleState.p1SelectedItem) {
        puzzleState.p1InputHandler('select', { id: null });
      }
    }
  };

  const handleCanvasMouseMove = (e) => {
    if (!dragRef.current || activePuzzle !== 1 || puzzleState.p1Ball.active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    const wx = toWorldX(cx);
    const wy = toWorldY(cy);

    const dx = wx - dragRef.current.lastX;
    const dy = wy - dragRef.current.lastY;

    if (Math.abs(dx) > 0.008 || Math.abs(dy) > 0.008) {
      puzzleState.p1InputHandler('drag', { id: dragRef.current.id, dx, dy });
      dragRef.current.lastX = wx;
      dragRef.current.lastY = wy;
      dragRef.current.hasDragged = true;
    }
  };

  const handleCanvasMouseUp = () => {
    if (dragRef.current && dragRef.current.hasDragged) {
      puzzleState.p1InputHandler('end_drag');
    }
    dragRef.current = null;
  };

  // Keyboard shortcut to delete or rotate items
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (activePuzzle !== 1 || puzzleStateRef.current.p1Ball?.active) return;
      const selectedId = puzzleStateRef.current.p1SelectedItem;
      if (!selectedId) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        puzzleStateRef.current.p1InputHandler('delete', { id: selectedId });
      }
      else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        // Rotate 15 degrees clockwise
        puzzleStateRef.current.p1InputHandler('adjust', { id: selectedId, field: 'rotation', change: 15 });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activePuzzle]);

  // Shapes mappings for Phase 2 icons
  const renderShapeIcon = (shape, color, scale = '1', spinSpeed = 0) => {
    const size = 64;
    const isQuestion = shape === 'question';
    const style = {
      width: '100%',
      height: '100%',
      
      transform: `scale(${scale})`,
      animation: spinSpeed > 0 ? `spin ${60 / spinSpeed}s linear infinite` : undefined
    };

    if (shape === 'sphere') {
      return (
        <svg viewBox="0 0 64 64" style={style}>
          <defs>
            <radialGradient id="sphereGrad" cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.8"/>
              <stop offset="40%" stopColor="#ffffff"/>
              <stop offset="100%" stopColor="#000"/>
            </radialGradient>
          </defs>
          <circle cx="32" cy="32" r="26" fill="none" stroke={color} strokeWidth="3" />
        </svg>
      );
    }
    if (shape === 'cone') {
      return (
        <svg viewBox="0 0 64 64" style={style}>
          <defs>
            <linearGradient id="coneGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.4"/>
              <stop offset="50%" stopColor="#ffffff"/>
              <stop offset="100%" stopColor="#0a0a0a"/>
            </linearGradient>
          </defs>
          <polygon points="32,6 58,56 6,56" fill="none" stroke={color} strokeWidth="3.2" />
        </svg>
      );
    }
    if (shape === 'cylinder') {
      return (
        <svg viewBox="0 0 64 64" style={style}>
          <defs>
            <linearGradient id="cylGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#ffffff"/>
              <stop offset="25%" stopColor="#fff" stopOpacity="0.4"/>
              <stop offset="70%" stopColor="#ffffff"/>
              <stop offset="100%" stopColor="#000"/>
            </linearGradient>
          </defs>
          <path d="M16,14 C16,8 48,8 48,14 L48,50 C48,56 16,56 16,50 Z" fill="none" stroke={color} strokeWidth="3.2"/>
          <ellipse cx="32" cy="14" rx="16" ry="6" fill="none" stroke={color} strokeWidth="1.5" opacity="0.6"/>
        </svg>
      );
    }
    if (shape === 'box') {
      return (
        <svg viewBox="0 0 64 64" style={style}>
          <defs>
            <linearGradient id="boxGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.4"/>
              <stop offset="50%" stopColor="#ffffff"/>
              <stop offset="100%" stopColor="#101010"/>
            </linearGradient>
          </defs>
          <rect x="10" y="10" width="44" height="44" rx="4" fill="none" stroke={color} strokeWidth="3.2" />
        </svg>
      );
    }
    if (shape === 'torus') {
      return (
        <svg viewBox="0 0 64 64" style={style}>
          <circle cx="32" cy="32" r="22" fill="none" stroke={color} strokeWidth="11" />
          <circle cx="32" cy="32" r="22" fill="none" stroke={color} strokeOpacity="0.3" strokeWidth="3" />
        </svg>
      );
    }
    if (isQuestion) {
      return (
        <div style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '2.5rem',
          fontWeight: '900',
          color: color,
          textShadow: `0 0 10px ${color}`,
          animation: 'pulseGlow 1s infinite alternate'
        }}>
          ?
        </div>
      );
    }
    return null;
  };

  const getP5ConeLeft = (slotIndex) => {
    // Width of container is 100%, 6 slots spaced out
    return `${10 + slotIndex * 14}%`;
  };

  const currentTrial = PATTERNS[puzzleState.p2CurrentTrialIndex] || PATTERNS[0];

  return (
    <div style={{
      position: 'relative',
      width: '100%',
      height: '100%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '40px',
      background: 'transparent',
      overflow: 'hidden'
    }}>
      {/* Premium subtle blueprint grid lines */}
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        backgroundImage: 'linear-gradient(rgba(255, 255, 255, 0.008) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.008) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
        zIndex: 0,
        pointerEvents: 'none'
      }}></div>

      {/* ======================================================== */}
      {/* PUZZLE 1: PHYSICS SANDBOX CHALLENGE */}
      {/* ======================================================== */}
      {activePuzzle === 1 && (
        <div style={{ zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '15px' }}>

          
          <div style={{
            position: 'relative',
            width: `${cw}px`,
            height: `${ch}px`,
            border: '1px solid #27272a',
            borderRadius: '12px',
            background: '#18181b',
            overflow: 'hidden',
            cursor: puzzleState.p1Ball.active ? 'not-allowed' : 'default'
          }}>
            <div className="scanline-overlay"></div>
            <canvas
              ref={canvasRef}
              width={cw}
              height={ch}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={handleCanvasMouseUp}
              style={{ display: 'block', width: '100%', height: '100%' }}
            />
          </div>

          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', gap: '15px' }}>
            <span>🖱️ Click to select</span>
            <span>🖐️ Drag to move</span>
            <span>⌨️ [R] to rotate</span>
            <span>⌨️ [Backspace] to delete</span>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PUZZLE 2: PATTERN PREDICTION PUZZLE */}
      {/* ======================================================== */}
      {activePuzzle === 2 && (
        <div style={{ zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '30px', width: '100%', maxWidth: '980px' }}>


          {/* Sequence Carousel */}
          <div style={{
            display: 'flex',
            gap: '28px',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            background: '#18181b',
            border: '1px solid #27272a',
            padding: '40px 30px',
            borderRadius: '16px',
            boxShadow: '0 0 15px rgba(0,0,0,0.3)',
            position: 'relative'
          }}>
            <div className="scanline-overlay"></div>
            {currentTrial.sequence.map((item, idx) => {
              const parsedScale = item.scale ? parseFloat(item.scale.split(' ')[0]) : null;
              const scale = parsedScale !== null ? (0.4 + parsedScale * 1.25) : 1.0;
              const isQuestion = item.shape === 'question';
              return (
                <div key={idx} style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '12px',
                  flex: 1,
                  minWidth: '90px',
                  maxWidth: '130px'
                }}>
                  {/* Step ID */}
                  <span style={{ fontSize: '0.65rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                    STEP 0{idx + 1}
                  </span>

                  {/* Shape Card Container */}
                  <div style={{
                    width: '100%',
                    height: '140px',
                    borderRadius: '10px',
                    background: '#09090b',
                    border: '1px solid #27272a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '12px',
                    overflow: 'hidden',
                    position: 'relative',
                    transition: 'var(--transition-smooth)',
                    boxShadow: isQuestion ? '0 0 15px rgba(168, 85, 247, 0.2)' : 'none'
                  }}>
                    {renderShapeIcon(item.shape, item.color, scale, item.spinSpeed)}
                  </div>

                  {/* Node Label */}
                  <div style={{
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    color: isQuestion ? 'var(--neon-purple)' : '#fff',
                    fontFamily: 'monospace'
                  }}>
                    {item.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PUZZLE 3: SURVIVOR RESCUE DIALOGUE & NODE CONNECTION */}
      {/* ======================================================== */}
      {activePuzzle === 3 && (
        <div style={{ zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', width: '100%', maxWidth: '980px' }}>
          
          {/* Rescue Status Header */}
          <div style={{
            display: 'flex',
            justify: 'space-between',
            alignItems: 'center',
            width: '100%',
            background: 'rgba(24, 24, 27, 0.9)',
            border: '1px solid #27272a',
            borderRadius: '8px',
            padding: '10px 18px',
            fontFamily: 'sans-serif'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--accent-cyan)' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--accent-cyan)', boxShadow: '0 0 8px var(--accent-cyan)' }}></span>
              <strong>COMMS LINK STATUS:</strong> {(puzzleState.p3DiscoveredNPCs || []).length} / 3 Survivors Contacted
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button
                onClick={() => setShowP3StoryGuide(!showP3StoryGuide)}
                className="cyber-button outline-hover-cyan"
                style={{ padding: '6px 12px', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <span>📖</span> {showP3StoryGuide ? 'CLOSE STORIES' : 'READ SURVIVOR STORIES'}
              </button>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                {(puzzleState.p3DiscoveredNPCs || []).length >= 3 
                  ? '✅ All 3 people contacted! Choose who to rescue first below.' 
                  : '👈 Click on any card below to talk with them'}
              </span>
            </div>
          </div>

          {/* Story Guide & Character Background Dossier Modal */}
          {showP3StoryGuide && (
            <div style={{
              width: '100%',
              background: 'rgba(9, 9, 11, 0.95)',
              border: '1px solid var(--accent-cyan)',
              boxShadow: '0 0 25px rgba(6, 182, 212, 0.25)',
              borderRadius: '10px',
              padding: '18px',
              textAlign: 'left',
              animation: 'fadeIn 0.2s ease-out'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #27272a', paddingBottom: '8px', marginBottom: '12px' }}>
                <strong style={{ fontSize: '0.95rem', color: 'var(--accent-cyan)', fontFamily: 'var(--font-title)' }}>
                  📖 EMERGENCY MISSION BRIEFING
                </strong>
                <span style={{ fontSize: '0.68rem', color: 'var(--accent-red)', fontWeight: 'bold' }}>⚠️ URGENT RESCUE</span>
              </div>
              <p style={{ fontSize: '0.8rem', color: '#e2e8f0', lineHeight: '1.5', marginBottom: '14px' }}>
                An explosion broke the doors in Sector 7. Three people are trapped inside separate rooms. The building is falling apart fast. You only have <strong>1 rescue team ready</strong>. Click on each person to talk to them, then decide who to save first.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                {P3_NPCS.map(npc => (
                  <div key={npc.id} style={{ background: '#18181b', border: `1px solid ${npc.color}`, borderRadius: '8px', padding: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <strong style={{ fontSize: '0.8rem', color: npc.color }}>{npc.title}</strong>
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--accent-cyan)', fontWeight: 600, marginBottom: '6px' }}>Role: {npc.role}</div>
                    <div style={{ fontSize: '0.74rem', color: '#cbd5e1', fontStyle: 'italic', background: 'rgba(0,0,0,0.5)', padding: '8px', borderRadius: '6px', lineHeight: '1.4' }}>
                      {npc.plea}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Survivor Cards Grid */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '20px',
            width: '100%',
            position: 'relative'
          }}>
            {P3_NPCS.map(npc => {
              const discovered = (puzzleState.p3DiscoveredNPCs || []).includes(npc.id);
              const isSelected = puzzleState.p3SelectedNPC === npc.id;
              const npcAvatar = npc.type === 'scientist' ? '/scientist.png' : npc.type === 'engineer' ? '/engineer.png' : '/child.png';

              const triggerInspect = (e) => {
                if (e) e.stopPropagation();
                onMicroActionRef.current('puzzle3', 'inspect_npc', { id: npc.id });
                setPuzzleState(prev => {
                  const discovered = prev.p3DiscoveredNPCs || [];
                  const nextDiscovered = !discovered.includes(npc.id) ? [...discovered, npc.id] : discovered;
                  return {
                    ...prev,
                    p3Status: 'inspecting',
                    p3DiscoveredNPCs: nextDiscovered,
                    p3SelectedNPC: npc.id
                  };
                });
                if (puzzleState.p3InputHandler) {
                  puzzleState.p3InputHandler('inspect', { id: npc.id });
                }
              };

              return (
                <div
                  key={npc.id}
                  onClick={triggerInspect}
                  className="glass-panel matte-card"
                  style={{
                    background: isSelected ? 'rgba(6, 182, 212, 0.08)' : '#18181b',
                    border: '1px solid',
                    borderColor: isSelected ? 'var(--accent-cyan)' : discovered ? 'rgba(16, 185, 129, 0.4)' : '#27272a',
                    borderRadius: '10px',
                    padding: '24px 20px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    position: 'relative',
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '12px',
                    pointerEvents: 'auto',
                    boxShadow: isSelected 
                      ? '0 0 20px rgba(6, 182, 212, 0.3)' 
                      : discovered 
                        ? '0 0 12px rgba(16, 185, 129, 0.15)' 
                        : '0 4px 12px rgba(0,0,0,0.15)',
                    transform: isSelected ? 'translateY(-4px)' : 'none'
                  }}
                >
                  {/* Status Badge */}
                  <span style={{
                    position: 'absolute',
                    top: '12px',
                    right: '12px',
                    fontSize: '0.6rem',
                    padding: '3px 8px',
                    borderRadius: '4px',
                    border: `1px solid ${isSelected ? 'var(--accent-cyan)' : discovered ? '#10b981' : '#6b7280'}`,
                    color: isSelected ? 'var(--accent-cyan)' : discovered ? '#10b981' : '#94a3b8',
                    background: 'rgba(0,0,0,0.4)',
                    fontWeight: 'bold',
                    textTransform: 'uppercase',
                    boxShadow: isSelected ? '0 0 8px var(--accent-cyan)' : 'none'
                  }}>
                    {isSelected ? '⚡ ACTIVE LINK' : discovered ? '✅ CONNECTED' : '🔌 DISCONNECTED'}
                  </span>

                  {/* Character Avatar */}
                  <div style={{
                    width: '84px',
                    height: '84px',
                    borderRadius: '50%',
                    border: isSelected 
                      ? '2px solid var(--accent-cyan)' 
                      : discovered 
                        ? '2px solid #10b981' 
                        : '1px solid #27272a',
                    padding: '3px',
                    background: 'rgba(6, 7, 19, 0.8)',
                    transition: 'border-color 0.3s ease',
                    boxShadow: isSelected ? '0 0 15px rgba(6, 182, 212, 0.4)' : 'none'
                  }}>
                    <img src={npcAvatar} alt={npc.name} style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                  </div>

                  <div>
                    <h4 style={{ fontSize: '0.92rem', fontWeight: 'bold', color: '#fff', marginBottom: '2px', fontFamily: 'var(--font-title)' }}>
                      {npc.name}
                    </h4>
                    <span style={{ fontSize: '0.62rem', color: 'var(--accent-cyan)', fontWeight: 600, display: 'block', textTransform: 'uppercase' }}>
                      {npc.role}
                    </span>
                  </div>

                  {/* ECG Heartbeat Animation */}
                  <div style={{ width: '100%', height: '26px', margin: '2px 0' }}>
                    <svg viewBox="0 0 100 30" width="100%" height="100%">
                      <path
                        d="M0,15 L35,15 L40,5 L45,25 L50,15 L55,15 L58,10 L61,20 L64,15 L100,15"
                        fill="none"
                        stroke={isSelected ? 'var(--accent-cyan)' : discovered ? '#10b981' : '#4b5563'}
                        strokeWidth="2"
                        style={{
                          opacity: discovered || isSelected ? 1.0 : 0.4,
                          transition: 'stroke 0.3s ease, opacity 0.3s ease'
                        }}
                      />
                    </svg>
                  </div>

                  {/* Distress Plea Box when selected or discovered */}
                  {(isSelected || discovered) && (
                    <div style={{
                      background: 'rgba(0,0,0,0.5)',
                      borderLeft: `3px solid ${isSelected ? 'var(--accent-cyan)' : '#10b981'}`,
                      padding: '8px 10px',
                      borderRadius: '6px',
                      fontSize: '0.72rem',
                      fontStyle: 'italic',
                      color: '#e2e8f0',
                      lineHeight: '1.4',
                      textAlign: 'left',
                      width: '100%'
                    }}>
                      {npc.plea}
                    </div>
                  )}

                  <button
                    onClick={triggerInspect}
                    className="cyber-button"
                    style={{
                      marginTop: '4px',
                      padding: '8px 12px',
                      fontSize: '0.7rem',
                      width: '100%',
                      borderColor: isSelected ? 'var(--accent-cyan)' : discovered ? '#10b981' : 'var(--border-color)',
                      color: isSelected ? '#fff' : discovered ? '#10b981' : 'var(--accent-cyan)',
                      background: isSelected ? 'rgba(6, 182, 212, 0.2)' : discovered ? 'rgba(16, 185, 129, 0.1)' : 'rgba(6, 182, 212, 0.05)',
                      fontWeight: 700
                    }}
                  >
                    {isSelected ? '⚡ TALKING ON COMMS' : discovered ? '✅ CONTACT ESTABLISHED' : '💬 TALK TO SURVIVOR'}
                  </button>

                  {/* Inline Comms Dialogue Options */}
                  {isSelected && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', marginTop: '8px', animation: 'fadeIn 0.2s ease-out' }}>
                      <span style={{ fontSize: '0.66rem', color: 'var(--accent-cyan)', fontWeight: 'bold', textTransform: 'uppercase', textAlign: 'left' }}>
                        💬 CHOOSE WHAT TO SAY:
                      </span>
                      {npc.choices.map((c, i) => (
                        <button
                          key={i}
                          onClick={(e) => {
                            e.stopPropagation();
                            onMicroActionRef.current('puzzle3', 'dialogue_choice', { type: c.type });
                            setPuzzleState(prev => {
                              const currentNPC = prev.p3SelectedNPC;
                              const discovered = prev.p3DiscoveredNPCs || [];
                              const nextDiscovered = currentNPC && !discovered.includes(currentNPC)
                                ? [...discovered, currentNPC]
                                : discovered;
                              return {
                                ...prev,
                                p3DialogueChoices: [...(prev.p3DialogueChoices || []), c.type],
                                p3DiscoveredNPCs: nextDiscovered,
                                p3SelectedNPC: null,
                                p3HelpCount: (prev.p3HelpCount || 0) + 1
                              };
                            });
                            if (puzzleState.p3InputHandler) {
                              puzzleState.p3InputHandler('select_choice', { type: c.type });
                            }
                          }}
                          className="cyber-button outline-hover-cyan"
                          style={{
                            padding: '8px 10px',
                            fontSize: '0.68rem',
                            textAlign: 'left',
                            justify: 'flex-start',
                            lineHeight: '1.35',
                            borderColor: 'rgba(6, 182, 212, 0.3)'
                          }}
                        >
                          &gt; {c.text}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PUZZLE 4: HOLOGRAPHIC MEMORY CARD GRID GAME */}
      {/* ======================================================== */}
      {activePuzzle === 4 && (
        <div style={{ zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', width: '100%', maxWidth: '780px' }}>
          
          {/* Header Progress & Status Banner */}
          <div className="matte-card" style={{
            width: '100%',
            maxWidth: '720px',
            padding: '14px 20px',
            background: 'rgba(24, 24, 27, 0.95)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            display: 'flex',
            justify: 'space-between',
            alignItems: 'center',
            boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
            backdropFilter: 'blur(8px)'
          }}>
            {puzzleState.p4State === 'memorizing' ? (
              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', color: 'var(--neon-yellow)', fontWeight: 700, letterSpacing: '0.5px' }}>
                    🧠 MEMORIZE CARD LOCATIONS & CARD NUMBERS (#01 - #12)
                  </span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--neon-yellow)', fontWeight: 900, fontFamily: 'monospace' }}>
                    {puzzleState.p4MemorizeTimeRemaining}s
                  </span>
                </div>
                <div style={{ width: '100%', height: '6px', background: 'rgba(255, 230, 0, 0.15)', borderRadius: '3px', overflow: 'hidden' }}>
                  <div style={{
                    width: `${(puzzleState.p4MemorizeTimeRemaining / 10) * 100}%`,
                    height: '100%',
                    background: 'var(--neon-yellow)',
                    transition: 'width 1s linear'
                  }} />
                </div>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>MATCHED PAIRS:</span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div
                        key={idx}
                        style={{
                          width: '14px',
                          height: '14px',
                          borderRadius: '4px',
                          background: idx < (puzzleState.p4PairsMatched || 0) ? '#10b981' : 'rgba(255,255,255,0.1)',
                          border: `1px solid ${idx < (puzzleState.p4PairsMatched || 0) ? '#10b981' : 'var(--border-color)'}`,
                          boxShadow: idx < (puzzleState.p4PairsMatched || 0) ? '0 0 8px rgba(16, 185, 129, 0.6)' : 'none',
                          transition: 'all 0.3s ease'
                        }}
                        title={`Pair ${idx + 1}`}
                      />
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', fontSize: '0.82rem', fontWeight: 600 }}>
                  <span style={{ color: 'var(--text-muted)' }}>
                    MOVES: <strong style={{ color: '#fff' }}>{puzzleState.p4TotalMoves || 0}</strong>
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    ERRORS: <strong style={{ color: (puzzleState.p4IncorrectAttempts || 0) > 3 ? 'var(--accent-red)' : '#fff' }}>{puzzleState.p4IncorrectAttempts || 0}</strong>
                  </span>
                  <span style={{ color: 'var(--neon-cyan)', fontFamily: 'monospace', fontWeight: 700, fontSize: '0.9rem' }}>
                    ⏳ {puzzleState.p4TimeRemaining}s
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Cards Grid */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '14px',
            width: '100%',
            maxWidth: '720px',
            background: '#18181b',
            border: '1px solid #27272a',
            padding: '20px',
            borderRadius: '16px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
            pointerEvents: 'auto',
            position: 'relative',
            overflow: 'hidden'
          }}>
            <div className="scanline-overlay"></div>
            {[...puzzleState.p4Cards].sort((a, b) => a.gridIndex - b.gridIndex).map((card, idx) => {
              const isOpen = card.isFlipped || card.isMatched || puzzleState.p4State === 'memorizing';
              const isSelected = (puzzleState.p4SelectedCards || []).includes(card.id);
              const cardNumStr = `#${String(card.gridIndex + 1).padStart(2, '0')}`;
              
              // Mismatch detection
              const isMismatch = isSelected && puzzleState.p4SelectedCards.length === 2 && !card.isMatched;

              return (
                <div
                  key={card.id}
                  onClick={() => {
                    if (puzzleState.p4State !== 'playing') return;
                    if (puzzleState.p4InputHandler) {
                      puzzleState.p4InputHandler('flip', card.id);
                    }
                  }}
                  style={{
                    aspectRatio: '1 / 1.15',
                    perspective: '600px',
                    cursor: isOpen ? 'default' : 'pointer'
                  }}
                  className="p4-card-wrapper"
                >
                  <div style={{
                    position: 'relative',
                    width: '100%',
                    height: '100%',
                    transition: 'transform 0.45s cubic-bezier(0.4, 0, 0.2, 1)',
                    transformStyle: 'preserve-3d',
                    transform: isOpen ? 'rotateY(180deg)' : 'none'
                  }}>
                    {/* Card Back: Tech Card with Card Number (#01 - #12) */}
                    <div style={{
                      position: 'absolute',
                      width: '100%',
                      height: '100%',
                      backfaceVisibility: 'hidden',
                      background: 'linear-gradient(135deg, #18181b 0%, #09090b 100%)',
                      border: '1px solid rgba(0, 229, 255, 0.25)',
                      borderRadius: '10px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                      transition: 'all 0.2s ease'
                    }}>
                      <div style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        border: '1px solid rgba(0, 229, 255, 0.4)',
                        background: 'rgba(0, 229, 255, 0.05)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--neon-cyan)',
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        fontFamily: 'monospace'
                      }}>
                        {cardNumStr}
                      </div>
                    </div>

                    {/* Card Front: Shape Icon + Match / Mismatch Badge */}
                    <div style={{
                      position: 'absolute',
                      width: '100%',
                      height: '100%',
                      backfaceVisibility: 'hidden',
                      background: card.isMatched 
                        ? 'rgba(16, 185, 129, 0.08)' 
                        : isMismatch 
                        ? 'rgba(239, 68, 68, 0.12)' 
                        : '#18181b',
                      border: card.isMatched 
                        ? '2px solid #10b981' 
                        : isMismatch 
                        ? '2px solid #ef4444' 
                        : `2px solid ${card.color}`,
                      borderRadius: '10px',
                      transform: 'rotateY(180deg)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '8px',
                      boxShadow: card.isMatched 
                        ? '0 0 16px rgba(16, 185, 129, 0.3)' 
                        : `0 0 12px ${card.color}33`
                    }}>
                      {/* Top Badge: Number + Status */}
                      <div style={{
                        position: 'absolute',
                        top: '6px',
                        left: '6px',
                        fontSize: '0.58rem',
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        color: 'var(--text-muted)',
                        background: 'rgba(0,0,0,0.4)',
                        padding: '1px 5px',
                        borderRadius: '3px'
                      }}>
                        {cardNumStr}
                      </div>

                      {card.isMatched && (
                        <div style={{
                          position: 'absolute',
                          top: '6px',
                          right: '6px',
                          fontSize: '0.55rem',
                          fontWeight: 800,
                          color: '#10b981',
                          background: 'rgba(16, 185, 129, 0.2)',
                          padding: '1px 5px',
                          borderRadius: '3px',
                          border: '1px solid #10b981'
                        }}>
                          ✓ MATCH
                        </div>
                      )}

                      {isMismatch && (
                        <div style={{
                          position: 'absolute',
                          top: '6px',
                          right: '6px',
                          fontSize: '0.55rem',
                          fontWeight: 800,
                          color: '#ef4444',
                          background: 'rgba(239, 68, 68, 0.2)',
                          padding: '1px 5px',
                          borderRadius: '3px',
                          border: '1px solid #ef4444'
                        }}>
                          ✕ MISMATCH
                        </div>
                      )}

                      <div style={{ width: '100%', height: '65%', display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '10px' }}>
                        {renderShapeIcon(card.shape, card.color, '1.4')}
                      </div>

                      <span style={{ fontSize: '0.62rem', fontWeight: 700, color: card.color, marginTop: '2px', letterSpacing: '0.5px' }}>
                        {card.shape.toUpperCase()}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* PUZZLE 5: VISUAL TARGET TRACKER */}
      {/* ======================================================== */}
      {activePuzzle === 5 && (
        <div style={{ zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '30px', width: '100%', maxWidth: '980px' }}>


          {/* Table Container */}
          <div style={{
            position: 'relative',
            width: '100%',
            height: '320px',
            background: 'rgba(11, 17, 39, 0.45)',
            borderBottom: '1px solid #27272a',
            borderRadius: '16px 16px 0 0',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            paddingBottom: '20px',
            pointerEvents: 'auto',
            overflow: 'hidden'
          }}>
            <div className="scanline-overlay"></div>
            {/* Horizontal Line representing table base */}
            <div style={{
              position: 'absolute',
              bottom: '0',
              left: '5%',
              width: '90%',
              height: '1px',
              background: 'rgba(0, 229, 255, 0.3)'
            }}></div>

            {/* Cups array */}
            {(puzzleState.p5Cones || []).map(cone => {
              const slotX = getP5ConeLeft(cone.currentSlotIndex);
              const isGuessState = puzzleState.p5State === 'guess';
              const showBall = cone.hasBall && (
                puzzleState.p5State === 'briefing' ||
                puzzleState.p5State === 'reveal' ||
                puzzleState.p5State === 'success' ||
                puzzleState.p5State === 'failed'
              );

              // Shuffling speed
              const speed = puzzleState.p5TrialIndex === 1 ? 0.7 : puzzleState.p5TrialIndex === 2 ? 0.55 : 0.4;
              
              // Lift state animations
              const isRaised = cone.y > 1.2;

              return (
                <div
                  key={cone.id}
                  onClick={() => {
                    if (puzzleState.p5State !== 'guess') return;
                    if (puzzleState.p5InputHandler) {
                      puzzleState.p5InputHandler('select_cone', cone.id);
                    }
                  }}
                  style={{
                    position: 'absolute',
                    left: slotX,
                    bottom: '15px',
                    width: '92px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    transition: cone.isAnimatingSwap ? `left ${speed}s ease-in-out` : 'left 0.1s ease',
                    cursor: isGuessState ? 'pointer' : 'default',
                    zIndex: cone.isSelected ? 5 : 2
                  }}
                >
                  {/* Glowing Target Sphere */}
                  <div style={{
                    width: '24px',
                    height: '24px',
                    background: '#39ff14',
                    border: '2px solid #ffffff',
                    borderRadius: '50%',
                    position: 'absolute',
                    bottom: '10px',
                    opacity: showBall ? 1 : 0,
                    transform: showBall ? 'scale(1)' : 'scale(0)',
                    transition: 'opacity 0.25s, transform 0.25s',
                    boxShadow: '0 0 15px #39ff14, 0 0 25px rgba(57, 255, 20, 0.6)',
                    zIndex: 1
                  }}></div>

                  {/* Translucent Purple Glowing Cylinders */}
                  <div style={{
                    position: 'relative',
                    width: '64px',
                    height: '86px',
                    transform: isRaised ? 'translateY(-48px)' : 'translateY(0)',
                    transition: 'transform 0.3s ease-out',
                    zIndex: 3
                  }}>
                    <svg viewBox="0 0 50 70" width="100%" height="100%">
                      <polygon
                        points="8,4 42,4 37,64 13,64"
                        fill={cone.isSelected && isGuessState ? 'rgba(0, 229, 255, 0.15)' : 'rgba(168, 85, 247, 0.08)'}
                        stroke={cone.isSelected && isGuessState ? '#00e5ff' : '#a855f7'}
                        strokeWidth="2.0"
                      />
                      <ellipse cx="25" cy="4" rx="17" ry="3" 
                        fill={cone.isSelected && isGuessState ? 'rgba(0, 229, 255, 0.2)' : 'rgba(168, 85, 247, 0.1)'} 
                        stroke={cone.isSelected && isGuessState ? '#00e5ff' : '#a855f7'} 
                        strokeWidth="1.2" 
                      />
                      <ellipse cx="25" cy="64" rx="12" ry="2" 
                        fill={cone.isSelected && isGuessState ? 'rgba(0, 229, 255, 0.2)' : 'rgba(168, 85, 247, 0.1)'} 
                        stroke={cone.isSelected && isGuessState ? '#00e5ff' : '#a855f7'} 
                        strokeWidth="1.2" 
                      />
                    </svg>
                  </div>

                  {/* Selection Indicator glow ring at base */}
                  {cone.isSelected && isGuessState && (
                    <div style={{
                      width: '76px',
                      height: '8px',
                      borderRadius: '50%',
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid #27272a',
                      position: 'absolute',
                      bottom: '0',
                      animation: 'pulseGlow 0.8s infinite alternate'
                    }}></div>
                  )}

                  {/* Slot identifier label */}
                  <span style={{
                    marginTop: isRaised ? '56px' : '8px',
                    fontSize: '0.62rem',
                    fontFamily: 'monospace',
                    color: 'var(--text-muted)'
                  }}>
                    CUP {cone.currentSlotIndex + 1}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
