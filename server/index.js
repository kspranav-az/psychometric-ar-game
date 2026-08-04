import express from 'express';
import cors from 'cors';
import pg from 'pg';
import dotenv from 'dotenv';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const pgHost = process.env.POSTGRES_HOST;
const pgPort = process.env.POSTGRES_PORT || '5432';
const pgUser = process.env.POSTGRES_USER;
const pgPassword = process.env.POSTGRES_PASSWORD;
const pgDb = process.env.POSTGRES_DB;

let databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl && pgHost && pgUser && pgPassword && pgDb) {
  databaseUrl = `postgresql://${pgUser}:${pgPassword}@${pgHost}:${pgPort}/${pgDb}`;
}

let pool = null;
const mockUsers = new Map();

async function connectWithRetry(retries = 2, delay = 1000) {
  const { Pool } = pg;
  const tempPool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 2000,
  });

  for (let i = 0; i < retries; i++) {
    try {
      const res = await tempPool.query('SELECT NOW()');
      console.log('✅ Connected to PostgreSQL successfully at', res.rows[0].now);
      pool = tempPool;
      await initDb();
      return;
    } catch (err) {
      console.error(`⚠️ PostgreSQL connection attempt ${i + 1} failed:`, err.message);
      if (i < retries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  console.error('❌ Could not connect to PostgreSQL. Operating in mock mode.');
  pool = null;
  try { await tempPool.end(); } catch (e) {}
}

if (databaseUrl) {
  connectWithRetry();
} else {
  console.warn('⚠️ DATABASE_URL environment variable is missing.');
  console.warn('The server will operate in dry-run/mock mode.');
}

// Hash helper
function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

// Setup table schema
async function initDb() {
  if (!pool) return;
  const createUsersTable = `
    CREATE TABLE IF NOT EXISTS users (
      username VARCHAR(255) PRIMARY KEY,
      password VARCHAR(255) NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `;
  const createAssessmentsTable = `
    CREATE TABLE IF NOT EXISTS assessments (
      id SERIAL PRIMARY KEY,
      username VARCHAR(255) NOT NULL,
      timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      total_time INTEGER NOT NULL,
      telemetry JSONB NOT NULL,
      psychometrics JSONB NOT NULL,
      top_career VARCHAR(255) NOT NULL,
      careers JSONB NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );
  `;
  try {
    await pool.query(createUsersTable);
    await pool.query(createAssessmentsTable);
    console.log('✅ Database schema initialized ("users" and "assessments" tables ready).');
  } catch (error) {
    console.error('❌ Failed to initialize database schema:', error.message);
  }
}

app.post('/api/assessments', async (req, res) => {
  const { username, totalTime, telemetry, psychometrics, topCareer, careers } = req.body;
  console.log(`📥 Received assessment payload for: ${username}`);

  if (pool) {
    try {
      const result = await pool.query(
        `INSERT INTO assessments (username, total_time, telemetry, psychometrics, top_career, careers)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [
          username, 
          totalTime, 
          JSON.stringify(telemetry), 
          JSON.stringify(psychometrics), 
          topCareer, 
          JSON.stringify(careers)
        ]
      );
      
      console.log(`✅ Assessment saved. Assigned Postgres ID: ${result.rows[0].id}`);
      return res.status(201).json({
        success: true,
        mode: 'postgres',
        id: result.rows[0].id
      });
    } catch (error) {
      console.error('❌ Error inserting record into PostgreSQL, falling back to mock mode:', error.message);
    }
  }

  console.log('⚠️ Server running in mock mode. Payload acknowledged.');
  return res.status(200).json({
    success: true,
    mode: 'mock_postgres',
    message: 'Mock save successful.'
  });
});

app.post('/api/auth/register', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ success: false, error: 'Username and password are required.' });
  }

  const hashedPassword = hashPassword(password);

  if (pool) {
    try {
      const existing = await pool.query('SELECT username FROM users WHERE username = $1', [username]);
      if (existing.rows.length > 0) {
        return res.status(400).json({ success: false, error: 'Username already exists.' });
      }

      await pool.query('INSERT INTO users (username, password) VALUES ($1, $2)', [username, hashedPassword]);
      console.log(`👤 User registered in Postgres: ${username}`);
      return res.status(201).json({ success: true, mode: 'postgres', message: 'Registration successful.' });
    } catch (error) {
      console.error('❌ Error during user registration in Postgres, falling back to mock:', error.message);
    }
  }

  if (mockUsers.has(username)) {
    return res.status(400).json({ success: false, error: 'Username already exists.' });
  }
  mockUsers.set(username, hashedPassword);
  console.log(`👤 [Mock Mode] User registered: ${username}`);
  return res.status(201).json({ success: true, mode: 'mock_postgres', message: 'Mock registration successful.' });
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ success: false, error: 'Username and password are required.' });
  }

  const hashedPassword = hashPassword(password);

  if (pool) {
    try {
      const result = await pool.query('SELECT password FROM users WHERE username = $1', [username]);
      if (result.rows.length > 0) {
        if (result.rows[0].password !== hashedPassword) {
          return res.status(401).json({ success: false, error: 'Incorrect username or password.' });
        }
        console.log(`👤 User logged in via Postgres: ${username}`);
        return res.status(200).json({ success: true, mode: 'postgres', message: 'Login successful.' });
      }
    } catch (error) {
      console.error('❌ Error during user login query in Postgres, using mock fallback:', error.message);
    }
  }

  // Mock database fallback
  if (mockUsers.has(username)) {
    if (mockUsers.get(username) !== hashedPassword) {
      return res.status(401).json({ success: false, error: 'Incorrect username or password.' });
    }
  } else {
    // Automatically accept credential for local dev testing if not registered yet
    mockUsers.set(username, hashedPassword);
  }

  console.log(`👤 [Mock Mode] User logged in: ${username}`);
  return res.status(200).json({ success: true, mode: 'mock_postgres', message: 'Login successful.' });
});

// Resolve the dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDistPath = path.join(__dirname, '../dist');

// Serve static assets from the frontend build directory
app.use(express.static(frontendDistPath));

// Health check endpoint (for container health checks / sidecars)
app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

// API Status endpoint (explicitly named so it doesn't get overridden by static fallback)
app.get('/api/status', (req, res) => {
  res.json({
    status: 'online',
    message: 'Psychometric AR Escape Room Backend API is active.',
    database_connected: pool !== null,
    endpoints: {
      auth: {
        register: 'POST /api/auth/register',
        login: 'POST /api/auth/login'
      },
      assessments: {
        save: 'POST /api/assessments'
      }
    }
  });
});

// Fallback to serve index.html for any frontend client-side routes
app.get('*', (req, res, next) => {
  // Do not serve index.html for API requests (let them 404/fail normally)
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(frontendDistPath, 'index.html'), (err) => {
    if (err) {
      // If index.html is missing (e.g., local standalone backend dev), serve JSON status fallback
      res.status(200).json({
        status: 'online',
        message: 'Psychometric AR Escape Room Backend API is active. (Static frontend build not found)',
        database_connected: pool !== null
      });
    }
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Express server listening on http://localhost:${PORT}`);
});

