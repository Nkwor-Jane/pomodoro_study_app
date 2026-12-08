# StudyTogether Pomodoro

A Pomodoro video app for students that combines time management, focus, and peer accountability.

## What's included

- Email/password auth (JWT)
- Dashboard to create/list/join rooms with custom focus/break lengths
- Live WebRTC video/audio, chat, and synced Pomodoro timer (focus ↔ break)
- Revision notes after focus blocks
- Browser notifications on phase changes
- Progress + streak tracking
- AI break notes: meeting summary, action points, focus recommendations
- AI chatbot that answers questions about saved notes
- Postgres-ready backend (Supabase) via `DATABASE_URL`

## Tech stack

- **Frontend:** React + TypeScript, Zustand, Tailwind CSS, Vite
- **Backend:** FastAPI, SQLAlchemy, WebSockets
- **Database:** Supabase Postgres (SQLite fallback if `DATABASE_URL` is unset)
- **Video:** WebRTC (STUN)

## Setup

### 1. Database (Supabase)

1. Create a Supabase project.
2. Copy the Postgres URI from **Project Settings → Database**.
3. In `backend/`, copy the env example and fill it in:

```bash
cd backend
cp .env.example .env
```

```env
DATABASE_URL=postgresql://postgres.YOUR_REF:YOUR_PASSWORD@aws-0-YOUR_REGION.pooler.supabase.com:6543/postgres
JWT_SECRET=a-long-random-secret
CORS_ORIGINS=http://localhost:5173
```

Tables are created automatically on API startup (`Base.metadata.create_all`).

Without `DATABASE_URL`, the API uses local SQLite (`study.db`) for development.

Also set AI credentials (OpenAI-compatible) in the same `.env`:

```env
OPENAI_API_KEY=sk-...
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
```

Without `OPENAI_API_KEY`, break notes still work via a local heuristic fallback; the notes chatbot replies with limited context until a key is added.

### 2. Backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --app-dir .
```

Or from `backend/`:

```bash
uvicorn app.main:app --reload
```

API: `http://localhost:8000`  
Docs: `http://localhost:8000/docs`

### 3. Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

```env
VITE_API_URL=http://localhost:8000
VITE_WS_URL=ws://localhost:8000
```

App: `http://localhost:5173`

## Main API routes

| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/register` | Create account |
| POST | `/auth/login` | Login |
| GET | `/auth/me` | Current user |
| GET/POST | `/rooms/` | List / create rooms |
| POST | `/sessions/` | Start focus/break session |
| POST | `/sessions/{id}/complete` | Complete session |
| GET | `/progress/me` | Streaks & stats |
| POST/GET | `/progress/revision-logs` | Save / list revision notes |
| POST/GET | `/ai/break-notes` | Generate / list AI break notes |
| POST | `/ai/chat` | Ask the notes chatbot |
| WS | `/ws/{room}` | Timer, chat, WebRTC signaling |

## AI break flow

1. Focus ends → students jot revision notes and enter break chat
2. Break chat is captured as a transcript
3. When the break ends (or someone clicks **Summarize break**), the API produces meeting notes, action points, and focus recommendations
4. Students can ask the in-room chatbot about those notes before/during the next focus block

## Flow

1. Register / sign in
2. Create or join a room from the dashboard
3. Start the timer — peers stay in sync
4. When focus ends, log what you studied; break begins
5. Track streaks and notes under **Progress**
