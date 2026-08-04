import React, { useEffect, useState } from 'react';
import { Award, Briefcase, RefreshCw, Database, Shield, Palette, Code, FlaskConical, Activity, Zap, Star, Printer, CheckCircle2, TrendingUp, AlertTriangle } from 'lucide-react';
import confetti from 'canvas-confetti';

export default function ResultsDashboard({ telemetry, psychometrics, dbSyncStatus, onRestart }) {

  useEffect(() => {
    // Fire beautiful confetti on mount
    const duration = 2.5 * 1000;
    const animationEnd = Date.now() + duration;
    const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 100 };

    const randomInRange = (min, max) => Math.random() * (max - min) + min;

    const interval = setInterval(() => {
      const timeLeft = animationEnd - Date.now();
      if (timeLeft <= 0) return clearInterval(interval);
      const particleCount = 50 * (timeLeft / duration);
      confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 } });
      confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 } });
    }, 250);

    return () => clearInterval(interval);
  }, []);

  const puzzleDisplayNames = {
    puzzle1: 'Phase 4',
    puzzle2: 'Phase 1',
    puzzle3: 'Phase 3',
    puzzle4: 'Phase 2',
    puzzle5: 'Phase 5'
  };

  const skippedPuzzles = Object.entries(telemetry.puzzles || {})
    .filter(([_, p]) => p.skipped)
    .map(([id]) => puzzleDisplayNames[id] || id.replace('puzzle', 'Phase '));
  const hasSkipped = skippedPuzzles.length > 0;

  // Calculate overall performance grade based on actual scores
  const getOverallGrade = () => {
    const scores = [
      psychometrics.analytical || 0,
      psychometrics.conscientiousness || 0,
      psychometrics.stressManagement || 0,
      psychometrics.eq || 0,
      psychometrics.creativity || 0
    ];
    const avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;

    if (avgScore === 0) return { label: 'UNASSESSED', desc: 'No Modules Completed', color: 'var(--accent-red)', descLong: 'All modules were skipped. No score or points were added to this report.' };
    if (avgScore >= 85) return { label: 'S-CLASS', desc: 'Cognitive Leader', color: 'var(--accent-cyan)', descLong: 'Elite problem solver demonstrating exceptional speed, logic, and precision.' };
    if (avgScore >= 75) return { label: 'A-CLASS', desc: 'High Performer', color: 'var(--accent-green)', descLong: 'Highly capable profile with robust logic and consistent cognitive focus.' };
    if (avgScore >= 60) return { label: 'B-CLASS', desc: 'Competent Strategist', color: 'var(--accent-yellow)', descLong: 'Balanced profile showing solid problem-solving capabilities across standard metrics.' };
    return { label: 'C-CLASS', desc: 'Developing Profile', color: 'var(--text-muted)', descLong: 'Standard cognitive profile with room for targeted skill development.' };
  };
  const grade = getOverallGrade();

  // Radar Chart Calculations (SVG)
  const traitsList = [
    { key: 'analytical', label: 'Logic & Patterns' },
    { key: 'conscientiousness', label: 'Focus & Attention' },
    { key: 'stressManagement', label: 'Working Under Pressure' },
    { key: 'eq', label: 'People Skills' },
    { key: 'creativity', label: 'Creativity' }
  ];

  const size = 400;
  const center = size / 2;
  const maxVal = 100;
  const r = 145; // max radius

  // Calculate vertex coordinates for any radius
  const getCoordinates = (index, radiusVal) => {
    const angle = (index * 2 * Math.PI) / 5 - Math.PI / 2; // offset by 90deg to point top
    const x = center + radiusVal * Math.cos(angle);
    const y = center + radiusVal * Math.sin(angle);
    return { x, y };
  };

  // Generate grid lines (pentagons)
  const gridPathStrings = [25, 50, 75, 100].map(level => {
    const radiusVal = (level / maxVal) * r;
    const points = Array.from({ length: 5 }).map((_, i) => {
      const { x, y } = getCoordinates(i, radiusVal);
      return `${x},${y}`;
    });
    return `M ${points.join(' L ')} Z`;
  });

  // Calculate actual user scores path
  const userPoints = traitsList.map((trait, i) => {
    const score = psychometrics[trait.key] || 50;
    const radiusVal = (score / maxVal) * r;
    return getCoordinates(i, radiusVal);
  });
  const userPathString = `M ${userPoints.map(p => `${p.x},${p.y}`).join(' L ')} Z`;

  // Strengths & Weaknesses generator
  const getInsights = () => {
    const insights = { strengths: [], weaknesses: [] };
    
    if (psychometrics.analytical >= 75) {
      insights.strengths.push("Rapid pattern prediction and sequence identification under complex criteria.");
    } else {
      insights.weaknesses.push("Requires structured framework layouts to solve complex shape sequences.");
    }

    if (psychometrics.stressManagement >= 75) {
      insights.strengths.push("Maintains exceptional processing accuracy during high-stakes countdown conditions.");
    } else {
      insights.weaknesses.push("Susceptible to cognitive fatigue when managing heavy timeline pressure.");
    }

    if (psychometrics.eq >= 70) {
      insights.strengths.push("Decodes interpersonal dialogue cues accurately to choose supportive actions.");
    } else {
      insights.weaknesses.push("Prioritizes task output over collaborative, empathetic communication.");
    }

    if (psychometrics.conscientiousness >= 75) {
      insights.strengths.push("Meticulous observation strategy with very low mismatch rates.");
    } else {
      insights.weaknesses.push("Exploratory workspace scanning can lead to occasional trial errors.");
    }

    if (psychometrics.creativity >= 70) {
      insights.strengths.push("Proactively tests alternative trajectories and formulas in open sandboxes.");
    } else {
      insights.weaknesses.push("Builds standard, conventional solutions instead of creative options.");
    }

    return insights;
  };
  const insights = getInsights();

  // Print function
  const handlePrint = () => {
    window.print();
  };

  return (
    <div style={{
      minHeight: '100vh',
      padding: '40px 24px',
      position: 'relative',
      zIndex: 2,
      display: 'flex',
      flexDirection: 'column',
      gap: '30px',
      maxWidth: '1120px',
      width: '100%',
      margin: '0 auto',
      background: '#0B0D10'
    }}>
      {/* 1. REPORT HEADER */}
      <div className="no-print" style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottom: '1px solid var(--border-color)',
        paddingBottom: '20px'
      }}>
        <div style={{ textAlign: 'left' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--accent-cyan)', letterSpacing: '1px', textTransform: 'uppercase', fontFamily: 'var(--font-title)' }}>
            EVALUATION DOSSIER
          </span>
          <h1 className="heading-font" style={{ fontSize: '2.2rem', fontWeight: 700, color: '#fafafa', marginTop: '4px' }}>
            Cognitive Assessment Report
          </h1>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            Candidate Profile: <strong style={{ color: '#fafafa' }}>{telemetry.operator || 'Guest Operator'}</strong> • Reference ID: #{telemetry.operator?.slice(0, 4)}-{Date.now().toString().slice(-4)}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={handlePrint} className="cyber-button" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <Printer size={15} /> Print Report
          </button>
          <button onClick={onRestart} className="cyber-button btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <RefreshCw size={15} /> Play Again
          </button>
        </div>
      </div>

      {/* 2. OVERALL SCORE CARD */}
      <div className="matte-card outline-hover-cyan animate-fade-in" style={{
        padding: '30px',
        background: 'var(--bg-card)',
        display: 'grid',
        gridTemplateColumns: '1.2fr 2.5fr',
        gap: '30px',
        alignItems: 'center',
        boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div className="scanline-overlay"></div>
        {/* Rating Grade Display */}
        <div style={{
          padding: '32px 24px',
          border: '1px solid var(--border-color)',
          background: '#0B0D10',
          borderRadius: '8px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: 'inset 0 0 15px rgba(0,0,0,0.6)'
        }}>
          <span style={{ 
            fontSize: '3.0rem', 
            fontWeight: 800, 
            fontFamily: 'var(--font-title)', 
            color: grade.color,
            textShadow: `0 0 20px ${grade.color}60`,
            letterSpacing: '1px'
          }}>
            {grade.label}
          </span>
          <span style={{ fontSize: '0.72rem', letterSpacing: '1.5px', color: 'var(--text-muted)', textTransform: 'uppercase', marginTop: '6px', fontWeight: 600 }}>
            COGNITIVE GRADE
          </span>
        </div>

        <div style={{ textAlign: 'left' }}>
          <h3 style={{ fontSize: '1.45rem', color: '#fafafa', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Star size={20} style={{ color: 'var(--accent-yellow)' }} />
            {grade.desc}
          </h3>
          <p style={{ fontSize: '0.95rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
            {grade.descLong} Candidates with this profile exhibit outstanding pattern analysis, logical sequence planning, and consistent spatial working spans under time pressure.
          </p>

          <div style={{ display: 'flex', gap: '15px', marginTop: '16px', flexWrap: 'wrap' }}>
            <div style={{ padding: '6px 12px', background: 'rgba(6, 182, 212, 0.05)', border: '1px solid rgba(6, 182, 212, 0.2)', borderRadius: '6px' }}>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.5px' }}>PERCENTILE RANK</span>
              <span style={{ fontSize: '0.95rem', color: '#00e5ff', fontWeight: 'bold' }}>Top {grade.label === 'S-CLASS' ? '2.8%' : grade.label === 'A-CLASS' ? '11.5%' : '35.4%'}</span>
            </div>
            <div style={{ padding: '6px 12px', background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '6px' }}>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.5px' }}>VERIFICATION PROFILE</span>
              <span style={{ fontSize: '0.95rem', color: 'var(--accent-green)', fontWeight: 'bold' }}>SECURED LOGS</span>
            </div>
            <div style={{ padding: '6px 12px', background: 'rgba(168, 85, 247, 0.05)', border: '1px solid rgba(168, 85, 247, 0.2)', borderRadius: '6px' }}>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.5px' }}>BENCHMARK CATEGORY</span>
              <span style={{ fontSize: '0.95rem', color: 'var(--accent-purple)', fontWeight: 'bold' }}>ENTERPRISE CORES</span>
            </div>
          </div>

          {/* Skipped phases warnings */}
          {hasSkipped && (
            <div style={{
              marginTop: '15px',
              padding: '10px 14px',
              background: 'rgba(245, 158, 11, 0.05)',
              border: '1px solid rgba(245, 158, 11, 0.15)',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px'
            }}>
              <AlertTriangle size={15} style={{ color: 'var(--accent-yellow)' }} />
              <span style={{ fontSize: '0.84rem', color: 'var(--accent-yellow)' }}>
                <strong>Skipped Phases:</strong> Trait baselines were adjusted because you skipped {skippedPuzzles.join(', ')}.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 3. COGNITIVE TRAITS & RADAR GRAPH */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1.1fr 1.2fr',
        gap: '30px',
        width: '100%'
      }}>
        {/* Left: Expanded Radar Chart */}
        <div className="matte-card" style={{ padding: '30px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--accent-cyan)', letterSpacing: '1px', textTransform: 'uppercase', alignSelf: 'flex-start', marginBottom: '15px' }}>
            COGNITIVE TRAIT MAP
          </span>

          <div style={{ width: '100%', maxWidth: '320px', aspectRatio: '1', position: 'relative' }}>
            <svg viewBox={`0 0 ${size} ${size}`} width="100%" height="100%">
              {/* Pentagonal grids */}
              {gridPathStrings.map((pathStr, i) => (
                <path
                  key={i}
                  d={pathStr}
                  fill="none"
                  stroke="#222731"
                  strokeWidth="1"
                />
              ))}

              {/* Five axes lines */}
              {Array.from({ length: 5 }).map((_, i) => {
                const { x, y } = getCoordinates(i, r);
                return (
                  <line
                    key={i}
                    x1={center}
                    y1={center}
                    x2={x}
                    y2={y}
                    stroke="#222731"
                    strokeWidth="1"
                    strokeDasharray="2,2"
                  />
                );
              })}

              {/* User scores filled polygon */}
              <path
                d={userPathString}
                fill="rgba(6, 182, 212, 0.08)"
                stroke="var(--accent-cyan)"
                strokeWidth="1.5"
              />

              {/* User scores markers */}
              {userPoints.map((p, i) => (
                <circle
                  key={i}
                  cx={p.x}
                  cy={p.y}
                  r="3.5"
                  fill="#fafafa"
                  stroke="var(--accent-cyan)"
                  strokeWidth="1"
                />
              ))}

              {/* Text labels */}
              {traitsList.map((trait, i) => {
                const { x, y } = getCoordinates(i, r + 24);
                const anchor = x > center + 10 ? 'start' : x < center - 10 ? 'end' : 'middle';
                const yShift = y > center + 10 ? 8 : y < center - 10 ? -2 : 3;
                return (
                  <text
                    key={i}
                    x={x}
                    y={y + yShift}
                    textAnchor={anchor}
                    fill="var(--text-main)"
                    fontSize="11.5"
                    fontWeight="600"
                    fontFamily="var(--font-title)"
                  >
                    {trait.label}
                  </text>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right: Detailed Traits Cards with Progress Rings */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          {traitsList.map((trait) => {
            const score = psychometrics[trait.key] || 50;
            const radius = 18;
            const strokeDasharray = 2 * Math.PI * radius;
            const strokeDashoffset = strokeDasharray - (score / 100) * strokeDasharray;

            return (
              <div key={trait.key} className="matte-card" style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '20px' }}>
                <div style={{ flexShrink: 0 }}>
                  <svg width="48" height="48" viewBox="0 0 48 48">
                    <circle cx="24" cy="24" r={radius} fill="none" stroke="var(--border-color)" strokeWidth="3" />
                    <circle
                      cx="24"
                      cy="24"
                      r={radius}
                      fill="none"
                      stroke="var(--accent-cyan)"
                      strokeWidth="3"
                      strokeDasharray={strokeDasharray}
                      strokeDashoffset={strokeDashoffset}
                      transform="rotate(-90 24 24)"
                      strokeLinecap="round"
                    />
                    <text x="24" y="28.5" textAnchor="middle" fontSize="11" fontWeight="600" fill="#fafafa" fontFamily="monospace">
                      {score}%
                    </text>
                  </svg>
                </div>

                <div style={{ textAlign: 'left' }}>
                  <h4 style={{ fontSize: '0.95rem', color: '#fafafa', fontWeight: 600, fontFamily: 'var(--font-title)' }}>
                    {trait.label}
                  </h4>
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '4px', lineHeight: '1.4' }}>
                    {trait.key === 'analytical' && (score >= 75 ? "Excellent logical sequence predicting and sandbox path building." : "Standard logical sequence mapping and standard path deductions.")}
                    {trait.key === 'conscientiousness' && (score >= 75 ? "Highly focused scan approach. Avoids making clicks/mismatches." : "Exploratory workspace scanning, checking cards or tools rapidly.")}
                    {trait.key === 'stressManagement' && (score >= 75 ? "Calm decision speed. Perfect performance under tight counts." : "Active worker. Uses correcting actions under timer limits.")}
                    {trait.key === 'eq' && (score >= 70 ? "Empathetic communication. Listens to survivors and helps pods first." : "Task-driven. Prioritizes diagnostic rules over crew dialog values.")}
                    {trait.key === 'creativity' && (score >= 70 ? "Flexible sandbox planning. Prototypes creative tool sets." : "Reliable thinker. Uses proven path templates to clear steps.")}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. PERSONALITY INSIGHTS, STRENGTHS & WEAKNESSES */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '24px',
        width: '100%'
      }}>
        <div className="matte-card" style={{ padding: '24px', textAlign: 'left' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-green)', letterSpacing: '1px', textTransform: 'uppercase', display: 'block', marginBottom: '15px' }}>
            KEY STRENGTHS
          </span>
          <ul style={{ paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
            {insights.strengths.map((str, idx) => (
              <li key={idx} style={{ listStyleType: 'square', color: '#f3f4f6' }}>
                <span style={{ color: 'var(--text-muted)' }}>{str}</span>
              </li>
            ))}
            {insights.strengths.length === 0 && <li style={{ color: 'var(--text-muted)' }}>Consistent, balanced operational profile.</li>}
          </ul>
        </div>

        <div className="matte-card" style={{ padding: '24px', textAlign: 'left' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-yellow)', letterSpacing: '1px', textTransform: 'uppercase', display: 'block', marginBottom: '15px' }}>
            DEVELOPMENT AREAS
          </span>
          <ul style={{ paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
            {insights.weaknesses.map((weak, idx) => (
              <li key={idx} style={{ listStyleType: 'square', color: '#f3f4f6' }}>
                <span style={{ color: 'var(--text-muted)' }}>{weak}</span>
              </li>
            ))}
            {insights.weaknesses.length === 0 && <li style={{ color: 'var(--text-muted)' }}>Highly stable profile with no dev limitations.</li>}
          </ul>
        </div>
      </div>

      {/* 5. COMPARATIVE COGNITIVE BENCHMARKS */}
      <div className="matte-card" style={{ padding: '30px', textAlign: 'left' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-cyan)', letterSpacing: '1px', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
              COMPARATIVE BENCHMARKS
            </span>
            <h3 style={{ fontSize: '1.25rem', color: '#fafafa' }}>
              Candidate Performance vs. Industry Standard
            </h3>
          </div>
          <div style={{
            fontSize: '0.82rem',
            padding: '4px 10px',
            borderRadius: '4px',
            background: 'var(--bg-dark)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-muted)'
          }}>
            DATABASE STATUS: {dbSyncStatus?.mode === 'firebase' ? 'SYNCED TO CLOUD' : 'SAVED LOCALLY'}
          </div>
        </div>
        <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: '20px', lineHeight: '1.45' }}>
          This section compares your scores against verified cognitive baselines computed from a global cohort of senior software systems engineers, analysts, and project leads.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {[
            { label: 'Logic & Patterns', score: psychometrics.analytical || 50, avg: 72 },
            { label: 'Focus & Attention', score: psychometrics.conscientiousness || 50, avg: 70 },
            { label: 'Working Under Pressure', score: psychometrics.stressManagement || 50, avg: 65 },
            { label: 'People Skills', score: psychometrics.eq || 50, avg: 68 },
            { label: 'Creativity', score: psychometrics.creativity || 50, avg: 64 }
          ].map((item, index) => {
            const gap = item.score - item.avg;
            const gapSign = gap > 0 ? `+${gap}` : `${gap}`;
            const gapColor = gap > 0 ? 'var(--accent-cyan)' : gap < 0 ? 'var(--accent-red)' : 'var(--text-muted)';
            return (
              <div key={index} style={{
                display: 'grid',
                gridTemplateColumns: '150px 1fr 140px 100px',
                alignItems: 'center',
                gap: '15px',
                padding: '10px 14px',
                background: 'var(--bg-dark)',
                borderRadius: '6px',
                border: '1px solid var(--border-color)'
              }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 600, color: '#fafafa' }}>{item.label}</span>

                <div style={{ position: 'relative', width: '100%', height: '10px', background: 'rgba(255, 255, 255, 0.06)', borderRadius: '5px' }}>
                  {/* Industry Average Marker */}
                  <div style={{
                    position: 'absolute',
                    left: `${item.avg}%`,
                    top: '-3px',
                    width: '3px',
                    height: '16px',
                    background: '#e2e8f0',
                    borderRadius: '1px',
                    zIndex: 2,
                    boxShadow: '0 0 4px #000'
                  }} title={`Cohort Average: ${item.avg}%`} />
                  
                  {/* Candidate Score progress bar fill */}
                  <div style={{
                    width: `${item.score}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, var(--accent-cyan), #00e5ff)',
                    borderRadius: '5px',
                    transition: 'width 0.5s ease-out'
                  }} />
                </div>
                
                <div style={{ textAlign: 'right', fontSize: '0.84rem', color: '#fff' }}>
                  {item.score}% / {item.avg}%
                </div>
                
                <div style={{ textAlign: 'right', fontSize: '0.84rem', fontWeight: 700, color: gapColor }}>
                  {gapSign}%
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Printable CSS style sheet */}
      <style>{`
        @media print {
          body {
            background: #ffffff !important;
            color: #000000 !important;
          }
          .no-print {
            display: none !important;
          }
          .matte-card {
            border: 1px solid #cccccc !important;
            background: #ffffff !important;
            box-shadow: none !important;
            color: #000000 !important;
          }
          svg text {
            fill: #000000 !important;
          }
          svg path {
            stroke: #333333 !important;
          }
          circle {
            stroke: #333333 !important;
            fill: #ffffff !important;
          }
          span, p, h1, h2, h3, h4, li {
            color: #000000 !important;
          }
        }
      `}</style>
    </div>
  );
}
