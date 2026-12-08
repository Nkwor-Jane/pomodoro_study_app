from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .database import Base, engine
from .routes import ai, auth, chat, progress, rooms, sessions
from . import websocket

settings = get_settings()
Base.metadata.create_all(bind=engine)

app = FastAPI(title="StudyTogether Pomodoro", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(rooms.router)
app.include_router(chat.router)
app.include_router(sessions.router)
app.include_router(progress.router)
app.include_router(ai.router)
app.include_router(websocket.router)


@app.get("/health")
def health():
    return {"status": "ok"}
