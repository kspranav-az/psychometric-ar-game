/**
 * Shared P2 (Pattern Core) trial data.
 * Single source of truth used by both PuzzleHUD (options + answers) and
 * GameScene2D (sequence display). Locale labels (title/description/explanation/
 * sequence labels/option labels) are merged at render time from
 * `hud.patterns` in the translation files.
 */

export const P2_TOTAL_TRIALS = 15;

export const patternShapeData = [
  {
    id: 1,
    sequence: [
      { shape: "sphere", color: "#00e5ff" },
      { shape: "cone", color: "#39ff14" },
      { shape: "cylinder", color: "#ff2a5f" },
      { shape: "box", color: "#ffe600" },
      { shape: "question", color: "#a855f7" }
    ],
    options: [
      { id: "A", shape: "torus", color: "#a855f7" },
      { id: "B", shape: "torus", color: "#3b82f6" },
      { id: "C", shape: "box", color: "#a855f7" },
      { id: "D", shape: "torus", color: "#ffe600" }
    ],
    correctOption: "A"
  },
  {
    id: 2,
    sequence: [
      { shape: "torus", color: "#39ff14", spinSpeed: 20 },
      { shape: "torus", color: "#00e5ff", spinSpeed: 40 },
      { shape: "torus", color: "#ff2a5f", spinSpeed: 60 },
      { shape: "torus", color: "#ffe600", spinSpeed: 80 },
      { shape: "question", color: "#f97316", spinSpeed: 0 }
    ],
    options: [
      { id: "A", shape: "torus", color: "#ffe600" },
      { id: "B", shape: "torus", color: "#f97316" },
      { id: "C", shape: "torus", color: "#39ff14" },
      { id: "D", shape: "sphere", color: "#f97316" }
    ],
    correctOption: "B"
  },
  {
    id: 3,
    sequence: [
      { shape: "box", color: "#ef4444", rotation: "30 0 0" },
      { shape: "cylinder", color: "#3b82f6", rotation: "0 30 0" },
      { shape: "torus", color: "#22c55e", rotation: "0 0 30" },
      { shape: "box", color: "#f97316", rotation: "30 30 0" },
      { shape: "question", color: "#a855f7" }
    ],
    options: [
      { id: "A", shape: "cylinder", color: "#a855f7" },
      { id: "B", shape: "box", color: "#a855f7" },
      { id: "C", shape: "cylinder", color: "#3b82f6" },
      { id: "D", shape: "torus", color: "#f97316" }
    ],
    correctOption: "A"
  },
  {
    id: 4,
    sequence: [
      { shape: "cone", color: "#eab308", heightOffset: -0.3 },
      { shape: "torus", color: "#ec4899", heightOffset: 0.0 },
      { shape: "sphere", color: "#06b6d4", heightOffset: 0.3 },
      { shape: "cylinder", color: "#22c55e", heightOffset: 0.6 },
      { shape: "question", color: "#ffe600", heightOffset: 0.9 }
    ],
    options: [
      { id: "A", shape: "cone", color: "#eab308" },
      { id: "B", shape: "cone", color: "#22c55e" },
      { id: "C", shape: "sphere", color: "#ec4899" },
      { id: "D", shape: "torus", color: "#eab308" }
    ],
    correctOption: "A"
  },
  {
    id: 5,
    sequence: [
      { shape: "sphere", color: "#3b82f6", scale: "0.15 0.15 0.15" },
      { shape: "box", color: "#a855f7", scale: "0.25 0.25 0.25" },
      { shape: "sphere", color: "#3b82f6", scale: "0.4 0.4 0.4" },
      { shape: "box", color: "#a855f7", scale: "0.6 0.6 0.6" },
      { shape: "question", color: "#39ff14" }
    ],
    options: [
      { id: "A", shape: "sphere", color: "#3b82f6" },
      { id: "B", shape: "box", color: "#3b82f6" },
      { id: "C", shape: "sphere", color: "#a855f7" },
      { id: "D", shape: "sphere", color: "#ef4444" }
    ],
    correctOption: "A"
  },
  {
    id: 6,
    sequence: [
      { shape: "torus", color: "#22c55e", rotation: "0 0 0" },
      { shape: "torus", color: "#22c55e", rotation: "0 0 45" },
      { shape: "torus", color: "#22c55e", rotation: "0 0 90" },
      { shape: "torus", color: "#22c55e", rotation: "0 0 135" },
      { shape: "question", color: "#22c55e" }
    ],
    options: [
      { id: "A", shape: "torus", color: "#22c55e", rotation: "0 0 180" },
      { id: "B", shape: "torus", color: "#22c55e", rotation: "0 0 135" },
      { id: "C", shape: "torus", color: "#eab308", rotation: "0 0 180" },
      { id: "D", shape: "sphere", color: "#22c55e", rotation: "0 0 180" }
    ],
    correctOption: "A"
  },
  {
    id: 7,
    sequence: [
      { shape: "sphere", color: "#ef4444" },
      { shape: "sphere", color: "#f97316" },
      { shape: "sphere", color: "#eab308" },
      { shape: "sphere", color: "#22c55e" },
      { shape: "question", color: "#3b82f6" }
    ],
    options: [
      { id: "A", shape: "sphere", color: "#3b82f6" },
      { id: "B", shape: "sphere", color: "#a855f7" },
      { id: "C", shape: "box", color: "#3b82f6" },
      { id: "D", shape: "sphere", color: "#22c55e" }
    ],
    correctOption: "A"
  },
  {
    id: 8,
    sequence: [
      { shape: "cone", color: "#ff2a5f" },
      { shape: "torus", color: "#3b82f6" },
      { shape: "cone", color: "#ff2a5f" },
      { shape: "torus", color: "#3b82f6" },
      { shape: "question", color: "#ff2a5f" }
    ],
    options: [
      { id: "A", shape: "cone", color: "#ff2a5f" },
      { id: "B", shape: "torus", color: "#3b82f6" },
      { id: "C", shape: "cone", color: "#3b82f6" },
      { id: "D", shape: "sphere", color: "#ff2a5f" }
    ],
    correctOption: "A"
  },
  {
    id: 9,
    sequence: [
      { shape: "cylinder", color: "#a855f7", scale: "0.15 0.15 0.15" },
      { shape: "cylinder", color: "#a855f7", scale: "0.25 0.25 0.25" },
      { shape: "cylinder", color: "#a855f7", scale: "0.35 0.35 0.35" },
      { shape: "cylinder", color: "#a855f7", scale: "0.45 0.45 0.45" },
      { shape: "question", color: "#a855f7" }
    ],
    options: [
      { id: "A", shape: "cylinder", color: "#a855f7", scale: "0.55 0.55 0.55" },
      { id: "B", shape: "cylinder", color: "#a855f7", scale: "0.45 0.45 0.45" },
      { id: "C", shape: "cylinder", color: "#f97316", scale: "0.55 0.55 0.55" },
      { id: "D", shape: "sphere", color: "#a855f7", scale: "0.55 0.55 0.55" }
    ],
    correctOption: "A"
  },
  {
    id: 10,
    sequence: [
      { shape: "sphere", color: "#06b6d4", heightOffset: 0.6 },
      { shape: "sphere", color: "#06b6d4", heightOffset: 0.3 },
      { shape: "sphere", color: "#06b6d4", heightOffset: 0.0 },
      { shape: "sphere", color: "#06b6d4", heightOffset: -0.3 },
      { shape: "question", color: "#06b6d4" }
    ],
    options: [
      { id: "A", shape: "sphere", color: "#06b6d4", heightOffset: -0.6 },
      { id: "B", shape: "sphere", color: "#06b6d4", heightOffset: 0.0 },
      { id: "C", shape: "sphere", color: "#ec4899", heightOffset: -0.6 },
      { id: "D", shape: "cone", color: "#06b6d4", heightOffset: -0.6 }
    ],
    correctOption: "A"
  },
  {
    id: 11,
    sequence: [
      { shape: "torus", color: "#ff2a5f", spinSpeed: 10 },
      { shape: "torus", color: "#ff2a5f", spinSpeed: 20 },
      { shape: "torus", color: "#ff2a5f", spinSpeed: 40 },
      { shape: "torus", color: "#ff2a5f", spinSpeed: 80 },
      { shape: "question", color: "#ff2a5f", spinSpeed: 0 }
    ],
    options: [
      { id: "A", shape: "torus", color: "#ff2a5f", spinSpeed: 160 },
      { id: "B", shape: "torus", color: "#ff2a5f", spinSpeed: 80 },
      { id: "C", shape: "torus", color: "#00e5ff", spinSpeed: 160 },
      { id: "D", shape: "sphere", color: "#ff2a5f", spinSpeed: 160 }
    ],
    correctOption: "A"
  },
  {
    id: 12,
    sequence: [
      { shape: "sphere", color: "#ef4444" },
      { shape: "cone", color: "#3b82f6" },
      { shape: "box", color: "#22c55e" },
      { shape: "sphere", color: "#ef4444" },
      { shape: "question", color: "#3b82f6" }
    ],
    options: [
      { id: "A", shape: "cone", color: "#3b82f6" },
      { id: "B", shape: "cone", color: "#ef4444" },
      { id: "C", shape: "sphere", color: "#3b82f6" },
      { id: "D", shape: "box", color: "#22c55e" }
    ],
    correctOption: "A"
  },
  {
    id: 13,
    sequence: [
      { shape: "cylinder", color: "#f97316", rotation: "45 0 0" },
      { shape: "box", color: "#f97316", rotation: "0 45 0" },
      { shape: "torus", color: "#f97316", rotation: "0 0 45" },
      { shape: "cylinder", color: "#f97316", rotation: "45 45 0" },
      { shape: "question", color: "#f97316" }
    ],
    options: [
      { id: "A", shape: "box", color: "#f97316", rotation: "0 45 45" },
      { id: "B", shape: "box", color: "#f97316", rotation: "45 0 45" },
      { id: "C", shape: "cylinder", color: "#f97316", rotation: "0 45 45" },
      { id: "D", shape: "box", color: "#f97316", rotation: "45 45 0" }
    ],
    correctOption: "A"
  },
  {
    id: 14,
    sequence: [
      { shape: "octahedron", color: "#00e5ff" },
      { shape: "octahedron", color: "#39ff14" },
      { shape: "octahedron", color: "#00e5ff" },
      { shape: "octahedron", color: "#39ff14" },
      { shape: "question", color: "#00e5ff" }
    ],
    options: [
      { id: "A", shape: "octahedron", color: "#00e5ff" },
      { id: "B", shape: "octahedron", color: "#39ff14" },
      { id: "C", shape: "sphere", color: "#00e5ff" },
      { id: "D", shape: "octahedron", color: "#ffe600" }
    ],
    correctOption: "A"
  },
  {
    id: 15,
    sequence: [
      { shape: "torus", color: "#a855f7", scale: "0.5 0.5 0.5" },
      { shape: "torus", color: "#a855f7", scale: "0.3 0.3 0.3" },
      { shape: "torus", color: "#a855f7", scale: "0.5 0.5 0.5" },
      { shape: "torus", color: "#a855f7", scale: "0.3 0.3 0.3" },
      { shape: "question", color: "#a855f7" }
    ],
    options: [
      { id: "A", shape: "torus", color: "#a855f7", scale: "0.5 0.5 0.5" },
      { id: "B", shape: "torus", color: "#a855f7", scale: "0.3 0.3 0.3" },
      { id: "C", shape: "torus", color: "#f97316", scale: "0.5 0.5 0.5" },
      { id: "D", shape: "sphere", color: "#a855f7", scale: "0.5 0.5 0.5" }
    ],
    correctOption: "A"
  }
];
