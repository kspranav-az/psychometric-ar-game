# AI-Powered Gamified Cognitive Escape Room for Psychometric Assessment and Career Recommendation
**Academic Project Report & Technical Documentation**

* **Course/Degree:** Capstone Project / NMIMS B.Tech + MBA Tech
* **Author:** Mrigank
* **Platform:** Browser-based Web Application (Responsive, cross-platform)
* **Technology Stack:** React.js, HTML5 Canvas API, Node.js, Express, PostgreSQL, Playwright, Tailwind CSS

---

## Abstract
Traditional candidate evaluations—primarily relying on resume screening, rigid aptitude exams, and self-report questionnaires—suffer from response manipulation, lack of engagement, and poor evaluation of real-world problem-solving behaviors. This paper presents the design, architectural blueprint, and technical implementation of the **AI-Powered Gamified Cognitive Escape Room**, an interactive web-based psychometric assessment platform.

The system guides the user through five interactive, cognitively demanding puzzle environments hosted in browser-native React and interactive HTML5 Canvas layers. While the user plays, a custom **Behavioral Tracking Engine (Telemetry)** captures micro-interactions (e.g., drag-and-drop paths, click sequences, decision latency, retry frequencies, dialog prioritizations). These metrics are converted by a **Psychometric Analysis Engine** into standard personality and cognitive indices (Big Five Personality dimensions + spatial, analytical, and stress resilience indices). The data is synchronized via a robust PostgreSQL write-through controller with a LocalStorage web cache buffer. The final vector yields a structured, AI-driven career path report and developmental recommendation dashboard.

---

## 1. Introduction
Talent acquisition and career matching systems face a core bottleneck: measuring how people *actually behave* when confronted with novel, stressful, or ambiguous problems. Standard questionnaires (e.g., Likert-scale personality tests) are susceptible to "social desirability bias," where candidates fake answers to align with employer expectations.

Gamified assessments resolve this by shifting the paradigm from *reconstruction* (what the candidate claims they would do) to *observation* (recording what they do in a simulated crisis). By leveraging standard web technologies (React and HTML5 Canvas API), the application eliminates the need for native applications, camera permissions, or specialized AR hardware. This yields high accessibility across low-end mobile devices and desktop browsers alike, while providing a rich, responsive interface. Integrating a React orchestration layer with physics-simulated canvas entities and an Express/SQL backend provides a production-grade template for next-generation HR and educational technology.

---

## 2. Problem Statement & Project Objectives
### 2.1 Problem Statement
Modern recruitment and student counseling frameworks suffer from:
1. **Response Bias:** Static tests are highly gamable; candidates select answers based on perceived roles rather than authentic personality traits.
2. **Engagement Decay:** Multi-hour assessment suites cause cognitive fatigue, degrading evaluation accuracy.
3. **Behavioral Invisibility:** Standard scoring sheets record only final answers, discarding the valuable troubleshooting methodology (failures, pauses, structural shifts).
4. **Friction of Access:** Requiring specialized hardware, high-end GPUs, camera permissions, or application downloads drastically lowers user compliance rates.

### 2.2 Project Objectives
* **Broad Accessibility:** Deliver an interactive, zero-install, responsive web assessment suite running smoothly on any standard browser (Safari, Chrome, Edge) without requiring camera or sensor permissions.
* **Granular Telemetry:** Build a telemetry tracker that logs actions down to the millisecond, capturing decision speed, adjustment patterns, and errors.
* **Scientific Mapping:** Map concrete gameplay coordinates and states to Big Five (OCEAN) and cognitive benchmarks.
* **Architectural Fault-Tolerance:** Design a data sync system that safeguards user profiles with database fallback loops (PostgreSQL API ➔ LocalStorage Web Cache).
* **Automated QA:** Implement Playwright end-to-end test scripts verifying puzzle logic, timers, and telemetry integrity.

---

## 3. System Architecture & Tech Stack
The platform uses a decoupled, hybrid-cloud architecture:

```mermaid
graph TD
    User([Candidate Web Browser]) -->|Loads Page| ReactApp[React App Orchestrator]
    ReactApp -->|Renders UI| Welcome[Welcome Screen Auth]
    ReactApp -->|Controls Play State| PuzzleHUD[Puzzle HUD Overlay]
    PuzzleHUD -->|Captures Inputs| GameScene[GameScene 2D Canvas Engine]
    GameScene -->|Triggers WebGL/2D Canvas| HTML5Canvas[HTML5 Canvas API]
    
    ReactApp -->|Logs Micro-actions| Telemetry[Telemetry Utility]
    Telemetry -->|Compiles Vector| Scoring[Scoring Engine]
    
    Scoring -->|Outputs Profile| Results[Results Dashboard]
    Results -->|Post Payload| API[PostgreSQL API]
    API -->|Fallback| LocalStorage[LocalStorage Backup]
```

### 3.1 Technology Stack Details
* **Frontend Core:** React.js bootstrapped with Vite for instant Hot Module Replacement (HMR) and optimized static bundle generation.
* **Rendering & Graphics Layer:** Native HTML5 Canvas API and customized SVG nodes. This allows lightweight, high-performance rendering of 2D physics simulations, vector tracking, and dynamic layout structures.
* **State Management:** React Context API paired with custom `useReducer` hooks, creating a central store for puzzle states, timelines, and credentials.
* **Backend API & Web Server:** Express.js serving RESTful routes for authentication and database commits, containerized via Docker.
* **Primary Database:** PostgreSQL containing `users` and `assessments` tables, handling structured JSONB payloads for telemetry logs.
* **Local Web Cache:** Browser LocalStorage acting as an offline database buffer when SQL services are unavailable or connection latency is high, syncing once network links are recovered.

---

## 4. Detailed Psychometric Puzzle Design
The assessment utilizes a sequence of 5 distinct phases. The game flow sequence is defined by the system layout as: `Phase 1 (Shape Patterns)` ➔ `Phase 2 (Card Memory Match)` ➔ `Phase 3 (Crew Rescue)` ➔ `Phase 4 (Trajectory Sandbox)` ➔ `Phase 5 (Cup Visual Tracker)`.

```
PUZZLE_SEQUENCE = [Puzzle 2, Puzzle 4, Puzzle 3, Puzzle 1, Puzzle 5]
```

| Phase Number | Gameplay Name | Primary Cognitive Target | Personality Trait Target | Telemetry Indicators Tracked |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 1** *(Puzzle 2)* | Shape Patterns | Logical Reasoning, Pattern Recognition | Conscientiousness, Stress Tolerance | Correct/incorrect attempts, response time distribution, streaks, average reaction lag |
| **Phase 2** *(Puzzle 4)* | Card Memory Match | Spatial Working Memory, Digit Spans | Conscientiousness, Composure | Preview decay time, incorrect match pairs, mismatch rates, shuffle events, total time on card flips |
| **Phase 3** *(Puzzle 3)* | Crew Rescue & Comms | Verbal IQ, Situational Judgment | Emotional Intelligence (EQ), Altruism | Character prioritizing selections, dialogue tone choice (empathic, strategic, analytical, direct), completion latency |
| **Phase 4** *(Puzzle 1)* | Trajectory Sandbox | Spatial Planning, Mechanics Deduction | Creativity, Persistence (Neuroticism) | Spawn-to-target path adjustment, obstacle count, sandbox item usage, simulation runs prior to success |
| **Phase 5** *(Puzzle 5)* | Cup Visual Tracker | Object Tracking, High-Speed Focus | Composure under Pressure, Attention | Cup speed tracking accuracy, tracking failures, retry actions under varying acceleration |

### Phase Details and Implementation Logic

#### Phase 1: Shape Patterns
* **Objective:** Solve five sequential pattern puzzles where geometric entities undergo numeric progressions, rotational shifts, alphabet changes, or scale modifications.
* **Logic:** The user chooses options (A, B, C, D) representing the missing sequence value. Correct responses increment streaks and scale up complexity.
* **Telemetry Insights:** A rapid first-action time suggests high impulsivity, whereas balanced responses indicate active analytical reasoning. High max streaks correlate directly with logical consistency.

#### Phase 2: Card Memory Match
* **Objective:** Uncover 12 interactive tiles in a grid layout to match pairs of shapes and colors.
* **Logic:** A 10-second preview phase displays card placement. The grid then covers the shapes, forcing the user to select pairs. Mismatches accumulate, triggers a reshuffling event if a user exceeds a threshold.
* **Telemetry Insights:** Low error-to-completion ratios indicate strong spatial working memory and high conscientiousness. High recovery time (lag after a mismatch) measures stress-resilience.

#### Phase 3: Crew Rescue & Comms
* **Objective:** Allocate escape pods and choose dialogue options when communicating with three trapped crew members (Dr. Evelyn the Scientist, Marcus the Engineer, and Leo the Child) during a space station meltdown.
* **Logic:** The user must prioritize which crew member to save first under intense time restrictions. No single selection is objectively correct; instead, the selection reveals the user's underlying core priority values.
* **Telemetry Insights:** Saving the child indicates high empathy/altruism; saving the engineer indicates high pragmatic/utilitarian logic; saving the scientist indicates analytical future-proofing. Dialog choices categorize response styles (empathic, strategic, analytical, direct).

#### Phase 4: Trajectory Sandbox
* **Objective:** Drop a virtual ball from a randomized spawn point into a target landing pad by drag-positioning physical objects (ramps, portals, shelves) in a 2D physics sandbox.
* **Logic:** The user places and rotates components on a canvas grid to guide the ball around moving dividers and blockers.
* **Telemetry Insights:** Highly conscientious candidates spend significant time planning and adjusting elements before running the first simulation. Creative profiles combine multiple item types (e.g., portals + ramps) in their structures.

#### Phase 5: Cup Visual Tracker
* **Objective:** Track a ball hidden underneath one of six cup structures (containment pods) as they swap positions in space at varying velocities.
* **Logic:** Cones shuffle along circular paths. The user must point/click on the target pod containing the ball after the movement stops.
* **Telemetry Insights:** Correct predictions track high attention consistency. Slow response times highlight visual exhaustion or hesitation, mapping to neuro-performance indicators.

---

## 5. Psychometric Scoring & Recommendation Engine
### 5.1 Telemetry Aggregation Formula
The core utility function scoring.js acts as a mathematical parser. Raw telemetry integers are mapped to five profile coordinates: Analytical, Conscientiousness, Stress Management, EQ, and Creativity, bounded between 15% and 99%.

$$\text{Trait Score} = \text{Clamp} \left( \sum_{i=1}^{5} \text{Puzzle\_Contribution}_i \right)$$

* **Analytical Index ($A$):** Calculated from Cipher Sandbox execution speed, Pattern accuracy ($accuracy \times 20$), and Memory Card Digit Span length ($\ge 5 \rightarrow +10$).
* **Conscientiousness ($C$):** Measured by Sandbox object adjustments count, low card mismatches ($\le 2 \rightarrow +10$), and high Cup Tracker accuracy ($accuracy \times 20$).
* **Stress Management ($S$):** Derived from high pattern response speeds under pressure ($RT < 4000 \rightarrow +8$), low sandbox attempts, and zero-error runs on the Cup Tracker ($0 \text{ errors} \rightarrow 20 \text{ points}$).
* **Emotional Intelligence ($EQ$):** Driven entirely by Phase 3 (Rescue). Prioritizing the Child gives $+8$, the Scientist $+6$, the Engineer $+4$. Empathic dialogue paths add $+3$ points per interaction.
* **Creativity ($Cr$):** Captured via Sandbox structural layouts. Incorporating multiple item shapes (e.g., Portal + Ramp + Shelf) rewards $+8$ points.

### 5.2 Career Mapping Matrix
The aggregate vector feeds a profile classifier matching candidates with career directions. For the NMIMS academic context, these are grouped into distinct domains:

```
IF (Analytical >= 75 AND Conscientiousness >= 75 AND StressManagement >= 65):
    CAREER = "Data Scientist, Systems Architect, or Quantitative Analyst"
    
IF (Creativity >= 75 AND Analytical >= 65 AND EQ >= 70):
    CAREER = "UX Researcher, Game Designer, or Product Innovator"
    
IF (EQ >= 75 AND StressManagement >= 70 AND Analytical >= 60):
    CAREER = "Product Manager, Tech Consultant, or HR Director"
    
IF (Creativity >= 75 AND Analytical >= 75 AND Conscientiousness <= 60):
    CAREER = "R&D Engineer, AI Research Fellow, or Startup Founder"
```

---

## 6. Technical Implementation & Database Systems
### 6.1 Database Schemas (PostgreSQL)
The backend database initializes two tables to record authentication data and diagnostic history:

```sql
-- Represents authorized players (candidates)
CREATE TABLE users (
    username VARCHAR(255) PRIMARY KEY,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Represents detailed diagnostic output per run
CREATE TABLE assessments (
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
```

### 6.2 The Write-Through Fallback Pipeline
To ensure continuous operation on cellular connections and low-spec systems, the frontend implementation firebase.js uses a layered write pipe:

```
[Assessment Finished]
         │
         ▼
 ┌───────────────┐
 │ LocalStorage  │  --> Writes initial cache backup immediately
 └───────┬───────┘
         │
         ▼
 ┌───────────────┐      Success
 │  PostgreSQL   ├──────────────────────────────────┐
 │  REST API     │                                  │
 └───────┬───────┘                                  │
         │ Failure (Network Offline)                │
         ▼                                          ▼
 ┌───────────────┐                            ┌───────────┐
 │ LocalStorage  ├───────────────────────────>│ Dashboard │
 │ Local Cache   │                            │  Renders  │
 └───────────────┘                            └───────────┘
```

---

## 7. Quality Assurance: Test Verification Suite
The repository includes a dedicated test controller verify_puzzles.js leveraging the **Playwright** framework to perform headless end-to-end user actions.

### 7.1 Test Flow and Assertions
1. **Host Connection:** Verifies the port (`http://localhost:5173`) returns a status of 200.
2. **Registration Verification:** Signs up a random operator `verify_user_[timestamp]`.
3. **Login Audit:** Logs in using the fresh credentials, checking DOM redirection.
4. **Onboarding Validation:** Targets button triggers and initiates the game.
5. **Phase 1 Automation:** Selects pattern answers (`A, B, A, A, A`) and assets that the React State shifts to `success`.
6. **Phase 2 Timer Verification:** Captures `p4MemorizeTimeRemaining` state. Asserts that the timer decrements.
7. **Assertion Output:** Confirms the state transitions to `playing` after timer expiration.

---

## 8. UI/UX Design System & Sci-Fi Theme
The game features a premium, sci-fi/cyberpunk interface engineered in index.css using glassmorphism and custom animation classes.

* **Core Color Scheme:**
  * Background: Deep Space Navy (`#0b0d10`, `#0D1B2A`)
  * Accent Active: Cyber Cyan (`#00e5ff`)
  * Danger Alert: Crimson Red (`#ff2a5f`)
  * Success Theme: Neon Green (`#39ff14`)
* **Key Visual Enhancements:**
  * **Neural Network Background:** An animated HTML5 Canvas component that projects shifting constellations, node lines, and radial gradients behind form pages.
  * **Scanline Overlay:** An absolute CSS element producing horizontal crt scanline effects to ground the virtual environment.
  * **Transition Glitch:** Applied during stage completion to simulate system resets using CSS location shifts.
  * **Radar Chart:** Built dynamically inside ResultsDashboard.jsx via math-calculated SVG path points ($x, y$ coordinates calculated using angular offset relative to score percentages).

---

## 9. Advantages, Limitations & Future Scope
### 9.1 Platform Advantages
* **Frictionless Onboarding:** Standard web-based execution removes camera permission loops, visual marker dependency, and hardware-specific restrictions.
* **Low Payload Overhead:** Without 3D engine libraries (such as Three.js / WebXR) or large textures, the bundle size is lightweight, decreasing mobile load latency.

### 9.2 Technical Limitations
* **2D Canvas Constraints:** Unlike 3D VR/AR engines, visual interactions are constrained to 2D representations, reducing full spatial depth immersion.
* **Psychometric Validation:** Mapped algorithms need continuous correlation with standard diagnostic exams (e.g., clinical Big Five tests) to fine-tune weighting constants.

### 9.3 Future Scope
* **Adaptive AI Difficulty:** Using reinforcement learning to adjust puzzle speeds and sequence patterns depending on real-time candidate actions.
* **Collaborative Multiplayer Room:** Linking multiple users to the same workspace via WebSockets to evaluate group dynamics, team leadership, and conflict resolution.
* **Voice Sentiment Analysis:** Accessing mic inputs to evaluate vocal tremors or verbal reasoning patterns in communications.

---

## 10. Conclusion
The **AI-Powered Gamified Cognitive Escape Room** represents a major shift from standard candidate exams to interactive, behavioral diagnostics. Combining low-latency canvas rendering with modular React structures, custom telemetry recording, and failsafe database architectures results in an engaging, secure, and highly scalable talent testing engine. The project showcases how interactive web technologies and backend systems can combine to deliver meaningful psychometric evaluations and academic solutions.
