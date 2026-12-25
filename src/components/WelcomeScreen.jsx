import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, Cpu, HelpCircle, Activity, Eye, EyeOff, Shield, Zap, ChevronRight, Check, Trophy, ArrowLeft } from 'lucide-react';
import i18n from '../i18n';
import EventLeaveControl from './EventLeaveControl';
import { loadSession, isAllowedReturnUrl } from '../session';

export default function WelcomeScreen({ onStart, startError, onOpenMyData }) {
  const { t } = useTranslation();
  // Password login/register are local-dev only. In zetheta mode (default,
  // production) login happens via the Zetheta platform redirecting to
  // /auth/login?token=..., which sets a session cookie; this app only
  // restores the session and offers guest play.
  const LOCAL_AUTH = (import.meta.env.VITE_AUTH_MODE || 'zetheta') === 'local';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState(LOCAL_AUTH ? 'login' : 'guest'); // 'login' | 'register' | 'guest'
  const [showPassword, setShowPassword] = useState(false);
  const [playMode] = useState('sandbox'); // Fixed to standard 2D simulator mode
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);
  const [sessionUser, setSessionUser] = useState(null); // restored via GET /auth/me
  const [serverAuthMode, setServerAuthMode] = useState(null); // from GET /api_status (auth_mode)
  const [eventBoard, setEventBoard] = useState(null); // Zeckathon event leaderboard (/api/events/:id/leaderboard)
  const [returnOrigin, setReturnOrigin] = useState(null); // allowed "Back to Zeckathon" origin (GET /api/status)
  const [launchError, setLaunchError] = useState(null); // { returnParam } when a Zeckathon launch failed (?src=zeckathon)

  const canvasRef = useRef(null);
  useEffect(() => { if (startError) setError(t(`welcome.errors.${startError}`)); }, [startError, t]);
  const langDropdownRef = useRef(null);

  // Session restore: show the logged-in name when a valid session cookie exists.
  useEffect(() => {
    let cancelled = false;
    loadSession().then((user) => {
      if (!cancelled && user) {
        setSessionUser(user);
      }
    });
    return () => { cancelled = true; };
  }, []);

  // Backend auth mode (zetheta | local | oauth) — drives the OAuth login button.
  useEffect(() => {
    let cancelled = false;
    fetch('/api/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.auth_mode) {
          setServerAuthMode(data.auth_mode);
        }
        if (!cancelled && data?.zeckathon_return_origin) {
          setReturnOrigin(data.zeckathon_return_origin);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Event mode (Zeckathon): sessions launched via /auth/zeckathon carry eventId.
  // Feed the in-game standings from the public leaderboard endpoint (30 s poll).
  const eventId = sessionUser?.eventId;
  useEffect(() => {
    if (!eventId) { setEventBoard(null); return undefined; }
    let cancelled = false;
    const load = () => fetch(`/api/events/${encodeURIComponent(eventId)}/leaderboard`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled && data?.event) setEventBoard(data); })
      .catch(() => {});
    load();
    const timer = setInterval(load, 30_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [eventId]);

  // Event-mode (Zeckathon) launch failures arrive as ?error=<code> on /login —
  // show a "rejoin from the Zeckathon page" style message, never a dead end.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('error');
    if (!code) return;
    const key = `welcome.errors.zeckathon_${code}`;
    setError(t(key) === key ? t('welcome.errors.zeckathon_generic') : t(key));
    // Launch failures (src=zeckathon) get a way back. `return` is only present
    // when the server verified the launch token; it is re-checked against the
    // allowed origin before use (A5).
    if (params.get('src') === 'zeckathon') {
      setLaunchError({ returnParam: params.get('return') });
    }
    window.history.replaceState({}, '', window.location.pathname);
  }, [t]);

  useEffect(() => {
    // Close language dropdown when clicking outside
    const handleClickOutside = (e) => {
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target)) {
        setLangDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Immersive canvas background drawing
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationFrameId;

    const resize = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    // Node setup for node network
    const nodeCount = 50;
    const nodes = [];
    for (let i = 0; i < nodeCount; i++) {
      nodes.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        radius: Math.random() * 2 + 1
      });
    }

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const width = canvas.width;
      const height = canvas.height;

      // 1. Subtle drifting blueprint grid lines
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.022)';
      ctx.lineWidth = 1;
      const gridSize = 48;
      for (let x = 0; x < width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // 2. Soft radial gradient glow in the center
      const gradient = ctx.createRadialGradient(
        width / 2, height / 2, 20,
        width / 2, height / 2, Math.max(width, height) * 0.65
      );
      gradient.addColorStop(0, 'rgba(6, 182, 212, 0.05)');
      gradient.addColorStop(0.5, 'rgba(168, 85, 247, 0.015)');
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      // 3. Node network nodes & connecting link lines
      for (let i = 0; i < nodeCount; i++) {
        const node = nodes[i];
        node.x += node.vx;
        node.y += node.vy;

        // Bounce boundary check
        if (node.x < 0 || node.x > width) node.vx *= -1;
        if (node.y < 0 || node.y > height) node.vy *= -1;

        // Draw node particle
        ctx.fillStyle = 'rgba(6, 182, 212, 0.2)';
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fill();

        // Draw connecting vectors
        for (let j = i + 1; j < nodeCount; j++) {
          const other = nodes[j];
          const dist = Math.hypot(node.x - other.x, node.y - other.y);
          if (dist < 160) {
            const alpha = (1 - dist / 160) * 0.085;
            ctx.strokeStyle = `rgba(6, 182, 212, ${alpha})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(node.x, node.y);
            ctx.lineTo(other.x, other.y);
            ctx.stroke();
          }
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim()) {
      setError(mode === 'guest' ? t('welcome.errors.emptyFullName') : t('welcome.errors.emptyUsername'));
      return;
    }
    if (mode !== 'guest' && !password.trim()) {
      setError(t('welcome.errors.emptyPassword'));
      return;
    }
    setError('');
    setSuccessMessage('');

    if (mode === 'guest') {
      setLoading(true);
      try {
        const response = await fetch('/api/auth/guest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ username: username.trim() })
        });
        let data = {};
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
          data = await response.json();
        }
        if (!response.ok) {
          throw new Error(data.error || t('welcome.errors.serverError', { status: response.status }));
        }
        setLoading(false);
        onStart({ username: username.trim(), playMode });
      } catch (err) {
        setError(err.message);
        setLoading(false);
      }
      return;
    }

    setLoading(true);

    try {
      const endpoint = mode === 'login' ? 'login' : 'register';
      const response = await fetch(`/api/auth/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          username: username.trim(),
          password: password
        })
      });

      let data = {};
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        data = await response.json();
      }

      if (!response.ok) {
        throw new Error(data.error || t('welcome.errors.serverError', { status: response.status }));
      }

      if (mode === 'login') {
        // Session cookie is set by the server; nothing to store client-side.
        setLoading(false);
        onStart({ username: username.trim(), playMode });
      } else {
        setSuccessMessage(t('welcome.form.successMessage'));
        setMode('login');
        setPassword('');
        setLoading(false);
      }
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const handleContinueSession = () => {
    if (sessionUser) {
      onStart({ username: sessionUser.username, playMode });
    }
  };

  const handleSignOut = async () => {
    try {
      await fetch('/auth/logout', { method: 'POST', credentials: 'include' });
    } catch (e) {
      // Session may already be gone; clear local state regardless.
    }
    setSessionUser(null);
  };

  return (
    <div className="welcome-container">
      {/* Immersive animated background backplane */}
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          zIndex: 1,
          pointerEvents: 'none'
        }}
      />
      <div className="scanline-overlay"></div>

      {/* Top bar: Zetheta branding left, language switcher right */}
      <div className="welcome-header">
        <div className="zetheta-powered">
          <img
            src="/zetheta-mark.svg"
            alt="Zetheta"
            className="zetheta-mark"
            style={{ height: '34px', width: 'auto', display: 'block' }}
          />
          <span className="zetheta-powered-word">ZETHETA</span>
        </div>

        <div
          ref={langDropdownRef}
          style={{ position: 'relative', zIndex: 10 }}
        >
        <button
          type="button"
          onClick={() => setLangDropdownOpen(prev => !prev)}
          className="cyber-button outline-hover-cyan"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '8px 14px',
            fontSize: '0.82rem',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            background: 'rgba(6, 182, 212, 0.05)',
            borderColor: 'rgba(6, 182, 212, 0.2)'
          }}
          aria-label={t('welcome.language.label')}
        >
          <Globe size={16} style={{ color: 'var(--accent-cyan)' }} />
          <span>{i18n.language?.toUpperCase()}</span>
        </button>

        {langDropdownOpen && (
          <div
            className="matte-card"
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              right: 0,
              minWidth: '150px',
              padding: '6px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              background: 'rgba(11, 13, 16, 0.95)',
              borderColor: 'rgba(6, 182, 212, 0.25)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
              animation: 'fadeIn 0.15s ease-out'
            }}
          >
            {[
              { code: 'en', name: t('welcome.language.en') },
              { code: 'hi', name: t('welcome.language.hi') },
              { code: 'es', name: t('welcome.language.es') },
              { code: 'gu', name: t('welcome.language.gu') }
            ].map((lang) => {
              const isActive = i18n.language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    i18n.changeLanguage(lang.code);
                    setLangDropdownOpen(false);
                  }}
                  className="cyber-button outline-hover-cyan"
                  style={{
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    fontSize: '0.8rem',
                    textAlign: 'left',
                    background: isActive ? 'rgba(6, 182, 212, 0.12)' : 'transparent',
                    borderColor: isActive ? 'rgba(6, 182, 212, 0.4)' : 'transparent',
                    color: isActive ? '#fff' : 'var(--text-muted)'
                  }}
                >
                  <span>{lang.name}</span>
                  {isActive && <Check size={14} style={{ color: 'var(--accent-cyan)' }} />}
                </button>
              );
            })}
          </div>
        )}
      </div>
      </div>

      <div className="welcome-main">
      <div className="welcome-grid">
        
        {/* LEFT COLUMN: BRANDING & BRIEFING DETAILS */}
        <div className="welcome-branding">
          <div style={{ maxWidth: '680px', width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div>
              <span style={{
                fontSize: '0.82rem',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '1.5px',
                color: 'var(--accent-cyan)',
                background: 'rgba(6, 182, 212, 0.05)',
                border: '1px solid rgba(6, 182, 212, 0.15)',
                padding: '4px 10px',
                borderRadius: '4px',
                fontFamily: 'var(--font-title)'
              }}>
                {t('welcome.badge')}
              </span>
              <h1 className="welcome-hero heading-font">
                {t('welcome.title')}
              </h1>
              <p className="welcome-description">
                {t('welcome.description')}
              </p>
            </div>

            {/* Systems list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '15px' }}>
              {/* Phase 1 */}
              <div style={{
                display: 'flex',
                gap: '12px',
                padding: '12px',
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.04)',
                borderRadius: '8px',
                alignItems: 'center'
              }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '6px',
                  background: 'rgba(6, 182, 212, 0.1)',
                  border: '1px solid rgba(6, 182, 212, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-cyan)',
                  flexShrink: 0
                }}>
                  <Cpu size={20} />
                </div>
                <div style={{ flex: 1, textAlign: 'left' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.9rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>{t('welcome.phases.0.title')}</strong>
                    <span style={{ fontSize: '0.62rem', color: 'var(--accent-cyan)', background: 'rgba(6, 182, 212, 0.1)', padding: '2px 6px', borderRadius: '3px', fontWeight: 600 }}>{t('welcome.phases.0.tag')}</span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '2px 0 0 0', lineHeight: 1.3 }}>{t('welcome.phases.0.description')}</p>
                </div>
              </div>

              {/* Phase 2 */}
              <div style={{
                display: 'flex',
                gap: '12px',
                padding: '12px',
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.04)',
                borderRadius: '8px',
                alignItems: 'center'
              }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '6px',
                  background: 'rgba(168, 85, 247, 0.1)',
                  border: '1px solid rgba(168, 85, 247, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-purple)',
                  flexShrink: 0
                }}>
                  <HelpCircle size={20} />
                </div>
                <div style={{ flex: 1, textAlign: 'left' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.9rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>{t('welcome.phases.1.title')}</strong>
                    <span style={{ fontSize: '0.62rem', color: 'var(--accent-purple)', background: 'rgba(168, 85, 247, 0.1)', padding: '2px 6px', borderRadius: '3px', fontWeight: 600 }}>{t('welcome.phases.1.tag')}</span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '2px 0 0 0', lineHeight: 1.3 }}>{t('welcome.phases.1.description')}</p>
                </div>
              </div>

              {/* Phase 3 */}
              <div style={{
                display: 'flex',
                gap: '12px',
                padding: '12px',
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.04)',
                borderRadius: '8px',
                alignItems: 'center'
              }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '6px',
                  background: 'rgba(16, 185, 129, 0.1)',
                  border: '1px solid rgba(16, 185, 129, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-green)',
                  flexShrink: 0
                }}>
                  <Activity size={20} />
                </div>
                <div style={{ flex: 1, textAlign: 'left' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.9rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>{t('welcome.phases.2.title')}</strong>
                    <span style={{ fontSize: '0.62rem', color: 'var(--accent-green)', background: 'rgba(16, 185, 129, 0.1)', padding: '2px 6px', borderRadius: '3px', fontWeight: 600 }}>{t('welcome.phases.2.tag')}</span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '2px 0 0 0', lineHeight: 1.3 }}>{t('welcome.phases.2.description')}</p>
                </div>
              </div>

              {/* Phase 4 */}
              <div style={{
                display: 'flex',
                gap: '12px',
                padding: '12px',
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.04)',
                borderRadius: '8px',
                alignItems: 'center'
              }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '6px',
                  background: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-yellow)',
                  flexShrink: 0
                }}>
                  <Zap size={20} />
                </div>
                <div style={{ flex: 1, textAlign: 'left' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.9rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>{t('welcome.phases.3.title')}</strong>
                    <span style={{ fontSize: '0.62rem', color: 'var(--accent-yellow)', background: 'rgba(245, 158, 11, 0.1)', padding: '2px 6px', borderRadius: '3px', fontWeight: 600 }}>{t('welcome.phases.3.tag')}</span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '2px 0 0 0', lineHeight: 1.3 }}>{t('welcome.phases.3.description')}</p>
                </div>
              </div>

              {/* Phase 5 */}
              <div style={{
                display: 'flex',
                gap: '12px',
                padding: '12px',
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid rgba(255, 255, 255, 0.04)',
                borderRadius: '8px',
                alignItems: 'center'
              }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '6px',
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-red)',
                  flexShrink: 0
                }}>
                  <Shield size={20} />
                </div>
                <div style={{ flex: 1, textAlign: 'left' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.9rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>{t('welcome.phases.4.title')}</strong>
                    <span style={{ fontSize: '0.62rem', color: 'var(--accent-red)', background: 'rgba(239, 68, 68, 0.1)', padding: '2px 6px', borderRadius: '3px', fontWeight: 600 }}>{t('welcome.phases.4.tag')}</span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '2px 0 0 0', lineHeight: 1.3 }}>{t('welcome.phases.4.description')}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: PREMIUM ONBOARDING FORM CARD */}
        <div className="welcome-card matte-card outline-hover-cyan" style={{ maxWidth: '550px', width: '100%' }}>
          {/* Form Header */}
          <h2>
            {mode === 'login' && t('welcome.form.loginTitle')}
            {mode === 'register' && t('welcome.form.registerTitle')}
            {mode === 'guest' && t('welcome.form.guestTitle')}
          </h2>
          <p>
            {mode === 'login' && t('welcome.form.loginSubtitle')}
            {mode === 'register' && t('welcome.form.registerSubtitle')}
            {mode === 'guest' && t('welcome.form.guestSubtitle')}
          </p>

          {/* Duration and what is scored */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.82rem',
            color: 'var(--accent-cyan)',
            background: 'rgba(6, 182, 212, 0.05)',
            border: '1px solid rgba(6, 182, 212, 0.15)',
            padding: '6px 12px',
            borderRadius: '6px',
            marginBottom: '15px',
            fontFamily: 'var(--font-title)',
            justifyContent: 'center'
          }}>
            <Activity size={14} style={{ color: 'var(--accent-cyan)' }} />
            <span>{t('welcome.form.meta')}</span>
          </div>

          {/* Event banner + live standings — Zeckathon event sessions only */}
          {eventBoard && (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              padding: '12px 14px',
              marginBottom: '15px',
              background: 'rgba(6, 182, 212, 0.06)',
              border: '1px solid rgba(6, 182, 212, 0.3)',
              borderRadius: '6px',
              textAlign: 'left'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Trophy size={16} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
                <strong style={{ color: '#fafafa', fontSize: '0.92rem', fontFamily: 'var(--font-title)' }}>
                  {t('welcome.event.banner', { event: eventBoard.event.name })}
                </strong>
              </div>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {t('welcome.event.endsAt', { date: new Date(eventBoard.event.endsAt).toLocaleString() })}
              </span>
              <div style={{
                marginTop: '6px',
                borderTop: '1px solid rgba(6, 182, 212, 0.15)',
                paddingTop: '8px'
              }}>
                <span style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '1px',
                  color: 'var(--accent-cyan)',
                  fontFamily: 'var(--font-title)'
                }}>
                  {t('welcome.event.standingsTitle')}
                </span>
                {eventBoard.standings.length === 0 ? (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '6px 0 0 0' }}>
                    {t('welcome.event.empty')}
                  </p>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '6px', fontSize: '0.82rem' }}>
                    <thead>
                      <tr style={{ color: 'var(--text-muted)', textAlign: 'left' }}>
                        <th style={{ padding: '2px 4px', fontWeight: 600 }}>{t('welcome.event.colRank')}</th>
                        <th style={{ padding: '2px 4px', fontWeight: 600 }}>{t('welcome.event.colPlayer')}</th>
                        <th style={{ padding: '2px 4px', fontWeight: 600, textAlign: 'right' }}>{t('welcome.event.colScore')}</th>
                        <th style={{ padding: '2px 4px', fontWeight: 600, textAlign: 'right' }}>{t('welcome.event.colTime')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {eventBoard.standings.slice(0, 10).map((s) => (
                        <tr key={s.rank} style={{ color: s.you ? '#fff' : 'var(--text-muted)' }}>
                          <td style={{ padding: '3px 4px' }}>{s.rank}</td>
                          <td style={{ padding: '3px 4px' }}>{s.handle}{s.you && ` ${t('welcome.event.you')}`}</td>
                          <td style={{ padding: '3px 4px', textAlign: 'right' }}>{s.primary.score}/{s.primary.maxScore}</td>
                          <td style={{ padding: '3px 4px', textAlign: 'right' }}>
                            {typeof s.durationSeconds === 'number' ? `${Math.floor(s.durationSeconds / 60)}:${String(s.durationSeconds % 60).padStart(2, '0')}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              {sessionUser?.origin === 'zeckathon' && (
                <div style={{ marginTop: '4px' }}>
                  <EventLeaveControl variant="inline" fallbackReturnUrl={sessionUser.returnUrl} />
                </div>
              )}
            </div>
          )}

          {/* OAuth entry point: backend in oauth mode and no active session →
              send the browser through the IdP login (GET /auth/login redirects). */}
          {serverAuthMode === 'oauth' && !sessionUser && (
            <button
              type="button"
              onClick={() => window.location.assign('/auth/login')}
              className="cyber-button outline-hover-cyan"
              style={{
                width: '100%',
                height: '44px',
                marginBottom: '15px',
                fontWeight: 600,
                fontSize: '0.95rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px'
              }}
            >
              <Shield size={16} />
              {t('welcome.form.loginWithZetheta')}
            </button>
          )}

          {/* Notifications */}
          {successMessage && (
            <div style={{ 
              color: 'var(--accent-green)', 
              fontSize: '0.88rem', 
              textAlign: 'left', 
              padding: '10px 14px', 
              background: 'rgba(16, 185, 129, 0.05)', 
              border: '1px solid rgba(16, 185, 129, 0.15)', 
              borderRadius: '6px',
              marginBottom: '15px'
            }}>
              {successMessage}
            </div>
          )}
          {error && (
            <div style={{ 
              color: 'var(--accent-red)', 
              fontSize: '0.88rem', 
              textAlign: 'left', 
              padding: '10px 14px', 
              background: 'rgba(239, 68, 68, 0.05)', 
              border: '1px solid rgba(239, 68, 68, 0.15)', 
              borderRadius: '6px',
              marginBottom: '15px'
            }}>
              {error}
            </div>
          )}
          {launchError && returnOrigin && (
            <button
              type="button"
              onClick={() => window.location.assign(
                isAllowedReturnUrl(launchError.returnParam, returnOrigin) ? launchError.returnParam : returnOrigin
              )}
              className="cyber-button btn-primary"
              style={{ width: '100%', height: '44px', marginBottom: '15px', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            >
              <ArrowLeft size={16} /> {t('welcome.errors.backToZeckathon')}
            </button>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* Tab selection — login/register only exist in local dev mode */}
            <div style={{
              display: 'flex',
              borderBottom: '1px solid var(--border-color)',
              marginBottom: '8px',
              gap: '12px'
            }}>
              {LOCAL_AUTH && (
                <button
                  type="button"
                  onClick={() => { setMode('login'); setError(''); setSuccessMessage(''); }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderBottom: mode === 'login' ? '2px solid var(--accent-cyan)' : '2px solid transparent',
                    color: mode === 'login' ? '#fafafa' : 'var(--text-muted)',
                    fontSize: '0.92rem',
                    fontWeight: '600',
                    padding: '8px 12px 8px 4px',
                    cursor: 'pointer',
                    fontFamily: 'var(--font-title)'
                  }}
                >
                  {t('welcome.form.loginTab')}
                </button>
              )}
              {LOCAL_AUTH && (
                <button
                  type="button"
                  onClick={() => { setMode('register'); setError(''); setSuccessMessage(''); }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderBottom: mode === 'register' ? '2px solid var(--accent-cyan)' : '2px solid transparent',
                    color: mode === 'register' ? '#fafafa' : 'var(--text-muted)',
                    fontSize: '0.92rem',
                    fontWeight: '600',
                    padding: '8px 12px',
                    cursor: 'pointer',
                    fontFamily: 'var(--font-title)'
                  }}
                >
                  {t('welcome.form.signupTab')}
                </button>
              )}
              <button
                type="button"
                onClick={() => { setMode('guest'); setError(''); setSuccessMessage(''); }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  borderBottom: mode === 'guest' ? '2px solid var(--accent-cyan)' : '2px solid transparent',
                  color: mode === 'guest' ? '#fafafa' : 'var(--text-muted)',
                  fontSize: '0.92rem',
                  fontWeight: '600',
                  padding: '8px 12px',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-title)'
                }}
              >
                {t('welcome.form.guestTab')}
              </button>
            </div>

            {/* Restored session banner (cookie set by /auth/login or local login) */}
            {sessionUser && (
              <div style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                padding: '12px 14px',
                background: 'rgba(16, 185, 129, 0.05)',
                border: '1px solid rgba(16, 185, 129, 0.2)',
                borderRadius: '6px',
              }}>
                <span style={{ color: '#fafafa', fontSize: '0.9rem' }}>
                  {t('welcome.form.signedInAs', { name: sessionUser.username })}
                </span>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleContinueSession}
                    className="cyber-button btn-green"
                    style={{ flex: '1 1 100%', minHeight: '38px', height: 'auto', fontWeight: 600, overflowWrap: 'anywhere' }}
                  >
                    {t('welcome.form.continueButton', { name: sessionUser.username })}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenMyData}
                    className="cyber-button"
                    style={{ height: '38px', padding: '0 14px' }}
                  >
                    {t('mydata.title')}
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="cyber-button"
                    style={{ height: '38px', padding: '0 14px' }}
                  >
                    {t('welcome.form.signOut')}
                  </button>
                </div>
              </div>
            )}

            {/* Username / Full name */}
            <div className="cyber-input-group">
              <label htmlFor="username">
                {mode === 'guest' ? t('welcome.form.fullNameLabel') : t('welcome.form.usernameLabel')}
              </label>
              <input
                id="username"
                type="text"
                className="cyber-input"
                placeholder={mode === 'guest' ? t('welcome.form.fullNamePlaceholder') : t('welcome.form.usernamePlaceholder')}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>

            {/* Password */}
            {mode !== 'guest' && (
              <div className="cyber-input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="password">{t('welcome.form.passwordLabel')}</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => alert(t('welcome.errors.passwordRecovery'))}
                      style={{
                        fontSize: '0.76rem',
                        background: 'none',
                        border: 'none',
                        color: 'var(--accent-cyan)',
                        cursor: 'pointer',
                        padding: 0,
                        textDecoration: 'underline',
                        fontFamily: 'var(--font-title)'
                      }}
                    >
                      {t('welcome.form.forgotPassword')}
                    </button>
                  )}
                </div>
                <div style={{ position: 'relative' }}>
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    className="cyber-input"
                    placeholder={t('welcome.form.passwordPlaceholder')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ paddingRight: '42px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center'
                    }}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px' }}>
              <button
                type="submit"
                className="cyber-button btn-primary"
                style={{ width: '100%' }}
                disabled={loading}
              >
                {loading
                  ? t('welcome.form.submitLoading')
                  : mode === 'login'
                    ? t('welcome.form.submitLogin')
                    : mode === 'register'
                      ? t('welcome.form.submitRegister')
                      : t('welcome.form.submitGuest')}
                <ChevronRight size={16} />
              </button>
            </div>
          </form>
        </div>
      </div>
      </div>

      {/* Powered-by footer — shimmer sweep treatment */}
      <div className="welcome-footer">
        <div className="zetheta-powered">
          <img
            src="/zetheta-mark.svg"
            alt=""
            aria-hidden="true"
            className="zetheta-mark"
            style={{ height: '26px', width: 'auto' }}
          />
          <div>
            <span className="zetheta-powered-caption">Powered by</span>
            <span className="zetheta-powered-word zetheta-shimmer">ZETHETA</span>
          </div>
        </div>
      </div>
    </div>
  );
}
