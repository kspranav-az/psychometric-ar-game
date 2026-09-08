import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Award, Briefcase, RefreshCw, Database, Shield, Palette, Code, FlaskConical, Activity, Zap, Star, Printer, CheckCircle2, TrendingUp, AlertTriangle } from 'lucide-react';
import confetti from 'canvas-confetti';

export default function ResultsDashboard({ telemetry, psychometrics, dbSyncStatus, onRestart }) {
  const { t } = useTranslation();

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
    puzzle1: t('results.phases.phase4'),
    puzzle2: t('results.phases.phase1'),
    puzzle3: t('results.phases.phase3'),
    puzzle4: t('results.phases.phase2'),
    puzzle5: t('results.phases.phase5')
  };

  const skippedPuzzles = Object.entries(telemetry.puzzles || {})
    .filter(([_, p]) => p.skipped)
    .map(([id]) => puzzleDisplayNames[id] || id.replace('puzzle', t('results.phases.prefix')));
  const hasSkipped = skippedPuzzles.length > 0;

  // Calculate overall performance grade based on actual scores
  const grade = (() => {
    const scores = [
      psychometrics.analytical || 0,
      psychometrics.conscientiousness || 0,
      psychometrics.stressManagement || 0,
      psychometrics.eq || 0,
      psychometrics.creativity || 0
    ];
    const avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;

    if (avgScore === 0) return { 
      key: 'unassessed',
      label: t('results.grade.unassessed.label'), 
      desc: t('results.grade.unassessed.desc'), 
      color: 'var(--accent-red)', 
      descLong: t('results.grade.unassessed.descLong'),
      descDetails: t('results.grade.unassessed.descDetails')
    };
    if (avgScore >= 85) return { 
      key: 'sClass',
      label: t('results.grade.sClass.label'), 
      desc: t('results.grade.sClass.desc'), 
      color: 'var(--accent-cyan)', 
      descLong: t('results.grade.sClass.descLong'),
      descDetails: t('results.grade.sClass.descDetails')
    };
    if (avgScore >= 75) return { 
      key: 'aClass',
      label: t('results.grade.aClass.label'), 
      desc: t('results.grade.aClass.desc'), 
      color: 'var(--accent-green)', 
      descLong: t('results.grade.aClass.descLong'),
      descDetails: t('results.grade.aClass.descDetails')
    };
    if (avgScore >= 60) return { 
      key: 'bClass',
      label: t('results.grade.bClass.label'), 
      desc: t('results.grade.bClass.desc'), 
      color: 'var(--accent-yellow)', 
      descLong: t('results.grade.bClass.descLong'),
      descDetails: t('results.grade.bClass.descDetails')
    };
    return { 
      key: 'cClass',
      label: t('results.grade.cClass.label'), 
      desc: t('results.grade.cClass.desc'), 
      color: 'var(--text-muted)', 
      descLong: t('results.grade.cClass.descLong'),
      descDetails: t('results.grade.cClass.descDetails')
    };
  })();

  // Radar Chart Calculations (SVG)
  const traitsList = [
    { key: 'analytical', label: t('results.traits.analytical.label') },
    { key: 'conscientiousness', label: t('results.traits.conscientiousness.label') },
    { key: 'stressManagement', label: t('results.traits.stressManagement.label') },
    { key: 'eq', label: t('results.traits.eq.label') },
    { key: 'creativity', label: t('results.traits.creativity.label') }
  ];

  const widthSize = 480;
  const heightSize = 400;
  const centerX = widthSize / 2;
  const centerY = heightSize / 2;
  const maxVal = 100;
  const r = 115; // max radius

  // Calculate vertex coordinates for any radius
  const getCoordinates = (index, radiusVal) => {
    const angle = (index * 2 * Math.PI) / 5 - Math.PI / 2; // offset by 90deg to point top
    const x = centerX + radiusVal * Math.cos(angle);
    const y = centerY + radiusVal * Math.sin(angle);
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
      insights.strengths.push(t('results.insights.analyticalStrength'));
    } else {
      insights.weaknesses.push(t('results.insights.analyticalWeakness'));
    }

    if (psychometrics.stressManagement >= 75) {
      insights.strengths.push(t('results.insights.stressStrength'));
    } else {
      insights.weaknesses.push(t('results.insights.stressWeakness'));
    }

    if (psychometrics.eq >= 70) {
      insights.strengths.push(t('results.insights.eqStrength'));
    } else {
      insights.weaknesses.push(t('results.insights.eqWeakness'));
    }

    if (psychometrics.conscientiousness >= 75) {
      insights.strengths.push(t('results.insights.conscientiousnessStrength'));
    } else {
      insights.weaknesses.push(t('results.insights.conscientiousnessWeakness'));
    }

    if (psychometrics.creativity >= 70) {
      insights.strengths.push(t('results.insights.creativityStrength'));
    } else {
      insights.weaknesses.push(t('results.insights.creativityWeakness'));
    }

    return insights;
  };
  const insights = getInsights();

  // Print function
  const handlePrint = () => {
    window.print();
  };

  const gradeScale = [
    { key: 'sClass', shortKey: 's' },
    { key: 'aClass', shortKey: 'a' },
    { key: 'bClass', shortKey: 'b' },
    { key: 'cClass', shortKey: 'c' }
  ];

  return (
    <div className="results-scale" style={{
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
        gap: '24px',
        borderBottom: '1px solid var(--border-color)',
        paddingBottom: '20px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'left', flex: 1, minWidth: 0 }}>
          <img
            src="/zetheta-mark.svg"
            alt="Zetheta"
            className="zetheta-mark zetheta-mark-subtle no-print"
            style={{ height: '38px', width: 'auto', display: 'block' }}
          />
          <div>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--accent-cyan)', letterSpacing: '1px', textTransform: 'uppercase', fontFamily: 'var(--font-title)' }}>
            {t('results.header.badge')}
          </span>
          <h1 className="heading-font" style={{ fontSize: '1.85rem', fontWeight: 700, color: '#fafafa', marginTop: '4px' }}>
            {t('results.header.title')}
          </h1>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            {t('results.header.profileLabel')} <strong style={{ color: '#fafafa' }}>{telemetry.operator || t('results.header.guestOperator')}</strong> • {t('results.header.referenceId')}{telemetry.operator?.slice(0, 4)}-{Date.now().toString().slice(-4)}
          </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexShrink: 0 }}>
          <button 
            onClick={() => {
              const text = encodeURIComponent(t('results.header.shareText', { label: grade.label, desc: grade.desc }));
              const url = encodeURIComponent(window.location.origin);
              window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${url}`, '_blank');
            }} 
            className="cyber-button" 
            style={{ 
              display: 'inline-flex', 
              alignItems: 'center', 
              gap: '8px',
              borderColor: '#0a66c2',
              color: '#0a66c2',
              background: 'rgba(10, 102, 194, 0.05)'
            }}
          >
            <Star size={15} style={{ fill: '#0a66c2' }} /> {t('results.header.shareLinkedIn')}
          </button>
          <button onClick={handlePrint} className="cyber-button" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <Printer size={15} /> {t('results.header.printReport')}
          </button>
          <button onClick={onRestart} className="cyber-button btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <RefreshCw size={15} /> {t('results.header.playAgain')}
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
          padding: '24px 16px',
          border: '1px solid var(--border-color)',
          background: '#0B0D10',
          borderRadius: '8px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: 'inset 0 0 15px rgba(0,0,0,0.6)',
          gap: '8px',
          minWidth: '150px'
        }}>
          <span style={{
            fontSize: grade.label.length > 8 ? '1.9rem' : '3.0rem',
            fontWeight: 800,
            fontFamily: 'var(--font-title)',
            color: grade.color,
            textShadow: `0 0 20px ${grade.color}60`,
            letterSpacing: '1px',
            lineHeight: 1,
            whiteSpace: 'nowrap'
          }}>
            {grade.label}
          </span>
          <span style={{ fontSize: '0.62rem', letterSpacing: '1.5px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
            {t('results.grade.title')}
          </span>
          
          {/* Visual Range Indicator Scale */}
          <div style={{
            display: 'flex',
            gap: '4px',
            marginTop: '12px',
            fontSize: '0.58rem',
            fontFamily: 'var(--font-title)',
            borderTop: '1px solid var(--border-color)',
            paddingTop: '10px',
            width: '100%',
            justifyContent: 'center'
          }}>
            {gradeScale.map(g => {
              const isUserGrade = g.key === grade.key;
              return (
                <span 
                  key={g.key} 
                  style={{ 
                    padding: '2px 5px', 
                    borderRadius: '3px',
                    background: isUserGrade ? grade.color : 'rgba(255,255,255,0.03)',
                    color: isUserGrade ? '#0B0D10' : 'var(--text-muted)',
                    fontWeight: isUserGrade ? 'bold' : 'normal',
                    opacity: isUserGrade ? 1 : 0.4
                  }}
                  title={t(`results.grade.scale.${g.shortKey}`)}
                >
                  {t(`results.grade.${g.key}.short`)}
                </span>
              );
            })}
          </div>
          <span style={{ fontSize: '0.58rem', color: 'var(--text-muted)', fontStyle: 'italic', marginTop: '2px' }}>
            {t('results.grade.scaleLabel')}
          </span>
        </div>

        <div style={{ textAlign: 'left' }}>
          <h3 style={{ fontSize: '1.45rem', color: '#fafafa', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Star size={20} style={{ color: 'var(--accent-yellow)' }} />
            {grade.desc}
          </h3>
          <p style={{ fontSize: '0.95rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
            {grade.descLong} {grade.descDetails}
          </p>

          <div style={{ display: 'flex', gap: '15px', marginTop: '16px', flexWrap: 'wrap' }}>
            <div style={{ padding: '6px 12px', background: 'rgba(6, 182, 212, 0.05)', border: '1px solid rgba(6, 182, 212, 0.2)', borderRadius: '6px' }}>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('results.metrics.percentileRank')}</span>
              <span style={{ fontSize: '0.95rem', color: '#00e5ff', fontWeight: 'bold' }}>{t('results.grade.percentile', { rank: grade.key === 'sClass' ? '2.8%' : grade.key === 'aClass' ? '11.5%' : '35.4%' })}</span>
            </div>
            <div style={{ padding: '6px 12px', background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '6px' }}>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('results.metrics.verificationProfile')}</span>
              <span style={{ fontSize: '0.95rem', color: 'var(--accent-green)', fontWeight: 'bold' }}>{t('results.metrics.securedLogs')}</span>
            </div>
            <div style={{ padding: '6px 12px', background: 'rgba(168, 85, 247, 0.05)', border: '1px solid rgba(168, 85, 247, 0.2)', borderRadius: '6px' }}>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('results.metrics.benchmarkCategory')}</span>
              <span style={{ fontSize: '0.95rem', color: 'var(--accent-purple)', fontWeight: 'bold' }}>{t('results.metrics.enterpriseCores')}</span>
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
                <strong>{t('results.skippedPhases.title')}</strong> {t('results.skippedPhases.message', { phases: skippedPuzzles.join(', ') })}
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
            {t('results.radar.title')}
          </span>

          <div style={{ width: '100%', maxWidth: '380px', aspectRatio: '480 / 400', position: 'relative' }}>
            <svg viewBox={`0 0 ${widthSize} ${heightSize}`} width="100%" height="100%">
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
                    x1={centerX}
                    y1={centerY}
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
                const anchor = x > centerX + 10 ? 'start' : x < centerX - 10 ? 'end' : 'middle';
                const yShift = y > centerY + 10 ? 8 : y < centerY - 10 ? -2 : 3;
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
                    {trait.key === 'analytical' && (score >= 75 ? t('results.traits.analytical.high') : t('results.traits.analytical.low'))}
                    {trait.key === 'conscientiousness' && (score >= 75 ? t('results.traits.conscientiousness.high') : t('results.traits.conscientiousness.low'))}
                    {trait.key === 'stressManagement' && (score >= 75 ? t('results.traits.stressManagement.high') : t('results.traits.stressManagement.low'))}
                    {trait.key === 'eq' && (score >= 70 ? t('results.traits.eq.high') : t('results.traits.eq.low'))}
                    {trait.key === 'creativity' && (score >= 70 ? t('results.traits.creativity.high') : t('results.traits.creativity.low'))}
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
            {t('results.insights.strengthsTitle')}
          </span>
          <ul style={{ paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
            {insights.strengths.map((str, idx) => (
              <li key={idx} style={{ listStyleType: 'square', color: '#f3f4f6' }}>
                <span style={{ color: 'var(--text-muted)' }}>{str}</span>
              </li>
            ))}
            {insights.strengths.length === 0 && <li style={{ color: 'var(--text-muted)' }}>{t('results.insights.noStrengths')}</li>}
          </ul>
        </div>

        <div className="matte-card" style={{ padding: '24px', textAlign: 'left' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-yellow)', letterSpacing: '1px', textTransform: 'uppercase', display: 'block', marginBottom: '15px' }}>
            {t('results.insights.developmentTitle')}
          </span>
          <ul style={{ paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
            {insights.weaknesses.map((weak, idx) => (
              <li key={idx} style={{ listStyleType: 'square', color: '#f3f4f6' }}>
                <span style={{ color: 'var(--text-muted)' }}>{weak}</span>
              </li>
            ))}
            {insights.weaknesses.length === 0 && <li style={{ color: 'var(--text-muted)' }}>{t('results.insights.noWeaknesses')}</li>}
          </ul>
        </div>
      </div>

      {/* 5. COMPARATIVE COGNITIVE BENCHMARKS */}
      <div className="matte-card" style={{ padding: '30px', textAlign: 'left' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-cyan)', letterSpacing: '1px', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
              {t('results.benchmarks.title')}
            </span>
            <h3 style={{ fontSize: '1.25rem', color: '#fafafa' }}>
              {t('results.benchmarks.subtitle')}
            </h3>
          </div>
          <div style={{
            fontSize: '0.82rem',
            padding: '6px 12px',
            borderRadius: '6px',
            background: 'rgba(16, 185, 129, 0.05)',
            border: '1px solid rgba(16, 185, 129, 0.2)',
            color: 'var(--accent-green)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontWeight: 500
          }}>
            <CheckCircle2 size={14} />
            <span>
              {dbSyncStatus?.loading 
                ? t('results.benchmarks.sync.saving')
                : dbSyncStatus?.mode === 'firebase' 
                  ? t('results.benchmarks.sync.cloud')
                  : t('results.benchmarks.sync.local')}
            </span>
          </div>
        </div>
        <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: '20px', lineHeight: '1.45' }}>
          {t('results.benchmarks.description')}
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {[
            { label: t('results.traits.analytical.label'), score: psychometrics.analytical || 50, avg: 72 },
            { label: t('results.traits.conscientiousness.label'), score: psychometrics.conscientiousness || 50, avg: 70 },
            { label: t('results.traits.stressManagement.label'), score: psychometrics.stressManagement || 50, avg: 65 },
            { label: t('results.traits.eq.label'), score: psychometrics.eq || 50, avg: 68 },
            { label: t('results.traits.creativity.label'), score: psychometrics.creativity || 50, avg: 64 }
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
                  }} title={t('results.benchmarks.cohortAverage', { avg: item.avg })} />
                  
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

      {/* 6. EMAIL REPORT TO CANDIDATE */}
      <div className="matte-card no-print" style={{
        padding: '30px',
        background: 'var(--bg-card)',
        textAlign: 'left',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px'
      }}>
        <h4 style={{ fontSize: '1.05rem', color: '#fafafa', display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
          <span>📧</span> {t('results.email.title')}
        </h4>
        <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: 0 }}>
          {t('results.email.description')}
        </p>
        
        <form 
          onSubmit={(e) => {
            e.preventDefault();
            const email = e.target.email.value;
            if (!email) return;
            alert(t('results.email.successAlert', { email }));
            e.target.reset();
          }} 
          style={{ display: 'flex', gap: '10px', marginTop: '4px', maxWidth: '500px' }}
        >
          <input 
            name="email"
            type="email" 
            required 
            placeholder={t('results.email.placeholder')}
            className="cyber-input"
            style={{ 
              flex: 1, 
              background: 'var(--bg-dark)', 
              border: '1px solid var(--border-color)', 
              borderRadius: '6px', 
              color: '#fff', 
              padding: '8px 12px',
              fontSize: '0.86rem'
            }} 
          />
          <button type="submit" className="cyber-button btn-primary" style={{ padding: '8px 16px', fontSize: '0.86rem' }}>
            {t('results.email.sendButton')}
          </button>
        </form>
      </div>

      {/* 7. POWERED BY FOOTER */}
      <div className="zetheta-powered zetheta-screen-only" style={{
        justifyContent: 'center',
        padding: '22px 0 6px',
        borderTop: '1px solid var(--border-color)',
        marginTop: '8px'
      }}>
        <img
          src="/zetheta-mark.svg"
          alt=""
          aria-hidden="true"
          className="zetheta-mark"
          style={{ height: '24px', width: 'auto' }}
        />
        <div>
          <span className="zetheta-powered-caption">Powered by</span>
          <span className="zetheta-powered-word">ZETHETA</span>
        </div>
      </div>

      {/* Print-only footer: official full-color lockup on white paper */}
      <div className="zetheta-print-only" style={{
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 0 8px',
        borderTop: '1px solid #dddddd',
        marginTop: '16px',
        gap: '8px'
      }}>
        <img
          src="/zetheta-logo.svg"
          alt="Zetheta"
          style={{ height: '30px', width: 'auto' }}
        />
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
          .zetheta-screen-only {
            display: none !important;
          }
          .zetheta-print-only {
            display: flex !important;
          }
          .matte-card {
            border: 1px solid #cccccc !important;
            background: #ffffff !important;
            boxShadow: none !important;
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
