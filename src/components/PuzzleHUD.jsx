import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Shield, Sparkles, Clock, HelpCircle, RotateCcw, AlertTriangle, ArrowRight, ArrowLeft, ArrowUp, ArrowDown, RotateCw, Trash2, Zap, TrendingUp, Activity, CheckCircle, Lock, Unlock, Copy } from 'lucide-react';
import confetti from 'canvas-confetti';
import { generateP5Cones, PUZZLE_SEQUENCE } from '../App';

const PATTERNS = [
  {
    id: 1,
    title: "Numeric & Color Cycle",
    description: "Analyse the shape progression, color cycle, and arithmetic sequence.",
    explanation: "Sequence adds +3 at each step (3 ➔ 6 ➔ 9 ➔ 12 ➔ 15) with a purple torus shape.",
    sequence: [
      { shape: "sphere", color: "#00e5ff", label: "3" },
      { shape: "cone", color: "#39ff14", label: "6" },
      { shape: "cylinder", color: "#ff2a5f", label: "9" },
      { shape: "box", color: "#ffe600", label: "12" },
      { shape: "question", color: "#a855f7", label: "?" }
    ],
    options: [
      { id: "A", shape: "torus", color: "#a855f7", label: "15", desc: "Purple Torus (15)" },
      { id: "B", shape: "torus", color: "#3b82f6", label: "14", desc: "Blue Torus (14)" },
      { id: "C", shape: "box", color: "#a855f7", label: "15", desc: "Purple Box (15)" },
      { id: "D", shape: "torus", color: "#ffe600", label: "18", desc: "Yellow Torus (18)" }
    ],
    correctOption: "A"
  },
  {
    id: 2,
    title: "Fibonacci & Rotational Shift",
    description: "Look at the sequence of numbers and notice the speed of their spins.",
    explanation: "Sequence follows Fibonacci numbers (1, 2, 3, 5 ➔ 8) with an orange torus spin.",
    sequence: [
      { shape: "torus", color: "#39ff14", label: "1", spinSpeed: 20 },
      { shape: "torus", color: "#00e5ff", label: "2", spinSpeed: 40 },
      { shape: "torus", color: "#ff2a5f", label: "3", spinSpeed: 60 },
      { shape: "torus", color: "#ffe600", label: "5", spinSpeed: 80 },
      { shape: "question", color: "#f97316", label: "?", spinSpeed: 0 }
    ],
    options: [
      { id: "A", shape: "torus", color: "#ffe600", label: "7", desc: "Yellow Torus (7)" },
      { id: "B", shape: "torus", color: "#f97316", label: "8", desc: "Orange Torus (8)" },
      { id: "C", shape: "torus", color: "#39ff14", label: "8", desc: "Green Torus (8)" },
      { id: "D", shape: "sphere", color: "#f97316", label: "8", desc: "Orange Sphere (8)" }
    ],
    correctOption: "B"
  },
  {
    id: 3,
    title: "Symbol Grid Matrix",
    description: "Decipher the combined transformation of shapes, colors, and alternating operations.",
    explanation: "Alternating arithmetic pattern (×3, +4): 2×3=6, 6+4=10, 10×3=30... 22×3=66 purple cylinder.",
    sequence: [
      { shape: "box", color: "#ef4444", label: "2", rotation: "30 0 0" },
      { shape: "cylinder", color: "#3b82f6", label: "6", rotation: "0 30 0" },
      { shape: "torus", color: "#22c55e", label: "18", rotation: "0 0 30" },
      { shape: "box", color: "#f97316", label: "22", rotation: "30 30 0" },
      { shape: "question", color: "#a855f7", label: "?" }
    ],
    options: [
      { id: "A", shape: "cylinder", color: "#a855f7", label: "66", desc: "Purple Cylinder (66)" },
      { id: "B", shape: "box", color: "#a855f7", label: "66", desc: "Purple Box (66)" },
      { id: "C", shape: "cylinder", color: "#3b82f6", label: "26", desc: "Blue Cylinder (26)" },
      { id: "D", shape: "torus", color: "#f97316", label: "66", desc: "Orange Torus (66)" }
    ],
    correctOption: "A"
  },
  {
    id: 4,
    title: "Ascending Numeric Progression",
    description: "Follow the numerical steps and shape transitions.",
    explanation: "Sequence steps forward by 3 (1 ➔ 4 ➔ 7 ➔ 10 ➔ 13) with a yellow cone shape.",
    sequence: [
      { shape: "cone", color: "#eab308", label: "1", heightOffset: -0.3 },
      { shape: "torus", color: "#ec4899", label: "4", heightOffset: 0.0 },
      { shape: "sphere", color: "#06b6d4", label: "7", heightOffset: 0.3 },
      { shape: "cylinder", color: "#22c55e", label: "10", heightOffset: 0.6 },
      { shape: "question", color: "#ffe600", label: "?", heightOffset: 0.9 }
    ],
    options: [
      { id: "A", shape: "cone", color: "#eab308", label: "13", desc: "Yellow Cone (13)" },
      { id: "B", shape: "cone", color: "#22c55e", label: "12", desc: "Green Cone (12)" },
      { id: "C", shape: "sphere", color: "#ec4899", label: "13", desc: "Pink Sphere (13)" },
      { id: "D", shape: "torus", color: "#eab308", label: "11", desc: "Yellow Torus (11)" }
    ],
    correctOption: "A"
  },
  {
    id: 5,
    title: "Descending Binary Scale Shift",
    description: "Observe the pattern of doubling sizes, alternating shapes, and numbers.",
    explanation: "Sequence steps backward by 2 (24 ➔ 22 ➔ 20 ➔ 18 ➔ 16) with a blue sphere shape.",
    sequence: [
      { shape: "sphere", color: "#3b82f6", label: "24", scale: "0.15 0.15 0.15" },
      { shape: "box", color: "#a855f7", label: "22", scale: "0.25 0.25 0.25" },
      { shape: "sphere", color: "#3b82f6", label: "20", scale: "0.4 0.4 0.4" },
      { shape: "box", color: "#a855f7", label: "18", scale: "0.6 0.6 0.6" },
      { shape: "question", color: "#39ff14", label: "?" }
    ],
    options: [
      { id: "A", shape: "sphere", color: "#3b82f6", label: "16", desc: "Blue Sphere (16)" },
      { id: "B", shape: "box", color: "#3b82f6", label: "16", desc: "Blue Box (16)" },
      { id: "C", shape: "sphere", color: "#a855f7", label: "17", desc: "Purple Sphere (17)" },
      { id: "D", shape: "sphere", color: "#ef4444", label: "15", desc: "Red Sphere (15)" }
    ],
    correctOption: "A"
  }
];

function WalkthroughDemo({ activePuzzle }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationFrameId;
    let frame = 0;

    const render = () => {
      frame++;
      const width = canvas.width;
      const height = canvas.height;

      if (activePuzzle === 1) {
        ctx.clearRect(0, 0, width, height);
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.04)';
        ctx.lineWidth = 1;
        for (let x = 0; x < width; x += 15) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }
        for (let y = 0; y < height; y += 15) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }

        // 1. Divider wall obstacle
        ctx.fillStyle = 'rgba(127, 90, 240, 0.4)';
        ctx.fillRect(125, 20, 10, 55);

        // 2. Start Portal (Red Ring)
        ctx.strokeStyle = '#ff2a5f';
        ctx.lineWidth = 2;
        ctx.fillStyle = 'rgba(255, 42, 95, 0.1)';
        ctx.beginPath();
        ctx.arc(30, 25, 14 + Math.sin(frame * 0.08) * 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 3. Target Portal (Cyan/Green Ring)
        const t = frame % 280;
        const isSuccess = t >= 210;
        ctx.strokeStyle = isSuccess ? '#39ff14' : '#00e5ff';
        ctx.lineWidth = 2;
        ctx.fillStyle = isSuccess ? 'rgba(57, 255, 20, 0.15)' : 'rgba(0, 229, 255, 0.1)';
        ctx.beginPath();
        ctx.arc(250, 95, 16 + (isSuccess ? Math.sin(frame * 0.15) * 2 : 0), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 4. Draw Ramp (📐 Cyan line)
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(15, 40);
        ctx.lineTo(80, 73);
        ctx.stroke();

        // 5. Draw Spring (🌀 Green coil)
        ctx.strokeStyle = '#39ff14';
        ctx.lineWidth = 2;
        const isCompressing = (t >= 70 && t < 85);
        const coilHeight = isCompressing ? 12 : 20;
        const coilY = 85 + (isCompressing ? 8 : 0);
        ctx.beginPath();
        ctx.moveTo(90, 85 + 20);
        for (let i = 0; i <= 4; i++) {
          const yVal = (85 + 20) - (i / 4) * coilHeight;
          const xVal = 90 + (i % 2 === 0 ? -6 : 6);
          ctx.lineTo(xVal, yVal);
        }
        ctx.stroke();

        // 6. Draw Lever (⚖️ Yellow tilting seesaw)
        const leverAngle = (t >= 120 && t < 170) 
          ? -15 + ((t - 120) / 50) * 40 
          : (t >= 170) ? 25 : -15;
        const leverAngleRad = leverAngle * Math.PI / 180;
        ctx.strokeStyle = '#ffe600';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(180 - Math.cos(leverAngleRad) * 25, 65 - Math.sin(leverAngleRad) * 25);
        ctx.lineTo(180 + Math.cos(leverAngleRad) * 25, 65 + Math.sin(leverAngleRad) * 25);
        ctx.stroke();
        // Lever pivot dot
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.arc(180, 65, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // 7. Animate Ball Trajectory
        let bx = 30;
        let by = 25;
        let showBall = true;

        if (t < 30) {
          // Fall to ramp
          const progress = t / 30;
          bx = 30;
          by = 25 + progress * 22;
        } else if (t >= 30 && t < 70) {
          // Slide down ramp
          const progress = (t - 30) / 40;
          bx = 30 + progress * 45;
          by = 47 + progress * 23;
        } else if (t >= 70 && t < 80) {
          // Compress Spring
          const progress = (t - 70) / 10;
          bx = 75 + progress * 15;
          by = 70 + progress * 15;
        } else if (t >= 80 && t < 120) {
          // Bounce off Spring over Wall (parabolic arch)
          const progress = (t - 80) / 40;
          bx = 90 + progress * 70;
          by = 85 - Math.sin(progress * Math.PI) * 55 - progress * 10;
        } else if (t >= 120 && t < 170) {
          // Tipping the lever and rolling down
          const progress = (t - 120) / 50;
          bx = 160 + progress * 40;
          by = 65 + (bx - 180) * Math.sin(leverAngleRad);
        } else if (t >= 170 && t < 210) {
          // Roll from lever tip to target
          const progress = (t - 170) / 40;
          bx = 200 + progress * 50;
          by = 75 + progress * 20;
        } else {
          // Rest in Target Portal
          bx = 250;
          by = 95;
        }

        if (showBall) {
          ctx.shadowBlur = 6;
          ctx.shadowColor = '#ff2a5f';
          ctx.fillStyle = '#ff2a5f';
          ctx.beginPath();
          ctx.arc(bx, by, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        if (isSuccess) {
          ctx.fillStyle = '#39ff14';
          ctx.font = 'bold 9px monospace';
          ctx.fillText('TARGET ACQUIRED', 10, 15);
        } else {
          ctx.fillStyle = '#ff2a5f';
          ctx.font = 'bold 9px monospace';
          ctx.fillText('SIMULATION RUN', 10, 15);
        }
      } 
      else if (activePuzzle === 2) {
        ctx.clearRect(0, 0, width, height);
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.05)';
        ctx.lineWidth = 1;
        for (let x = 0; x < width; x += 30) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, height);
          ctx.stroke();
        }

        const xCoords = [40, 85, 130, 175, 220];
        const t = frame % 220;

        xCoords.forEach((x, idx) => {
          ctx.save();
          ctx.translate(x, height / 2 - 5);
          ctx.rotate(frame * 0.02);

          if (idx === 0) {
            ctx.strokeStyle = '#00e5ff';
            ctx.beginPath();
            ctx.arc(0, 0, 9, 0, Math.PI * 2);
            ctx.stroke();
          } else if (idx === 1) {
            ctx.strokeStyle = '#39ff14';
            ctx.beginPath();
            ctx.moveTo(0, -9);
            ctx.lineTo(9, 9);
            ctx.lineTo(-9, 9);
            ctx.closePath();
            ctx.stroke();
          } else if (idx === 2) {
            ctx.strokeStyle = '#ff2a5f';
            ctx.strokeRect(-8, -9, 16, 18);
          } else if (idx === 3) {
            ctx.strokeStyle = '#ffe600';
            ctx.strokeRect(-8, -8, 16, 16);
          } else if (idx === 4) {
            if (t > 110) {
              ctx.strokeStyle = '#39ff14';
              ctx.beginPath();
              ctx.arc(0, 0, 9, 0, Math.PI * 2);
              ctx.stroke();
            } else {
              if (Math.floor(frame / 12) % 2 === 0) {
                ctx.restore();
                ctx.fillStyle = '#a855f7';
                ctx.font = 'bold 15px monospace';
                ctx.fillText('?', x - 4, height / 2 + 1);
                ctx.save();
              }
            }
          }
          ctx.restore();

          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.font = '9px monospace';
          const label = idx === 0 ? '3' : idx === 1 ? '6' : idx === 2 ? '9' : idx === 3 ? '12' : (t > 110 ? '15' : '?');
          ctx.fillText(label, x - 3, height / 2 + 20);
        });

        if (t > 60 && t < 120) {
          const progress = (t - 60) / 60;
          const hx = 220;
          const hy = height - 12 + (1 - progress) * 15;
          ctx.font = '15px sans-serif';
          ctx.fillText('👇 Select [15]', hx - 25, hy);
        }

        if (t > 110 && t < 200) {
          ctx.fillStyle = '#39ff14';
          ctx.font = 'bold 10px monospace';
          ctx.fillText('STREAK DETECTED: SUCCESS', width/2 - 65, 15);
        }

        ctx.fillStyle = '#00e5ff';
        ctx.font = 'bold 9px monospace';
        ctx.fillText('PATTERN PREVIEW', 10, 15);
      } 
      else if (activePuzzle === 3) {
        ctx.clearRect(0, 0, width, height);
        ctx.strokeStyle = 'rgba(0, 102, 255, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(width / 2, height / 2, 40, 0, Math.PI * 2);
        ctx.arc(width / 2, height / 2, 20, 0, Math.PI * 2);
        ctx.stroke();

        const sweepAngle = (frame * 0.025) % (Math.PI * 2);
        ctx.strokeStyle = 'rgba(0, 102, 255, 0.2)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(width / 2, height / 2);
        ctx.lineTo(width / 2 + Math.cos(sweepAngle) * 60, height / 2 + Math.sin(sweepAngle) * 60);
        ctx.stroke();

        const npcs = [
          { name: 'Dr. Evelyn', x: width / 2 - 28, y: height / 2 - 20, color: '#00f2fe' },
          { name: 'Marcus', x: width / 2 + 25, y: height / 2 - 10, color: '#00f2fe' },
          { name: 'Leo', x: width / 2 - 8, y: height / 2 + 28, color: '#00f2fe' }
        ];

        npcs.forEach((npc, idx) => {
          const pulseRadius = (frame * 0.25 + idx * 8) % 15;
          ctx.strokeStyle = npc.color;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(npc.x, npc.y, pulseRadius, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = npc.color;
          ctx.beginPath();
          ctx.arc(npc.x, npc.y, 3, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.font = '7px monospace';
          ctx.fillText(npc.name, npc.x + 6, npc.y + 2);
        });

        const t = frame % 220;
        if (t > 50 && t < 160) {
          ctx.strokeStyle = '#39ff14';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(width / 2 - 40, height / 2 - 28, 65, 16);

          if (t < 95) {
            const hprogress = (t - 50) / 45;
            ctx.font = '14px sans-serif';
            ctx.fillText('👇', width / 2 - 18 + (1 - hprogress) * 8, height / 2 - 6);
          } else {
            ctx.fillStyle = '#0066ff';
            ctx.fillRect(10, height - 25, width - 20, 20);
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 8px monospace';
            ctx.fillText('INSPECTING: DR. EVELYN', 15, height - 15);
            ctx.fillText('DIALOGUE RESPONSE: [A] Empathic', 15, height - 7);
          }
        }

        ctx.fillStyle = '#0066ff';
        ctx.font = 'bold 9px monospace';
        ctx.fillText('SPATIAL LOCATOR PREVIEW', 10, 15);
      } 
      else if (activePuzzle === 4) {
        ctx.clearRect(0, 0, width, height);
        const cards = [
          { x: 35, y: 25, w: 36, h: 46, symbol: '★', color: '#ff2a5f' },
          { x: 80, y: 25, w: 36, h: 46, symbol: '★', color: '#ff2a5f' },
          { x: 125, y: 25, w: 36, h: 46, symbol: '◆', color: '#00e5ff' },
          { x: 170, y: 25, w: 36, h: 46, symbol: '◆', color: '#00e5ff' }
        ];

        const t = frame % 260;

        cards.forEach((card, idx) => {
          let isFlipped = false;
          if (t < 40) {
            isFlipped = true;
          } else if (t >= 40 && t < 75) {
            isFlipped = false;
          } else if (t >= 75 && t < 150) {
            if (idx === 0 || idx === 1) isFlipped = true;
          } else {
            isFlipped = true;
          }

          ctx.save();
          ctx.translate(card.x + card.w / 2, card.y + card.h / 2);

          if (isFlipped) {
            ctx.fillStyle = 'rgba(9, 11, 28, 0.95)';
            ctx.strokeStyle = card.color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(-card.w / 2, -card.h / 2, card.w, card.h, 5);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = card.color;
            ctx.font = 'bold 16px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(card.symbol, 0, 0);
          } else {
            ctx.fillStyle = 'rgba(255, 42, 95, 0.1)';
            ctx.strokeStyle = 'rgba(255, 42, 95, 0.3)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(-card.w / 2, -card.h / 2, card.w, card.h, 5);
            ctx.fill();
            ctx.stroke();

            ctx.strokeStyle = 'rgba(255, 42, 95, 0.2)';
            ctx.strokeRect(-8, -10, 16, 20);
          }
          ctx.restore();
        });

        if (t >= 80 && t < 105) {
          const p = (t - 80) / 25;
          ctx.font = '15px sans-serif';
          ctx.fillText('👇', cards[0].x + 8, cards[0].y + cards[0].h + 12 - p * 8);
        } else if (t >= 110 && t < 135) {
          const p = (t - 110) / 25;
          ctx.font = '15px sans-serif';
          ctx.fillText('👇', cards[1].x + 8, cards[1].y + cards[1].h + 12 - p * 8);
        }

        if (t >= 140 && t < 220) {
          ctx.fillStyle = '#39ff14';
          ctx.font = 'bold 10px monospace';
          ctx.fillText('QUANTUM MATCH ACCURED: +10 PTS', width/2 - 80, height - 10);
        }

        ctx.fillStyle = '#ff2a5f';
        ctx.font = 'bold 9px monospace';
        ctx.fillText('MEMORY GRID PREVIEW', 10, 15);
      } 
      else if (activePuzzle === 5) {
        ctx.clearRect(0, 0, width, height);
        const centerLine = height / 2 + 5;
        const startX = [50, 110, 170];
        const t = frame % 260;

        let currentX = [...startX];
        let ballCupIndex = 1;
        let showBall = false;
        let revealBall = false;

        if (t < 40) {
          showBall = true;
        } else if (t >= 40 && t < 70) {
          showBall = false;
        } else if (t >= 70 && t < 180) {
          const shuffleT = t - 70;
          showBall = false;

          if (shuffleT < 40) {
            const p = shuffleT / 40;
            currentX[0] = startX[0] + p * 60;
            currentX[1] = startX[1] - p * 60;
            ballCupIndex = 0;
          } else if (shuffleT >= 40 && shuffleT < 80) {
            const p = (shuffleT - 40) / 40;
            currentX[0] = startX[1] + p * 60;
            currentX[2] = startX[2] - p * 120;
            ballCupIndex = 2;
          } else {
            currentX[0] = startX[1];
            currentX[1] = startX[0];
            currentX[2] = startX[2];
            ballCupIndex = 2;
          }
        } else {
          ballCupIndex = 2;
          revealBall = true;
        }

        if (showBall || revealBall) {
          const bx = currentX[ballCupIndex];
          const by = centerLine + 8;
          ctx.shadowBlur = 8;
          ctx.shadowColor = '#39ff14';
          ctx.fillStyle = '#39ff14';
          ctx.beginPath();
          ctx.arc(bx, by, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        currentX.forEach((cx, idx) => {
          const isRaised = (t < 40 && idx === 1) || (t >= 210 && idx === ballCupIndex);
          const cy = isRaised ? centerLine - 20 : centerLine - 8;

          ctx.strokeStyle = '#bc34fa';
          ctx.fillStyle = 'rgba(188, 52, 250, 0.15)';
          ctx.lineWidth = 1.5;

          ctx.beginPath();
          ctx.moveTo(cx - 12, cy + 16);
          ctx.lineTo(cx + 12, cy + 16);
          ctx.lineTo(cx + 8, cy - 8);
          ctx.lineTo(cx - 8, cy - 8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.font = '7px monospace';
          ctx.fillText(`P${idx+1}`, cx - 3, cy + 6);
        });

        if (t >= 180 && t < 210) {
          const p = (t - 180) / 30;
          ctx.font = '15px sans-serif';
          ctx.fillText('👇 Cup P3', currentX[2] - 25, centerLine - 22 + (1 - p) * 12);
        }

        ctx.fillStyle = '#bc34fa';
        ctx.font = 'bold 9px monospace';
        ctx.fillText('ATTENTION TRACKER SHUFFLE', 10, 15);
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [activePuzzle]);

  return (
    <div style={{
      background: 'rgba(3, 4, 11, 0.85)',
      border: '1px solid rgba(255, 255, 255, 0.08)',
      boxShadow: '0 0 15px rgba(0,0,0,0.5)',
      borderRadius: '10px',
      overflow: 'hidden',
      padding: '8px',
      marginBottom: '10px'
    }}>
      <canvas 
        ref={canvasRef} 
        width={360} 
        height={130} 
        style={{ 
          width: '100%', 
          height: '130px', 
          display: 'block', 
          background: '#04050d',
          borderRadius: '6px',
          border: '1px solid rgba(255, 255, 255, 0.04)'
        }}
      />
    </div>
  );
}


const renderOptionShapeIcon = (shape, color) => {
  const style = { width: '100%', height: '100%', display: 'block' };
  if (shape === 'sphere') {
    return (
      <svg viewBox="0 0 64 64" style={style}>
        <circle cx="32" cy="32" r="26" fill="none" stroke={color} strokeWidth="3.2" />
      </svg>
    );
  }
  if (shape === 'cone') {
    return (
      <svg viewBox="0 0 64 64" style={style}>
        <polygon points="32,6 58,56 6,56" fill="none" stroke={color} strokeWidth="3.5" />
      </svg>
    );
  }
  if (shape === 'cylinder') {
    return (
      <svg viewBox="0 0 64 64" style={style}>
        <path d="M16,14 C16,8 48,8 48,14 L48,50 C48,56 16,56 16,50 Z" fill="none" stroke={color} strokeWidth="3.5"/>
        <ellipse cx="32" cy="14" rx="16" ry="6" fill="none" stroke={color} strokeWidth="1.5" opacity="0.6"/>
      </svg>
    );
  }
  if (shape === 'box') {
    return (
      <svg viewBox="0 0 64 64" style={style}>
        <rect x="10" y="10" width="44" height="44" rx="4" fill="none" stroke={color} strokeWidth="3.5" />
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
  return null;
};


export default function PuzzleHUD({
  activePuzzle,
  onPuzzleComplete,
  onMicroAction,
  puzzleState,
  setPuzzleState,
  doorStatus,
  playMode,
  children
}) {
  const [sessionTime, setSessionTime] = useState(0);
  const [hintText, setHintText] = useState('');
  const [showHintModal, setShowHintModal] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [feedbackType, setFeedbackType] = useState('');
  const [p2Toast, setP2Toast] = useState(null);
  const [hoveredConstructor, setHoveredConstructor] = useState(null);

  const [logLines, setLogLines] = useState([
    "Calibrating cognitive logic engine...",
    "Ready for candidate response pattern capture...",
    "Telemetry logging active."
  ]);

  const getLevelMeta = () => {
    switch (activePuzzle) {
      case 1: return { diff: 'HARD', diffColor: 'var(--accent-red)', time: '3-5 MIN', code: 'PHYS-01' };
      case 2: return { diff: 'MEDIUM', diffColor: 'var(--accent-yellow)', time: '2-3 MIN', code: 'LOGC-02' };
      case 3: return { diff: 'MEDIUM', diffColor: 'var(--accent-yellow)', time: '3-4 MIN', code: 'EQ-03' };
      case 4: return { diff: 'EASY', diffColor: 'var(--accent-green)', time: '1-2 MIN', code: 'MEM-04' };
      case 5: return { diff: 'HARD', diffColor: 'var(--accent-red)', time: '2-3 MIN', code: 'ATTN-05' };
      default: return { diff: 'MEDIUM', diffColor: 'var(--accent-yellow)', time: '2 MIN', code: 'CORE' };
    }
  };

  useEffect(() => {
    let newLog = "";
    if (activePuzzle === 1) {
      if (puzzleState.p1Ball?.active) {
        newLog = "Physics simulation engine active. Evaluating trial trajectory...";
      } else if (puzzleState.p1Ball?.status === 'success') {
        newLog = "Objective aligned. Analyzing planning efficiency and logic path.";
      } else if (puzzleState.p1Ball?.status === 'failed') {
        newLog = "Trajectory deviation detected. Measuring adjustment latency...";
      } else if ((puzzleState.p1Items || []).length > 0) {
        newLog = `Spatial planning active: candidate placed sandbox component (${puzzleState.p1Items.length} items total).`;
      }
    } else if (activePuzzle === 2) {
      if (puzzleState.p2Status === 'playing') {
        newLog = `Shape pattern trial initialized. Measuring recognition speed (Trial ${puzzleState.p2CurrentTrialIndex + 1}/5).`;
      } else if (puzzleState.p2Status === 'success') {
        newLog = "Shape patterns finalized. Calculating reasoning accuracy index.";
      }
    } else if (activePuzzle === 3) {
      if (puzzleState.p3SelectedNPC) {
        newLog = `Inspecting crew profile. Logging social evaluation choices...`;
      } else if (puzzleState.p3Status === 'deciding') {
        newLog = "Prioritization protocol active: analyzing candidate value ranking...";
      }
    } else if (activePuzzle === 4) {
      if (puzzleState.p4State === 'memorizing') {
        newLog = "Memory matrix active. Measuring digit span retention time...";
      } else if (puzzleState.p4State === 'playing') {
        newLog = `Holographic pair matched. Tracking recall rate and click efficiency (${puzzleState.p4PairsMatched}/6 cleared).`;
      } else if (puzzleState.p4State === 'success') {
        newLog = "Grid decrypted. Memory retention calibration complete.";
      }
    } else if (activePuzzle === 5) {
      if (puzzleState.p5State === 'shuffling') {
        newLog = "Cylinder tracking: containment pods swapping. Capturing attention tracking accuracy...";
      } else if (puzzleState.p5State === 'guess') {
        newLog = "Selection prompt active. Evaluating tracking focus retention...";
      } else if (puzzleState.p5State === 'success') {
        newLog = "Sentinel core synced. High attention accuracy logged.";
      }
    }

    if (newLog) {
      setLogLines(prev => {
        const timestamp = new Date().toLocaleTimeString([], { hour12: false, minute: '2-digit', second: '2-digit' });
        const line = `[${timestamp}] ${newLog}`;
        if (prev[0] === line) return prev; 
        return [line, ...prev].slice(0, 8); 
      });
    }
  }, [
    activePuzzle,
    puzzleState.p1Ball?.active,
    puzzleState.p1Ball?.status,
    (puzzleState.p1Items || []).length,
    puzzleState.p2Status,
    puzzleState.p2CurrentTrialIndex,
    puzzleState.p3SelectedNPC,
    puzzleState.p3Status,
    puzzleState.p4State,
    puzzleState.p4PairsMatched,
    puzzleState.p5State
  ]);

  const [showWalkthrough, setShowWalkthrough] = useState(true);
  const [walkthroughStep, setWalkthroughStep] = useState(1);
  const [highestStep, setHighestStep] = useState(1);
  const [p3RescueOrder, setP3RescueOrder] = useState([]);

  useEffect(() => {
    setShowWalkthrough(true);
    setWalkthroughStep(1);
    setHighestStep(1);
    if (activePuzzle === 3) {
      setP3RescueOrder([]);
    }
  }, [activePuzzle]);

  // Dynamic step auto-progression for interactive walkthroughs
  useEffect(() => {
    if (!showWalkthrough) return;
    if (walkthroughStep < highestStep) return;

    if (activePuzzle === 1) {
      if (walkthroughStep === 1 && puzzleState.p1Status === 'playing') {
        setWalkthroughStep(2);
        setHighestStep(2);
      }
      if (walkthroughStep === 2 && (puzzleState.p1Items || []).length > 0) {
        setWalkthroughStep(3);
        setHighestStep(3);
      }
      if (walkthroughStep === 3 && puzzleState.p1SelectedItem !== null) {
        setWalkthroughStep(4);
        setHighestStep(4);
      }
      if (walkthroughStep === 4 && puzzleState.p1Ball?.active) {
        setTimeout(() => setShowWalkthrough(false), 2000);
      }
    } else if (activePuzzle === 2) {
      if (walkthroughStep === 1 && puzzleState.p2Status === 'playing') {
        setWalkthroughStep(2);
        setHighestStep(2);
      }
      if (walkthroughStep === 2 && (puzzleState.p2CurrentTrialIndex > 0 || puzzleState.p2Status === 'success')) {
        setWalkthroughStep(3);
        setHighestStep(3);
      }
    } else if (activePuzzle === 3) {
      if (walkthroughStep === 1 && puzzleState.p3Status === 'inspecting') {
        setWalkthroughStep(2);
        setHighestStep(2);
      }
      if (walkthroughStep === 2 && puzzleState.p3SelectedNPC === 'scientist') {
        setWalkthroughStep(3);
        setHighestStep(3);
      }
      if (walkthroughStep === 3 && (puzzleState.p3DialogueChoices || []).length > 0) {
        setWalkthroughStep(4);
        setHighestStep(4);
      }
      if (walkthroughStep === 4 && puzzleState.p3SelectedNPC === null) {
        setWalkthroughStep(5);
        setHighestStep(5);
      }
      if (walkthroughStep === 5 && puzzleState.p3Status === 'deciding') {
        setWalkthroughStep(6);
        setHighestStep(6);
      }
    } else if (activePuzzle === 4) {
      if (walkthroughStep === 1 && puzzleState.p4State === 'memorizing') {
        setWalkthroughStep(2);
        setHighestStep(2);
      }
      if (walkthroughStep === 2 && puzzleState.p4State === 'playing') {
        setWalkthroughStep(3);
        setHighestStep(3);
      }
      if (walkthroughStep === 3 && (puzzleState.p4Cards || []).some(c => c.isFlipped && !c.isMatched)) {
        setWalkthroughStep(4);
        setHighestStep(4);
      }
    } else if (activePuzzle === 5) {
      if (walkthroughStep === 1 && (puzzleState.p5State === 'shuffling' || puzzleState.p5State === 'lowering')) {
        setWalkthroughStep(2);
        setHighestStep(2);
      }
      if (walkthroughStep === 2 && puzzleState.p5State === 'guess') {
        setWalkthroughStep(3);
        setHighestStep(3);
      }
    }
  }, [
    showWalkthrough,
    walkthroughStep,
    highestStep,
    activePuzzle,
    puzzleState.p1Items,
    puzzleState.p1SelectedItem,
    puzzleState.p1Ball?.active,
    puzzleState.p1Status,
    puzzleState.p2Status,
    puzzleState.p2CurrentTrialIndex,
    puzzleState.p3Status,
    puzzleState.p3SelectedNPC,
    puzzleState.p3DialogueChoices,
    puzzleState.p4State,
    puzzleState.p4Cards,
    puzzleState.p5State
  ]);

  // Stable prop references to prevent infinite rendering cascades
  const onMicroActionRef = useRef(onMicroAction);
  const onPuzzleCompleteRef = useRef(onPuzzleComplete);
  useEffect(() => {
    onMicroActionRef.current = onMicroAction;
    onPuzzleCompleteRef.current = onPuzzleComplete;
  }, [onMicroAction, onPuzzleComplete]);

  // Session clock
  useEffect(() => {
    const timer = setInterval(() => {
      setSessionTime(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Phase 4 Timer Loop
  useEffect(() => {
    if (activePuzzle !== 4) return;
    if (puzzleState.p4State !== 'memorizing' && puzzleState.p4State !== 'playing') return;

    const timer = setInterval(() => {
      setPuzzleState(prev => {
        if (prev.p4State === 'memorizing') {
          const nextSec = prev.p4MemorizeTimeRemaining - 1;
          if (nextSec <= 0) {
            return {
              ...prev,
              p4State: 'playing',
              p4MemorizeTimeRemaining: 0,
              p4TimeRemaining: 60
            };
          }
          return {
            ...prev,
            p4MemorizeTimeRemaining: nextSec
          };
        } else if (prev.p4State === 'playing') {
          const nextSec = prev.p4TimeRemaining - 1;
          if (nextSec <= 0) {
            return {
              ...prev,
              p4State: 'failed',
              p4TimeRemaining: 0
            };
          }
          return {
            ...prev,
            p4TimeRemaining: nextSec
          };
        }
        return prev;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [activePuzzle, puzzleState.p4State, setPuzzleState]);

  // Stable event handlers
  const formatTime = (secs) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleRequestHint = () => {
    onMicroActionRef.current(`puzzle${activePuzzle}`, 'hint');
    let text = '';
    
    switch (activePuzzle) {
      case 1:
        text = "LEVEL 1: Click Ramps, Springs, or Levers to add tools. Move/rotate them. Press LAUNCH BALL to see if the ball drops into the green target portal.";
        break;
      case 2:
        text = "LEVEL 2: Check shape order, count logic, or spin rates. Click matching answer keys to proceed.";
        break;
      case 3:
        text = "LEVEL 3: Click Inspect next to all three survivors. Talk to Marcus, Evelyn, and Leo. Once scanned, pick who you prioritze to extract.";
        break;
      case 4:
        text = "LEVEL 4: Memorize cards. Click to flip. Select twins to clear pairs. Deducts 5 points per mismatch.";
        break;
      case 5:
        text = "LEVEL 5: Track hidden target nodes. Follow shuffling cylinders. Guess the correct cup slot.";
        break;
      default:
        text = "Complete the visual interactions to bypass lockdown.";
    }
    
    setHintText(text);
    setShowHintModal(true);
  };

  const handleSkipPuzzle = () => {
    const isAutosolve = new URLSearchParams(window.location.search).get('autosolve') === 'true';
    if (!isAutosolve) {
      const playIndex = (PUZZLE_SEQUENCE || [2, 4, 3, 1, 5]).indexOf(activePuzzle);
      const displayPhase = playIndex !== -1 ? playIndex + 1 : activePuzzle;
      const confirmSkip = window.confirm(`Skip Phase ${displayPhase}? This action will be logged.`);
      if (!confirmSkip) return;
    }

    const puzzleId = `puzzle${activePuzzle}`;
    let completionDetails = { skipped: true };

    if (activePuzzle === 1) {
      completionDetails = {
        attempts: 2,
        itemsCount: 3,
        itemTypesUsedCount: 3,
        planningTime: 12000,
        adjustments: 6,
        completed: true,
        skipped: true
      };
    } else if (activePuzzle === 2) {
      completionDetails = {
        correctAnswers: 10,
        totalTrials: 20,
        incorrectAnswers: 10,
        averageResponseTime: 1200,
        maxStreak: 4,
        completed: false,
        skipped: true
      };
    } else if (activePuzzle === 3) {
      completionDetails = {
        prioritization: 'child',
        dialogueChoices: ['empathic'],
        helpFrequency: 1,
        completed: true,
        skipped: true
      };
    } else if (activePuzzle === 4) {
      completionDetails = {
        maxDigitSpan: puzzleState.p4PairsMatched || 0,
        incorrectAttempts: puzzleState.p4IncorrectAttempts || 0,
        totalAttempts: (puzzleState.p4IncorrectAttempts || 0) + (puzzleState.p4PairsMatched || 0),
        skipped: true
      };
    } else if (activePuzzle === 5) {
      completionDetails = {
        selectedSolutions: ['empathic'],
        empathicChoicesCount: 1,
        accuracyCount: 1,
        skipped: true
      };
    }

    onPuzzleCompleteRef.current(puzzleId, completionDetails);
  };

  const handleP5Input = useCallback((action, val) => {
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
            return prev;
          }
          nextSelectedCones = [...selectedCones, coneId];
        }

        onMicroActionRef.current('puzzle5', 'cone_selection_toggle', { coneId, isSelected: !wasSelected });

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
  }, [setPuzzleState]);

  const handleP5Action = (action) => {
    onMicroActionRef.current('puzzle5', 'hud_action', { action });

    if (action === 'start_shuffle') {
      setPuzzleState(prev => ({
        ...prev,
        p5State: 'lowering'
      }));
    } else if (action === 'confirm_selections') {
      const selected = puzzleState.p5Cones.filter(c => c.isSelected);
      if (selected.length !== 1) {
        alert("⚠️ SELECTION ERROR: Please select exactly 1 cup.");
        return;
      }

      setPuzzleState(prev => ({
        ...prev,
        p5State: 'reveal'
      }));

      const correctCount = selected.filter(c => c.hasBall).length;
      const isCorrect = correctCount === 1;

      setTimeout(() => {
        if (isCorrect) {
          confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
          setPuzzleState(prev => {
            const nextSuccesses = prev.p5Successes + 1;
            const isCompleted = prev.p5TrialIndex >= prev.p5TotalTrials;



            return {
              ...prev,
              p5State: 'success',
              p5Successes: nextSuccesses,
              p5History: [...prev.p5History, { trial: prev.p5TrialIndex, success: true, attempts: prev.p5IncorrectAttempts + 1 }]
            };
          });
        } else {
          setPuzzleState(prev => ({
            ...prev,
            p5State: 'failed',
            p5IncorrectAttempts: prev.p5IncorrectAttempts + 1,
            p5TotalErrors: prev.p5TotalErrors + 1,
            p5History: [...prev.p5History, { trial: prev.p5TrialIndex, success: false }]
          }));
        }
      }, 1000);
    } else if (action === 'retry_trial') {
      setPuzzleState(prev => ({
        ...prev,
        p5State: 'briefing',
        p5Cones: generateP5Cones(),
        p5SelectedCones: []
      }));
    }
  };

  useEffect(() => {
    if (activePuzzle === 5) {
      setPuzzleState(prev => ({
        ...prev,
        p5State: 'briefing',
        p5Cones: generateP5Cones(),
        p5TrialIndex: 1,
        p5TotalTrials: 1,
        p5SelectedCones: [],
        p5IncorrectAttempts: 0,
        p5TotalErrors: 0,
        p5Successes: 0,
        p5History: [],
        p5InputHandler: handleP5Input
      }));
    }
  }, [activePuzzle, handleP5Input, setPuzzleState]);

  const handleP2HUDAction = (action, val) => {
    if (action === 'start') {
      setP2Toast(null);
      setPuzzleState(prev => ({
        ...prev,
        p2Status: 'playing',
        p2StartTime: Date.now(),
        p2TrialStartTime: Date.now(),
        p2CurrentTrialIndex: 0,
        p2Score: 0,
        p2IncorrectCount: 0,
        p2Streak: 0,
        p2MaxStreak: 0,
        p2ResponseTimes: [],
        p2TotalTrials: 5
      }));
    } else if (action === 'submit') {
      const prev = puzzleState;
      if (prev.p2Status !== 'playing' || p2Toast) return;

      const currentTrialData = PATTERNS[prev.p2CurrentTrialIndex] || PATTERNS[0];
      const correct = val === currentTrialData.correctOption;
      const responseTime = Date.now() - (prev.p2TrialStartTime || Date.now());
      
      const selectedOpt = currentTrialData.options.find(o => o.id === val);
      const correctOpt = currentTrialData.options.find(o => o.id === currentTrialData.correctOption);

      if (correct) {
        confetti({ particleCount: 60, spread: 50, origin: { y: 0.7 } });
      }

      // Show small toast popup for 1.2s then auto-advance
      setP2Toast({
        isCorrect: correct,
        title: correct ? 'Correct Answer!' : 'Wrong Answer!',
        message: correct 
          ? `Option ${val}: ${selectedOpt?.desc || ''}`
          : `Correct was Option ${currentTrialData.correctOption}: ${correctOpt?.desc || ''}`
      });

      setTimeout(() => {
        setP2Toast(null);

        onMicroActionRef.current('puzzle2', 'trial_complete', {
          trial: prev.p2CurrentTrialIndex + 1,
          correct,
          responseTime,
          selected: val,
          patternId: currentTrialData.id
        });

        const nextScore = prev.p2Score + (correct ? 1 : 0);
        const nextIncorrect = prev.p2IncorrectCount + (correct ? 0 : 1);
        const nextStreak = correct ? prev.p2Streak + 1 : 0;
        const nextMaxStreak = Math.max(prev.p2MaxStreak, nextStreak);
        const nextResponseTimes = [...prev.p2ResponseTimes, responseTime];

        if (prev.p2CurrentTrialIndex < 4) {
          setPuzzleState(p => ({
            ...p,
            p2CurrentTrialIndex: p.p2CurrentTrialIndex + 1,
            p2Score: nextScore,
            p2IncorrectCount: nextIncorrect,
            p2Streak: nextStreak,
            p2MaxStreak: nextMaxStreak,
            p2ResponseTimes: nextResponseTimes,
            p2TrialStartTime: Date.now()
          }));
        } else {
          setPuzzleState(p => ({
            ...p,
            p2Score: nextScore,
            p2IncorrectCount: nextIncorrect,
            p2Streak: nextStreak,
            p2MaxStreak: nextMaxStreak,
            p2ResponseTimes: nextResponseTimes,
            p2Status: 'success'
          }));
        }
      }, 1200);
    } else if (action === 'complete') {
      const totalTime = puzzleState.p2ResponseTimes.reduce((a, b) => a + b, 0);
      const avgTime = puzzleState.p2ResponseTimes.length > 0 ? Math.round(totalTime / puzzleState.p2ResponseTimes.length) : 1000;

      onPuzzleCompleteRef.current('puzzle2', {
        correctAnswers: puzzleState.p2Score,
        totalTrials: 5,
        incorrectAnswers: puzzleState.p2IncorrectCount,
        averageResponseTime: avgTime,
        maxStreak: puzzleState.p2MaxStreak,
        completed: true
      });
    }
  };

  const handleP3HUDAction = (action, val) => {
    if (action === 'select_choice') {
      const { type } = val;
      setPuzzleState(prev => {
        const currentNPC = prev.p3SelectedNPC;
        const discovered = prev.p3DiscoveredNPCs || [];
        const nextDiscovered = currentNPC && !discovered.includes(currentNPC)
          ? [...discovered, currentNPC]
          : discovered;
        return {
          ...prev,
          p3DialogueChoices: [...prev.p3DialogueChoices, type],
          p3DiscoveredNPCs: nextDiscovered,
          p3SelectedNPC: null,
          p3HelpCount: prev.p3HelpCount + 1
        };
      });
    } else if (action === 'back') {
      setPuzzleState(prev => ({
        ...prev,
        p3SelectedNPC: null
      }));
    } else if (action === 'start_decision') {
      setPuzzleState(prev => ({
        ...prev,
        p3Status: 'deciding'
      }));
    } else if (action === 'select_npc') {
      setPuzzleState(prev => {
        let discovered = prev.p3DiscoveredNPCs || [];
        if (!discovered.includes(val)) {
          discovered = [...discovered, val];
        }
        return {
          ...prev,
          p3DiscoveredNPCs: discovered,
          p3SelectedNPC: val
        };
      });
    }
  };

  useEffect(() => {
    if (activePuzzle === 2) {
      setPuzzleState(prev => ({
        ...prev,
        p2InputHandler: handleP2HUDAction
      }));
    } else if (activePuzzle === 3) {
      setPuzzleState(prev => ({
        ...prev,
        p3InputHandler: handleP3HUDAction,
        p3StartTime: Date.now()
      }));
    }
  }, [activePuzzle, setPuzzleState]);

  const getLevelName = () => {
    const playIndex = (PUZZLE_SEQUENCE || [2, 4, 3, 1, 5]).indexOf(activePuzzle);
    const phaseNum = playIndex !== -1 ? playIndex + 1 : activePuzzle;
    switch (activePuzzle) {
      case 1: return `Phase ${phaseNum}: Drop the Ball`;
      case 2: return `Phase ${phaseNum}: Shape Patterns`;
      case 3: return `Phase ${phaseNum}: Save the Crew`;
      case 4: return `Phase ${phaseNum}: Match Cards`;
      case 5: return `Phase ${phaseNum}: Follow the Cups`;
      default: return `Phase ${activePuzzle}`;
    }
  };

  const getLevelDescription = () => {
    switch (activePuzzle) {
      case 1: return "Construct a trajectory path. Add Ramps, Springs, or Levers, and rotate them to drop the ball safely into the green target portal.";
      case 2: return "Analyze the progression rules of the geometric shapes. Click on the option below that fits the logical sequence pattern.";
      case 3: return "Establish neural sync links to rescue crew survivors. Inspect and talk to Dr. Evelyn, Marcus, and Leo to prioritize your rescue order.";
      case 4: return "Match 6 pairs of geometric shape cards. Memorize shape locations during the initial 10-second look, then select matching card numbers (#01-#12) to clear the grid.";
      case 5: return "Watch the ball hide under the cup. Track the cups closely as they move and shuffle, then guess which cup slot hides the target ball.";
      default: return "";
    }
  };

  const getChecklistItems = () => {
    switch (activePuzzle) {
      case 1:
        return [
          { label: "Add at least 1 path tool", completed: (puzzleState.p1Items || []).length > 0 },
          { label: "Target ball path simulated", completed: puzzleState.p1Ball?.active },
          { label: "Guide ball to the target portal", completed: puzzleState.p1Ball?.status === 'success' }
        ];
      case 2:
        return [
          { label: "Start the shape sequence", completed: puzzleState.p2Status === 'playing' || puzzleState.p2Status === 'success' },
          { label: "Complete pattern trial " + (puzzleState.p2CurrentTrialIndex + 1) + "/5", completed: puzzleState.p2CurrentTrialIndex > 0 },
          { label: "Submit final shape patterns", completed: puzzleState.p2Status === 'success' }
        ];
      case 3:
        const discovered = puzzleState.p3DiscoveredNPCs || [];
        return [
          { label: "Inspect Dr. Evelyn (Scientist)", completed: discovered.includes('scientist') },
          { label: "Inspect Marcus (Engineer)", completed: discovered.includes('engineer') },
          { label: "Inspect Leo (Child)", completed: discovered.includes('child') },
          { label: "Prioritize crew member to save", completed: puzzleState.p3Status === 'deciding' }
        ];
      case 4:
        return [
          { label: "Wait for memorization look", completed: puzzleState.p4State === 'playing' || puzzleState.p4State === 'success' },
          { label: "Flip and match shape pairs", completed: puzzleState.p4PairsMatched > 0 },
          { label: "Clear card grid matching pairs", completed: puzzleState.p4State === 'success' }
        ];
      case 5:
        return [
          { label: "Trigger cup shuffle process", completed: puzzleState.p5State === 'lowering' || puzzleState.p5State === 'shuffling' || puzzleState.p5State === 'guess' || puzzleState.p5State === 'reveal' || puzzleState.p5State === 'success' || puzzleState.p5State === 'failed' },
          { label: "Follow moving cups closely", completed: puzzleState.p5State === 'guess' || puzzleState.p5State === 'reveal' || puzzleState.p5State === 'success' || puzzleState.p5State === 'failed' },
          { label: "Guess correct hidden ball cup", completed: puzzleState.p5State === 'reveal' || puzzleState.p5State === 'success' || puzzleState.p5State === 'failed' }
        ];
      default:
        return [];
    }
  };

  const getWalkthroughStepTitle = () => {
    switch (activePuzzle) {
      case 1:
        if (walkthroughStep === 1) return "How to Play";
        if (walkthroughStep === 2) return "Add a Tool";
        if (walkthroughStep === 3) return "Adjust the Tool";
        return "Drop the Ball";
      case 2:
        if (walkthroughStep === 1) return "Start";
        if (walkthroughStep === 2) return "Find the Pattern";
        return "Choose Shape";
      case 3:
        if (walkthroughStep === 1) return "Instructions";
        if (walkthroughStep === 2) return "Inspect scientist";
        if (walkthroughStep === 3) return "Send message";
        if (walkthroughStep === 4) return "Return to list";
        if (walkthroughStep === 5) return "Rescue";
        return "Choose who to save first";
      case 4:
        if (walkthroughStep === 1) return "Start";
        if (walkthroughStep === 2) return "Remember positions";
        if (walkthroughStep === 3) return "Flip card";
        return "Find pair";
      case 5:
        if (walkthroughStep === 1) return "Watch ball";
        if (walkthroughStep === 2) return "Track cups";
        return "Guess cup";
      default:
        return "";
    }
  };

  const getWalkthroughStepDesc = () => {
    switch (activePuzzle) {
      case 1:
        if (walkthroughStep === 1) return "Watch the level instructions demo and click START THE GAME.";
        if (walkthroughStep === 2) return "Click +Ramp, +Spring, or +Lever below to add it to the board.";
        if (walkthroughStep === 3) return "Click the placed tool to show its controls.";
        return "Move or rotate the tool, then click LAUNCH TEST to drop the ball into the green portal.";
      case 2:
        if (walkthroughStep === 1) return "Watch the shape pattern demo and click START THE GAME.";
        if (walkthroughStep === 2) return "Look at the rotating shapes on the screen and choose the option below that fits the pattern.";
        return "Answer all 5 shape patterns, then click SUBMIT ANSWERS.";
      case 3:
        if (walkthroughStep === 1) return "Watch the scanner animation, then click START THE GAME.";
        if (walkthroughStep === 2) return "Click 'Inspect' next to Dr. Evelyn to talk to her.";
        if (walkthroughStep === 3) return "Choose a reply option to send to her.";
        if (walkthroughStep === 4) return "Click 'BACK TO LIST' to return.";
        if (walkthroughStep === 5) return "Talk to all survivors, then click 'START RESCUE SYSTEM'.";
        return "Select who you want to save first.";
      case 4:
        if (walkthroughStep === 1) return "Watch the card match preview and click START THE GAME.";
        if (walkthroughStep === 2) return "Remember card positions during the 10-second preview.";
        if (walkthroughStep === 3) return "Click on a card to flip it over.";
        return "Click another card with the same shape to find the pair.";
      case 5:
        if (walkthroughStep === 1) return "Find the ball under the cup, then click 'START SHUFFLE'.";
        if (walkthroughStep === 2) return "Watch the cups closely as they move and swap positions.";
        return "Click the cup slot where the ball is hidden and click CONFIRM.";
      default:
        return "";
    }
  };

  const getMaxSteps = () => {
    if (activePuzzle === 1) return 4;
    if (activePuzzle === 3) return 6;
    if (activePuzzle === 4) return 4;
    return 3;
  };

  const handleWalkthroughNav = (dir) => {
    setWalkthroughStep(prev => {
      const next = prev + dir;
      if (next < 1 || next > getMaxSteps()) return prev;
      return next;
    });
  };

  const getRadarTargets = () => {
    switch (activePuzzle) {
      case 1:
        return [{ x: 0, z: -2.0, label: 'Sandbox Target Core', color: 'var(--accent-green)' }];
      case 2:
        return [{ x: 0, z: -2.0, label: 'Logical Pattern Core', color: 'var(--accent-yellow)' }];
      case 3:
        return [
          { x: -1.2, z: -1.5, label: 'Dr. Evelyn (Scientist)', color: 'var(--accent-cyan)' },
          { x: 0.2, z: -2.2, label: 'Marcus (Engineer)', color: 'var(--accent-purple)' },
          { x: 1.4, z: -1.4, label: 'Leo (Child)', color: 'var(--accent-red)' }
        ];
      case 4:
        return [{ x: 0, z: -2.0, label: 'Decryption Module', color: 'var(--accent-purple)' }];
      case 5:
        return [{ x: 0, z: -2.0, label: 'A.R.I.A. Sentinel Core', color: 'var(--accent-cyan)' }];
      default:
        return [];
    }
  };

  const renderActiveControls = () => {
    // Phase 1 Controls
    if (activePuzzle === 1) {
      if (puzzleState.p1Status === 'briefing') {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', textAlign: 'center', maxWidth: '480px', margin: '0 auto', width: '100%' }}>
            <WalkthroughDemo activePuzzle={1} />
            <button
              onClick={() => setPuzzleState(prev => ({ ...prev, p1Status: 'playing', p1StartTime: Date.now() }))}
              className="cyber-button btn-green"
              style={{ width: '100%', height: '42px', fontWeight: 600 }}
            >
              START THE GAME
            </button>
          </div>
        );
      }

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div>
            <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', display: 'block', marginBottom: '8px', textTransform: 'uppercase', fontFamily: 'var(--font-title)' }}>
              PATH CONSTRUCTORS
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '12px' }}>
              <button 
                onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('add', { type: 'ramp' })} 
                onMouseEnter={() => setHoveredConstructor('ramp')}
                onMouseLeave={() => setHoveredConstructor(null)}
                className="cyber-button outline-hover-cyan" 
                style={{ padding: '8px', borderColor: hoveredConstructor === 'ramp' ? 'var(--neon-cyan)' : 'var(--border-color)' }} 
                disabled={puzzleState.p1Ball.active}
              >
                + Ramp
              </button>
              <button 
                onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('add', { type: 'spring' })} 
                onMouseEnter={() => setHoveredConstructor('spring')}
                onMouseLeave={() => setHoveredConstructor(null)}
                className="cyber-button outline-hover-green" 
                style={{ padding: '8px', borderColor: hoveredConstructor === 'spring' ? 'var(--neon-green)' : 'var(--border-color)' }} 
                disabled={puzzleState.p1Ball.active}
              >
                + Spring
              </button>
              <button 
                onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('add', { type: 'lever' })} 
                onMouseEnter={() => setHoveredConstructor('lever')}
                onMouseLeave={() => setHoveredConstructor(null)}
                className="cyber-button outline-hover-yellow" 
                style={{ padding: '8px', borderColor: hoveredConstructor === 'lever' ? 'var(--neon-yellow)' : 'var(--border-color)' }} 
                disabled={puzzleState.p1Ball.active}
              >
                + Lever
              </button>
              <button 
                onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('add', { type: 'portal' })} 
                onMouseEnter={() => setHoveredConstructor('portal')}
                onMouseLeave={() => setHoveredConstructor(null)}
                className="cyber-button outline-hover-purple" 
                style={{ padding: '8px', borderColor: hoveredConstructor === 'portal' ? 'var(--neon-purple)' : 'var(--border-color)' }} 
                disabled={puzzleState.p1Ball.active}
              >
                + Portals
              </button>
            </div>

            {/* Interactive Object Tooltip / Descriptions Panel */}
            <div className="matte-card animate-fade-in" style={{ 
              padding: '12px 14px', 
              background: 'rgba(19, 22, 28, 0.65)', 
              minHeight: '75px', 
              display: 'flex', 
              flexDirection: 'column', 
              justifyContent: 'center',
              border: hoveredConstructor ? `1px solid ${hoveredConstructor === 'portal' ? 'var(--neon-purple)' : `var(--neon-${hoveredConstructor})`}` : '1px solid var(--border-color)',
              boxShadow: hoveredConstructor ? `0 0 10px rgba(${hoveredConstructor === 'portal' ? '168, 85, 247' : (hoveredConstructor === 'ramp' ? '0, 229, 255' : (hoveredConstructor === 'spring' ? '57, 255, 20' : '255, 230, 0'))}, 0.15)` : 'none',
              transition: 'all 0.25s ease'
            }}>
              {hoveredConstructor ? (() => {
                const descriptions = {
                  ramp: {
                    title: "📐 Gravity Ramp",
                    desc: "A sloped girder track. Slides the ball down, converting vertical momentum to guided horizontal velocity.",
                    impact: "Physics impact: Guides sliding angle & direction",
                    color: 'var(--neon-cyan)'
                  },
                  spring: {
                    title: "🌀 Bounce Spring",
                    desc: "A coiled launcher pad. Launches the ball with a high upward velocity upon collision.",
                    impact: "Physics impact: High upward vertical acceleration",
                    color: 'var(--neon-green)'
                  },
                  lever: {
                    title: "⚖️ Balance Lever",
                    desc: "A seesaw platform pivoted at the center. Automatically tilts under gravity/ball impact to redirect its path.",
                    impact: "Physics impact: Rotational gravity-based bridge",
                    color: 'var(--neon-yellow)'
                  },
                  portal: {
                    title: "🌌 Linked Quantum Portals",
                    desc: "A pair of linked portals. Entering Port A (Blue) instantly teleports the ball out of Port B (Orange), preserving momentum.",
                    impact: "Physics impact: Spatially linked momentum transfer",
                    color: 'var(--neon-purple)'
                  }
                };
                const tool = descriptions[hoveredConstructor];
                return (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <span style={{ fontSize: '0.78rem', color: tool.color, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{tool.title}</span>
                      <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.05)', padding: '2px 6px', borderRadius: '3px' }}>TOOL INFORMATION</span>
                    </div>
                    <p style={{ fontSize: '0.72rem', color: 'var(--text-main)', margin: 0, lineHeight: '1.35' }}>{tool.desc}</p>
                    <p style={{ fontSize: '0.62rem', color: 'var(--text-muted)', marginTop: '4px', fontStyle: 'italic' }}>{tool.impact}</p>
                  </div>
                );
              })() : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)' }}>
                  <HelpCircle size={14} style={{ color: 'var(--accent-purple)' }} />
                  <span style={{ fontSize: '0.72rem' }}>
                    💡 Hover over any constructor button to see its physical properties, dimensions, and game function.
                  </span>
                </div>
              )}
            </div>
          </div>

          {puzzleState.p1SelectedItem ? (() => {
            const selectedItem = (puzzleState.p1Items || []).find(it => it.id === puzzleState.p1SelectedItem);
            if (!selectedItem) return null;
            return (
              <div className="matte-card" style={{ padding: '12px 16px', background: 'var(--bg-dark)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-purple)', fontWeight: 600 }}>{selectedItem.type.toUpperCase()} SELECTED</span>
                  <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', display: 'block' }}>Adjust tools rotation and coordinates below</span>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('adjust', { id: selectedItem.id, field: 'x', change: -0.05 })} className="cyber-button" style={{ padding: '6px 10px' }} disabled={puzzleState.p1Ball.active}><ArrowLeft size={12} /></button>
                  <button onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('adjust', { id: selectedItem.id, field: 'x', change: 0.05 })} className="cyber-button" style={{ padding: '6px 10px' }} disabled={puzzleState.p1Ball.active}><ArrowRight size={12} /></button>
                  <button onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('adjust', { id: selectedItem.id, field: 'y', change: 0.05 })} className="cyber-button" style={{ padding: '6px 10px' }} disabled={puzzleState.p1Ball.active}><ArrowUp size={12} /></button>
                  <button onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('adjust', { id: selectedItem.id, field: 'y', change: -0.05 })} className="cyber-button" style={{ padding: '6px 10px' }} disabled={puzzleState.p1Ball.active}><ArrowDown size={12} /></button>
                  {selectedItem.type !== 'portal' && (
                    <>
                      <button onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('adjust', { id: selectedItem.id, field: 'rotation', change: -15 })} className="cyber-button" style={{ padding: '6px 10px' }} disabled={puzzleState.p1Ball.active}><RotateCcw size={12} /></button>
                      <button onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('adjust', { id: selectedItem.id, field: 'rotation', change: 15 })} className="cyber-button" style={{ padding: '6px 10px' }} disabled={puzzleState.p1Ball.active}><RotateCw size={12} /></button>
                    </>
                  )}
                  <button onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('delete', { id: selectedItem.id })} className="cyber-button btn-pink" style={{ padding: '6px 12px' }} disabled={puzzleState.p1Ball.active}>Delete</button>
                </div>
              </div>
            );
          })() : (
            <div style={{ textAlign: 'center', fontSize: '0.74rem', color: 'var(--text-muted)', border: '1px dashed var(--border-color)', padding: '10px', borderRadius: '4px' }}>
              💡 Click on any placed tool in the scene to move or rotate it.
            </div>
          )}

          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('launch')}
              className="cyber-button btn-primary"
              style={{ flex: 2, height: '40px' }}
              disabled={puzzleState.p1Ball.active}
            >
              LAUNCH BALL
            </button>
            <button
              onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('reset')}
              className="cyber-button btn-pink"
              style={{ flex: 1, height: '40px' }}
            >
              RESET
            </button>
            <button
              onClick={() => puzzleState.p1InputHandler && puzzleState.p1InputHandler('new_layout')}
              className="cyber-button"
              style={{ flex: 1.2, height: '40px', borderColor: 'var(--neon-cyan)', color: 'var(--neon-cyan)' }}
            >
              🎲 NEW LAYOUT
            </button>
          </div>
        </div>
      );
    }

    // Phase 2 Controls
    if (activePuzzle === 2) {
      if (puzzleState.p2Status === 'briefing') {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', textAlign: 'center', maxWidth: '480px', margin: '0 auto', width: '100%' }}>
            <WalkthroughDemo activePuzzle={2} />
            <button
              onClick={() => handleP2HUDAction('start')}
              className="cyber-button btn-green"
              style={{ width: '100%', height: '42px', fontWeight: 600 }}
            >
              START SHAPE PATTERNS
            </button>
          </div>
        );
      }

      if (puzzleState.p2Status === 'success') {
        return (
          <button
            onClick={() => handleP2HUDAction('complete')}
            className="cyber-button btn-green"
            style={{ width: '100%', height: '42px', fontWeight: 600 }}
          >
            COMPLETE STAGE
          </button>
        );
      }

      const currentTrialData = PATTERNS[puzzleState.p2CurrentTrialIndex] || PATTERNS[0];
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>PATTERN {puzzleState.p2CurrentTrialIndex + 1} OF 5</span>
            <span style={{ fontSize: '0.74rem', color: 'var(--accent-purple)', fontWeight: 600 }}>STREAK: {puzzleState.p2Streak}</span>
          </div>

          {/* Small Popup Toast for Correct / Wrong Answer */}
          {p2Toast && (
            <div style={{
              padding: '10px 16px',
              background: p2Toast.isCorrect ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
              border: `1px solid ${p2Toast.isCorrect ? 'rgba(16, 185, 129, 0.5)' : 'rgba(239, 68, 68, 0.5)'}`,
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              boxShadow: p2Toast.isCorrect ? '0 0 15px rgba(16, 185, 129, 0.25)' : '0 0 15px rgba(239, 68, 68, 0.25)'
            }}>
              {p2Toast.isCorrect ? (
                <CheckCircle size={18} style={{ color: 'var(--accent-green)', flexShrink: 0 }} />
              ) : (
                <AlertTriangle size={18} style={{ color: 'var(--accent-red)', flexShrink: 0 }} />
              )}
              <div style={{ textAlign: 'left' }}>
                <strong style={{ fontSize: '0.85rem', color: p2Toast.isCorrect ? 'var(--accent-green)' : 'var(--accent-red)', display: 'block' }}>
                  {p2Toast.title}
                </strong>
                <span style={{ fontSize: '0.74rem', color: '#e2e8f0' }}>
                  {p2Toast.message}
                </span>
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
            {currentTrialData.options.map(opt => (
              <button
                key={opt.id}
                onClick={() => handleP2HUDAction('submit', opt.id)}
                className="cyber-button outline-hover-purple"
                style={{
                  padding: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '4px',
                  height: '110px',
                  justifyContent: 'space-between',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-dark)'
                }}
                disabled={!!p2Toast}
              >
                <strong style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>{opt.id}</strong>
                <div style={{ width: '48px', height: '48px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {renderOptionShapeIcon(opt.shape, opt.color)}
                </div>
                <strong style={{ fontSize: '0.85rem', color: '#fafafa', fontFamily: 'monospace' }}>{opt.label}</strong>
              </button>
            ))}
          </div>
        </div>
      );
    }

    // Phase 3 Controls
    if (activePuzzle === 3) {

      if (puzzleState.p3Status === 'briefing') {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', textAlign: 'center', maxWidth: '480px', margin: '0 auto', width: '100%' }}>
            <WalkthroughDemo activePuzzle={3} />
            <button
              onClick={() => setPuzzleState(prev => ({ ...prev, p3Status: 'inspecting', p3StartTime: Date.now() }))}
              className="cyber-button btn-green"
              style={{ width: '100%', height: '42px', fontWeight: 600 }}
            >
              START SCANNING CREW
            </button>
          </div>
        );
      }

      if (puzzleState.p3Status === 'deciding') {
        const handleDecision = (survivorId) => {
          const discovered = puzzleState.p3DiscoveredNPCs || [];
          if (discovered.length < 3) {
            alert("⚠️ Please talk to all three people before choosing who to save.");
            return;
          }

          onPuzzleCompleteRef.current('puzzle3', {
            prioritization: survivorId,
            dialogueChoices: puzzleState.p3DialogueChoices || [],
            helpFrequency: puzzleState.p3HelpCount || 0,
            completed: true
          });
        };

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 600, display: 'block', textTransform: 'uppercase' }}>
              CHOOSE WHO TO RESCUE FIRST:
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
              <button onClick={() => handleDecision('scientist')} className="cyber-button btn-green" style={{ padding: '12px 6px' }}>🧪 Save Dr. Evelyn</button>
              <button onClick={() => handleDecision('engineer')} className="cyber-button btn-green" style={{ padding: '12px 6px' }}>⚡ Save Marcus</button>
              <button onClick={() => handleDecision('child')} className="cyber-button btn-green" style={{ padding: '12px 6px' }}>🧸 Save Leo</button>
            </div>
          </div>
        );
      }

      const discoveredAll = (puzzleState.p3DiscoveredNPCs || []).length >= 3;
      return (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            {discoveredAll ? '✅ All 3 people contacted! Ready to choose who to save.' : `Talked with ${(puzzleState.p3DiscoveredNPCs || []).length}/3 people.`}
          </span>
          <button
            onClick={() => {
              if (!discoveredAll) {
                alert("⚠️ Please talk with all 3 people first.");
                return;
              }
              handleP3HUDAction('start_decision');
            }}
            className="cyber-button btn-primary"
            style={{ height: '36px' }}
            disabled={!discoveredAll}
          >
            START RESCUE MISSION
          </button>
        </div>
      );
    }

    // Phase 4 Controls
    if (activePuzzle === 4) {
      if (puzzleState.p4State === 'briefing') {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', textAlign: 'center', maxWidth: '480px', margin: '0 auto', width: '100%' }}>
            <WalkthroughDemo activePuzzle={4} />
            <button
              onClick={() => setPuzzleState(prev => ({ ...prev, p4State: 'memorizing', p4MemorizeTimeRemaining: 10 }))}
              className="cyber-button btn-green"
              style={{ width: '100%', height: '42px', fontWeight: 600 }}
            >
              START MEMORY MATCH
            </button>
          </div>
        );
      }

      if (puzzleState.p4State === 'success') {
        return (
          <button
            onClick={() => onPuzzleCompleteRef.current('puzzle4', {
              maxDigitSpan: puzzleState.p4PairsMatched || 0,
              incorrectAttempts: puzzleState.p4IncorrectAttempts || 0,
              totalAttempts: (puzzleState.p4IncorrectAttempts || 0) + (puzzleState.p4PairsMatched || 0)
            })}
            className="cyber-button btn-green"
            style={{ width: '100%', height: '42px', fontWeight: 600 }}
          >
            COMPLETE STAGE
          </button>
        );
      }

      if (puzzleState.p4State === 'failed') {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--accent-red)', fontWeight: 600 }}>⚠️ DEC-CORE MEMORY LOCKDOWN: TIME OUT</span>
            <button
              onClick={() => setPuzzleState(prev => ({
                ...prev,
                p4Cards: generateP4Cards(),
                p4State: 'memorizing',
                p4MemorizeTimeRemaining: 10,
                p4TimeRemaining: 60,
                p4IncorrectAttempts: 0,
                p4PairsMatched: 0,
                p4TotalMoves: 0
              }))}
              className="cyber-button btn-yellow"
              style={{ width: '100%', height: '40px' }}
            >
              RETRY MATCH GRID
            </button>
          </div>
        );
      }

      return (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: '16px' }}>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>PAIRS: <strong style={{ color: '#fafafa' }}>{puzzleState.p4PairsMatched}/6</strong></span>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>MOVES: <strong style={{ color: '#fafafa' }}>{puzzleState.p4TotalMoves}</strong></span>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>ERRORS: <strong style={{ color: 'var(--accent-red)' }}>{puzzleState.p4IncorrectAttempts}</strong></span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {puzzleState.p4State === 'memorizing' ? (
              <span style={{ fontSize: '0.74rem', color: 'var(--accent-purple)', fontWeight: 600 }}>MEMORIZE TIME: {puzzleState.p4MemorizeTimeRemaining}s</span>
            ) : (
              <span style={{ fontSize: '0.74rem', color: 'var(--accent-cyan)', fontWeight: 600 }}>TIME REMAINING: {puzzleState.p4TimeRemaining}s</span>
            )}
          </div>
        </div>
      );
    }

    // Phase 5 Controls
    if (activePuzzle === 5) {
      if (puzzleState.p5State === 'briefing') {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', textAlign: 'center', maxWidth: '480px', margin: '0 auto', width: '100%' }}>
            <WalkthroughDemo activePuzzle={5} />
            <button
              onClick={() => handleP5Action('start_shuffle')}
              className="cyber-button btn-green"
              style={{ width: '100%', height: '42px', fontWeight: 600 }}
            >
              START SHUFFLE
            </button>
          </div>
        );
      }

      if (puzzleState.p5State === 'reveal' || puzzleState.p5State === 'lowering' || puzzleState.p5State === 'shuffling') {
        return (
          <div style={{ textAlign: 'center', padding: '6px' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', fontWeight: 600, animation: 'pulseGlow 1s infinite alternate' }}>
              {puzzleState.p5State === 'shuffling' ? '🔄 SHUFFLING CYLINDERS...' : '⏳ REVEALING TARGET CORE...'}
            </span>
          </div>
        );
      }

      if (puzzleState.p5State === 'success') {
        return (
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={() => {
                onPuzzleCompleteRef.current('puzzle5', {
                  accuracy: puzzleState.p5Successes / puzzleState.p5TotalTrials,
                  incorrectAttempts: puzzleState.p5TotalErrors,
                  totalErrors: puzzleState.p5TotalErrors,
                  successes: puzzleState.p5Successes,
                  completed: true
                });
              }}
              className="cyber-button btn-green"
              style={{ flex: 1, height: '42px', fontWeight: 600 }}
            >
              FINISH ASSESSMENT
            </button>
          </div>
        );
      }

      if (puzzleState.p5State === 'failed') {
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--accent-red)', fontWeight: 600 }}>⚠️ INCORRECT SELECTION: TARGET LOST</span>
            <button
              onClick={() => handleP5Action('retry_trial')}
              className="cyber-button btn-yellow"
              style={{ width: '100%', height: '40px' }}
            >
              TRY AGAIN
            </button>
          </div>
        );
      }

      const chosen = puzzleState.p5Cones.filter(c => c.isSelected);
      return (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
            {chosen.length === 1 ? 'Selected: ' + chosen[0].id.toUpperCase() : 'Choose the cup hiding the ball.'}
          </span>
          <button
            onClick={() => handleP5Action('confirm_selections')}
            className="cyber-button btn-primary"
            style={{ height: '36px' }}
            disabled={chosen.length !== 1}
          >
            CONFIRM GUESS
          </button>
        </div>
      );
    }

    return null;
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: '100vh',
      width: '100vw',
      background: 'var(--bg-dark)',
      position: 'relative',
      color: 'var(--text-main)',
      overflow: 'hidden'
    }}>
      {/* 1. TOP BAR */}
      <div style={{
        height: '64px',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 24px',
        background: 'var(--bg-card)',
        zIndex: 5,
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Shield size={18} style={{ color: 'var(--accent-cyan)' }} />
          <span style={{ fontSize: '0.92rem', fontWeight: 600, letterSpacing: '0.5px', fontFamily: 'var(--font-title)' }}>
            COGNITIVE CORE ASSESSMENT
          </span>
          <span style={{
            fontSize: '0.68rem',
            color: 'var(--text-muted)',
            borderLeft: '1px solid var(--border-color)',
            paddingLeft: '12px',
            textTransform: 'uppercase',
            letterSpacing: '1px'
          }}>
            SYSTEM: ONLINE
          </span>
        </div>

        {/* Progression tracker tabs */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {(PUZZLE_SEQUENCE || [2, 4, 3, 1, 5]).map((num, idx) => {
            const isActive = num === activePuzzle;
            const isCompleted = (PUZZLE_SEQUENCE || [2, 4, 3, 1, 5]).indexOf(activePuzzle) > idx;
            return (
              <div
                key={num}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '5px 12px',
                  borderRadius: '4px',
                  border: '1px solid',
                  borderColor: isActive ? 'var(--accent-cyan)' : isCompleted ? 'rgba(16, 185, 129, 0.3)' : 'var(--border-color)',
                  background: isActive ? 'rgba(6, 182, 212, 0.1)' : isCompleted ? 'rgba(16, 185, 129, 0.05)' : 'transparent',
                  color: isActive ? '#00e5ff' : isCompleted ? 'var(--accent-green)' : 'var(--text-muted)',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  fontFamily: 'var(--font-title)',
                  boxShadow: isActive ? '0 0 10px rgba(6, 182, 212, 0.25)' : 'none',
                  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                  animation: isActive ? 'pulseGlow 1.5s infinite alternate' : 'none'
                }}
              >
                {isCompleted ? <CheckCircle size={10} style={{ color: 'var(--accent-green)' }} /> : <span style={{ opacity: isActive ? 1 : 0.6 }}>{idx + 1}</span>}
                Phase {idx + 1}
              </div>
            );
          })}
        </div>

        {/* Time stats */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            <Clock size={14} />
            <span>TIME: <strong style={{ color: '#fafafa', fontFamily: 'monospace' }}>{formatTime(sessionTime)}</strong></span>
          </div>

          <div 
            title="Earned by answering consecutive Shape Patterns correctly. Increases cognitive score on subsequent modules."
            style={{
              fontSize: '0.72rem',
              padding: '3px 8px',
              borderRadius: '4px',
              background: 'rgba(168, 85, 247, 0.05)',
              border: '1px solid rgba(168, 85, 247, 0.15)',
              color: 'var(--accent-purple)',
              fontWeight: 600,
              fontFamily: 'var(--font-title)',
              cursor: 'help',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <TrendingUp size={12} />
            <span>MULTIPLIER: x{(1.0 + (puzzleState.p2Streak || 0) * 0.2).toFixed(1)}</span>
          </div>
        </div>
      </div>

      {/* 2. MAIN BODY (3-Column Layout Grid) */}
      <div style={{
        display: 'flex',
        flex: 1,
        height: 'calc(100vh - 64px)',
        width: '100%',
        overflow: 'hidden'
      }}>
        {/* LEFT COLUMN: BRIEFING & INSTRUCTIONS */}
        <div style={{
          width: '280px',
          borderRight: '1px solid var(--border-color)',
          background: 'var(--bg-card)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          flexShrink: 0,
          overflowY: 'auto'
        }}>
          <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <span style={{ fontSize: '0.58rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--accent-cyan)' }}>
                OPERATIONAL BRIEFING
              </span>
              <h2 style={{ fontSize: '1.05rem', color: '#fafafa', marginTop: '4px' }}>
                {getLevelName()}
              </h2>
            </div>

            {/* Level Meta metrics */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
              <div style={{ padding: '6px 2px', background: 'var(--bg-dark)', border: '1px solid var(--border-color)', borderRadius: '6px', textAlign: 'center' }}>
                <span style={{ fontSize: '0.52rem', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase', marginBottom: '2px' }}>DIFFICULTY</span>
                <span style={{ fontSize: '0.68rem', color: getLevelMeta().diffColor, fontWeight: 'bold' }}>{getLevelMeta().diff}</span>
              </div>
              <div style={{ padding: '6px 2px', background: 'var(--bg-dark)', border: '1px solid var(--border-color)', borderRadius: '6px', textAlign: 'center' }}>
                <span style={{ fontSize: '0.52rem', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase', marginBottom: '2px' }}>EST. TIME</span>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-main)', fontWeight: 'bold' }}>{getLevelMeta().time}</span>
              </div>
              <div style={{ padding: '6px 2px', background: 'var(--bg-dark)', border: '1px solid var(--border-color)', borderRadius: '6px', textAlign: 'center' }}>
                <span style={{ fontSize: '0.52rem', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase', marginBottom: '2px' }}>LOGIC</span>
                <span style={{ fontSize: '0.68rem', color: 'var(--accent-cyan)', fontWeight: 'bold', fontFamily: 'monospace' }}>{getLevelMeta().code}</span>
              </div>
            </div>

            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: '1.4', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <p style={{ fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: '1.35', margin: 0, textAlign: 'left' }}>
                {getLevelDescription()}
              </p>
            </div>

            {/* Interactive Walkthrough tooltip embedded directly in Left Panel */}
            {showWalkthrough && (
              <div style={{
                background: '#1c1917',
                border: '1px solid var(--border-hover)',
                padding: '14px',
                borderRadius: '6px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--accent-purple)', textTransform: 'uppercase', fontFamily: 'var(--font-title)' }}>
                  GUIDE ADVISOR ({getWalkthroughStepTitle()})
                </span>
                <p style={{ fontSize: '0.76rem', color: '#f3f4f6', lineHeight: 1.4 }}>
                  {getWalkthroughStepDesc()}
                </p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                  <button
                    onClick={() => handleWalkthroughNav(-1)}
                    disabled={walkthroughStep === 1}
                    className="cyber-button"
                    style={{ padding: '4px 8px', fontSize: '0.65rem' }}
                  >
                    PREV
                  </button>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                    {walkthroughStep} / {getMaxSteps()}
                  </span>
                  <button
                    onClick={() => handleWalkthroughNav(1)}
                    disabled={walkthroughStep === highestStep || walkthroughStep === getMaxSteps()}
                    className="cyber-button"
                    style={{ padding: '4px 8px', fontSize: '0.65rem' }}
                  >
                    NEXT
                  </button>
                </div>
              </div>
            )}
          </div>

          <div style={{
            padding: '18px 24px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            gap: '12px'
          }}>
            <button
              onClick={handleRequestHint}
              className="cyber-button"
              style={{ flex: 1, padding: '8px', fontSize: '0.74rem' }}
            >
              HINT
            </button>
            <button
              onClick={handleSkipPuzzle}
              className="cyber-button btn-pink"
              style={{ flex: 1, padding: '8px', fontSize: '0.74rem' }}
            >
              SKIP LEVEL
            </button>
          </div>
        </div>

        {/* CENTER COLUMN: ACTIVE PUZZLE WORKSPACE + CONTROLS */}
        <div style={{
          flex: 1,
          background: 'var(--bg-dark)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          position: 'relative'
        }}>
          {/* Workspace canvas container */}
          <div style={{
            flex: 1,
            position: 'relative',
            width: '100%',
            height: '100%',
            overflow: 'hidden',
            background: '#09090b',
            borderBottom: '1px solid var(--border-color)'
          }}>
            {children}
          </div>

          {/* Puzzle control panel docked at bottom center */}
          <div style={{
            background: 'var(--bg-card)',
            padding: '16px 24px',
            zIndex: 4,
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            flexShrink: 0
          }}>
            {renderActiveControls()}
          </div>
        </div>

        {/* RIGHT COLUMN: RADAR COMPASS & UTILITIES */}
        <div style={{
          width: '280px',
          borderLeft: '1px solid var(--border-color)',
          background: 'var(--bg-card)',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
          flexShrink: 0,
          overflowY: 'auto'
        }}>
          <div>
            <div className="matte-card" style={{
              background: 'var(--bg-dark)',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              position: 'relative',
              textAlign: 'left'
            }}>
              {/* Copy Icon at top right */}
              <div style={{ position: 'absolute', top: '16px', right: '16px', color: 'var(--text-muted)', cursor: 'pointer', opacity: 0.6 }}>
                <Copy size={13} />
              </div>

              {/* Title: MISSION STATUS */}
              <div style={{
                fontSize: '0.62rem',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '1.2px',
                color: 'var(--accent-cyan)'
              }}>
                MISSION STATUS
              </div>

              {/* Overall Progress */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Overall Progress</span>
                <div style={{ display: 'flex', gap: '3px', alignItems: 'center' }}>
                  {Array.from({ length: 10 }).map((_, i) => {
                    const percentFilled = ((PUZZLE_SEQUENCE || [2, 4, 3, 1, 5]).indexOf(activePuzzle)) / 5 * 100;
                    const isFilled = (i + 1) * 10 <= percentFilled;
                    return (
                      <div
                        key={i}
                        style={{
                          width: '10px',
                          height: '14px',
                          background: isFilled ? '#fafafa' : 'rgba(255, 255, 255, 0.05)',
                          border: '1px solid',
                          borderColor: isFilled ? '#fafafa' : 'rgba(255, 255, 255, 0.1)',
                          borderRadius: '1px'
                        }}
                      />
                    );
                  })}
                  <span style={{ marginLeft: '6px', color: '#fafafa', fontWeight: 'bold', fontSize: '0.74rem', fontFamily: 'monospace' }}>
                    {Math.round(((PUZZLE_SEQUENCE || [2, 4, 3, 1, 5]).indexOf(activePuzzle)) / 5 * 100)}%
                  </span>
                </div>
              </div>

              {/* Current Objective */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Current Objective</span>
                <span style={{ fontSize: '0.8rem', color: '#fafafa', fontWeight: 600 }}>
                  {activePuzzle === 1 && "Construct path to green portal"}
                  {activePuzzle === 2 && "Find the missing pattern"}
                  {activePuzzle === 3 && "Prioritize rescue sync sequence"}
                  {activePuzzle === 4 && "Match all holographic cards"}
                  {activePuzzle === 5 && "Track the ball container"}
                </span>
              </div>

              {/* Puzzle Progress */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Puzzle Progress</span>
                <span style={{ fontSize: '0.8rem', color: '#fafafa', fontWeight: 600 }}>
                  {activePuzzle === 1 && `Sandbox elements: ${(puzzleState.p1Items || []).length} / 4`}
                  {activePuzzle === 2 && `Pattern ${puzzleState.p2CurrentTrialIndex + 1} / 5`}
                  {activePuzzle === 3 && `NPCs inspected: ${puzzleState.p3DiscoveredNPCs?.length || 0} / 3`}
                  {activePuzzle === 4 && `Pairs matched: ${puzzleState.p4PairsMatched || 0} / 6`}
                  {activePuzzle === 5 && (puzzleState.p5State === 'success' ? "Assessment Complete" : `Successes: ${puzzleState.p5Successes || 0} / 1`)}
                </span>
              </div>

              {/* Attempts */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Attempts</span>
                <span style={{ fontSize: '0.8rem', color: '#fafafa', fontWeight: 600, fontFamily: 'monospace' }}>
                  {activePuzzle === 1 && (puzzleState.p1Attempts || 0)}
                  {activePuzzle === 2 && (puzzleState.p2IncorrectCount || 0)}
                  {activePuzzle === 3 && (puzzleState.p3HelpCount || 0)}
                  {activePuzzle === 4 && (puzzleState.p4IncorrectAttempts || 0)}
                  {activePuzzle === 5 && (puzzleState.p5IncorrectAttempts || 0)}
                </span>
              </div>

              {/* Correct Answers */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Correct Answers</span>
                <span style={{ fontSize: '0.8rem', color: '#fafafa', fontWeight: 600, fontFamily: 'monospace' }}>
                  {activePuzzle === 1 && (puzzleState.p1Ball?.status === 'success' ? 1 : 0)}
                  {activePuzzle === 2 && (puzzleState.p2Score || 0)}
                  {activePuzzle === 3 && (puzzleState.p3Prioritization ? 1 : 0)}
                  {activePuzzle === 4 && (puzzleState.p4PairsMatched || 0)}
                  {activePuzzle === 5 && (puzzleState.p5Successes || 0)}
                </span>
              </div>


            </div>
          </div>

          {/* Telemetry Actions log */}
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
            <span style={{ fontSize: '0.58rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--accent-cyan)' }}>
              SYSTEM TELEMETRY LOG
            </span>
            <div className="matte-card" style={{
              marginTop: '10px',
              flex: 1,
              background: 'var(--bg-dark)',
              padding: '10px 12px',
              fontFamily: 'monospace',
              fontSize: '0.65rem',
              color: 'var(--text-muted)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              minHeight: '120px',
              maxHeight: '260px',
              overflowY: 'auto',
              textAlign: 'left'
            }}>
              {logLines.map((line, idx) => (
                <div key={idx} style={{ color: idx === 0 ? 'var(--accent-cyan)' : 'var(--text-muted)', lineHeight: '1.3' }}>
                  &gt; {line}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Global CSS animation injected inline */}
      <style>{`
        @keyframes radarSweep {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>

      {/* Hint Modal popup overlay */}
      {showHintModal && (
        <div className="modal-overlay">
          <div className="matte-card modal-content" style={{ padding: '28px', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
            <h3 style={{ fontSize: '1.1rem', color: '#fafafa', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HelpCircle size={18} style={{ color: 'var(--accent-cyan)' }} /> Instruction Advisor
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: '1.5', marginBottom: '20px', textAlign: 'left' }}>
              {hintText}
            </p>
            <button
              onClick={() => setShowHintModal(false)}
              className="cyber-button btn-primary"
              style={{ width: '100%', height: '36px' }}
            >
              CLOSE ADVISOR
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
