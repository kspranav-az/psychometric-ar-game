import { initializeApp, getApps } from 'firebase/app';
import { getFirestore, collection, addDoc, serverTimestamp } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const isFirebaseConfigured = !!(
  firebaseConfig.apiKey &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

let db = null;

if (isFirebaseConfigured) {
  try {
    const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
    db = getFirestore(app);
    console.log("Firebase Firestore initialized successfully.");
  } catch (error) {
    console.error("Firebase initialization failed:", error);
  }
} else {
  console.log("Firebase credentials not detected. Operating in Local/Demo Mode.");
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Zeckathon contest run (D6): the server is the only store — no localStorage
// copy and no Firestore fallback, so event data never lands in the screening
// pipeline. Network errors / 5xx are retried a few times; the response tells
// the end screen whether Zeckathon recorded the result (RETURN_FLOW… A2).
async function saveEventRun(payload) {
  const ATTEMPTS = 3;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetch('/api/assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.eventRun) {
        return {
          success: true,
          mode: 'event',
          id: data.runId ?? null,
          report: data.report,
          returnUrl: data.returnUrl,
          summary: data.summary,
        };
      }
      if (response.status >= 400 && response.status < 500) {
        return { success: false, mode: 'event', report: 'failed', error: data.error || `HTTP ${response.status}` };
      }
    } catch (error) {
      console.warn(`Event run save attempt ${attempt} failed:`, error);
    }
    if (attempt < ATTEMPTS) await wait(1500 * attempt);
  }
  return { success: false, mode: 'event', report: 'failed', error: 'Network error' };
}

export const saveAssessmentResult = async (telemetry, psychometrics, { eventRun = false } = {}) => {
  const payload = {
    username: telemetry.username,
    timestamp: new Date().toISOString(),
    totalTime: telemetry.totalTime,
    device: telemetry.device || null,
    synthetic: telemetry.synthetic === true,
    telemetry: {
      puzzles: telemetry.puzzles,
      actionsCount: telemetry.actionsLog.length,
      actionsLog: telemetry.actionsLog
    },
    psychometrics
  };

  if (eventRun) return saveEventRun(payload);

  // Local storage backup
  try {
    const historical = JSON.parse(localStorage.getItem('escape_room_assessments') || '[]');
    historical.push(payload);
    localStorage.setItem('escape_room_assessments', JSON.stringify(historical));
  } catch (e) {
    console.warn("Could not save to localStorage:", e);
  }

  // PostgreSQL API save with Firebase Firestore fallback (session cookie auth)
  try {
    const response = await fetch('/api/assessments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    
    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }
    
    let data = {};
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      data = await response.json();
    }
    console.log("Assessment successfully saved to database. Mode:", data.mode || 'local', "ID:", data.id || 'none');
    return { success: true, mode: data.mode || 'local', id: data.id || null, practice: data.practice || null };
  } catch (error) {
    console.error("PostgreSQL/Express API write failed. Falling back to Firebase or local storage.", error);
    
    if (db) {
      try {
        const docRef = await addDoc(collection(db, "assessments"), {
          ...payload,
          createdAt: serverTimestamp()
        });
        console.log("Assessment successfully synced to Firestore fallback. Doc ID:", docRef.id);
        return { success: true, mode: 'firebase', id: docRef.id };
      } catch (fbError) {
        console.error("Error writing assessment to Firestore fallback:", fbError);
        return { success: false, mode: 'local', error: fbError.message };
      }
    } else {
      // Simulated network delay
      await new Promise(resolve => setTimeout(resolve, 800));
      console.log("[MOCK DATABASE PAYLOAD]:", payload);
      return { success: true, mode: 'local' };
    }
  }
};
