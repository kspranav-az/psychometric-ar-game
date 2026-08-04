import React, { useState, useRef, useEffect } from 'react';
import { Play, Cpu, HelpCircle, Activity, Lock, Eye, EyeOff, Terminal, Shield, Network, Zap, CheckCircle2, ChevronRight } from 'lucide-react';

export default function WelcomeScreen({ onStart }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLogin, setIsLogin] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [playMode] = useState('sandbox'); // Fixed to standard 2D simulator mode
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const canvasRef = useRef(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autosolve') === 'true') {
      onStart({ username: 'Autosolve Agent', playMode: 'sandbox' });
    }
  }, [onStart]);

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

    // Node setup for neural network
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

      // 3. Neural network nodes & connecting link lines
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
      setError('Please enter a username.');
      return;
    }
    if (!password.trim()) {
      setError('Please enter a password.');
      return;
    }
    setError('');
    setSuccessMessage('');
    setLoading(true);

    try {
      const endpoint = isLogin ? 'login' : 'register';
      const response = await fetch(`/api/auth/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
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
        throw new Error(data.error || `Server error (Status: ${response.status}). Make sure the backend server is running.`);
      }

      if (isLogin) {
        setLoading(false);
        onStart({ username: username.trim(), playMode });
      } else {
        setSuccessMessage('Account created successfully! Please log in now.');
        setIsLogin(true);
        setPassword('');
        setLoading(false);
      }
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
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
                COGNITIVE CORE ASSESSMENT
              </span>
              <h1 className="welcome-hero heading-font">
                Psychometric Assessment Game
              </h1>
              <p className="welcome-description">
                Welcome to the Cognitive Evaluation Suite. This evaluation runs five cognitive modules designed to analyze decision speed, pattern recognition, working memory spans, and crisis management parameters.
              </p>
            </div>

            {/* Evaluation Phases list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '15px' }}>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--accent-cyan)', marginTop: '8px' }}></div>
                <div>
                  <strong style={{ fontSize: '1.0rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>PHASE 1: Shape Patterns</strong>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>Analyze progressions and guess the missing shape.</p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--accent-cyan)', marginTop: '8px' }}></div>
                <div>
                  <strong style={{ fontSize: '1.0rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>PHASE 2: Card Memory Match</strong>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>Flip cards in a grid to find shape pairs.</p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--accent-cyan)', marginTop: '8px' }}></div>
                <div>
                  <strong style={{ fontSize: '1.0rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>PHASE 3: Crew Rescue</strong>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>Talk to trapped crew and prioritize pod save orders.</p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--accent-cyan)', marginTop: '8px' }}></div>
                <div>
                  <strong style={{ fontSize: '1.0rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>PHASE 4: Trajectory Sandbox</strong>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>Build paths to drop a ball into the target.</p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--accent-cyan)', marginTop: '8px' }}></div>
                <div>
                  <strong style={{ fontSize: '1.0rem', color: '#fafafa', fontFamily: 'var(--font-title)' }}>PHASE 5: Cup Visual Tracker</strong>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>Follow target containment pods under shuffling cups.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: PREMIUM ONBOARDING FORM CARD */}
        <div className="welcome-card matte-card outline-hover-cyan" style={{ maxWidth: '550px', width: '100%' }}>
          {/* Form Header */}
          <h2>
            {isLogin ? 'Establish Link' : 'Register Account'}
          </h2>
          <p>
            {isLogin ? 'Enter credentials to authorize neural sync.' : 'Create credentials to start cognitive profile logs.'}
          </p>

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

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* Tab selection */}
            <div style={{
              display: 'flex',
              borderBottom: '1px solid var(--border-color)',
              marginBottom: '8px',
              gap: '12px'
            }}>
              <button
                type="button"
                onClick={() => { setIsLogin(true); setError(''); setSuccessMessage(''); }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  borderBottom: isLogin ? '2px solid var(--accent-cyan)' : '2px solid transparent',
                  color: isLogin ? '#fafafa' : 'var(--text-muted)',
                  fontSize: '0.92rem',
                  fontWeight: '600',
                  padding: '8px 12px 8px 4px',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-title)'
                }}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => { setIsLogin(false); setError(''); setSuccessMessage(''); }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  borderBottom: !isLogin ? '2px solid var(--accent-cyan)' : '2px solid transparent',
                  color: !isLogin ? '#fafafa' : 'var(--text-muted)',
                  fontSize: '0.92rem',
                  fontWeight: '600',
                  padding: '8px 12px',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-title)'
                }}
              >
                Sign Up
              </button>
            </div>

            {/* Username */}
            <div className="cyber-input-group">
              <label htmlFor="username">Username</label>
              <input
                id="username"
                type="text"
                className="cyber-input"
                placeholder="Enter username..."
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>

            {/* Password */}
            <div className="cyber-input-group">
              <label htmlFor="password">Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  className="cyber-input"
                  placeholder="Enter password..."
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

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px' }}>
              <button
                type="submit"
                className="cyber-button btn-primary"
                style={{ width: '100%' }}
                disabled={loading}
              >
                {loading ? 'Authenticating...' : isLogin ? 'Access Assessment Suite' : 'Register Operator'}
                <ChevronRight size={16} />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
