from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class UserBase(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    email: EmailStr


class UserCreate(UserBase):
    password: str = Field(min_length=6, max_length=128)


class UserLogin(BaseModel):
    login: str  # username or email
    password: str


class UserOut(BaseModel):
    id: int
    username: str
    email: EmailStr
    created_at: datetime

    class Config:
        from_attributes = True


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class RoomBase(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    focus_minutes: int = Field(default=25, ge=1, le=120)
    break_minutes: int = Field(default=5, ge=1, le=60)


class RoomCreate(RoomBase):
    pass


class RoomOut(RoomBase):
    id: int
    owner_id: int
    is_active: bool
    created_at: datetime
    owner_username: Optional[str] = None

    class Config:
        from_attributes = True


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=2000)


class MessageOut(BaseModel):
    id: int
    content: str
    user_id: int
    room_id: int
    timestamp: datetime
    username: Optional[str] = None

    class Config:
        from_attributes = True


class StudySessionCreate(BaseModel):
    room_id: Optional[int] = None
    phase: str = "focus"
    planned_seconds: int = Field(ge=1)


class StudySessionComplete(BaseModel):
    completed: bool = True


class StudySessionOut(BaseModel):
    id: int
    user_id: int
    room_id: Optional[int]
    phase: str
    planned_seconds: int
    completed: bool
    started_at: datetime
    ended_at: Optional[datetime]

    class Config:
        from_attributes = True


class RevisionLogCreate(BaseModel):
    content: str = Field(min_length=1, max_length=5000)
    room_id: Optional[int] = None
    session_id: Optional[int] = None


class RevisionLogOut(BaseModel):
    id: int
    user_id: int
    room_id: Optional[int]
    session_id: Optional[int]
    content: str
    created_at: datetime

    class Config:
        from_attributes = True


class ProgressOut(BaseModel):
    total_focus_sessions: int
    total_focus_minutes: int
    current_streak_days: int
    best_streak_days: int
    sessions_this_week: int
    revision_log_count: int


class TranscriptMessage(BaseModel):
    sender: str
    text: str


class BreakNoteGenerate(BaseModel):
    room_id: int
    session_id: Optional[int] = None
    transcript: list[TranscriptMessage] = Field(default_factory=list)
    revision_notes: list[str] = Field(default_factory=list)


class BreakNoteOut(BaseModel):
    id: int
    room_id: int
    session_id: Optional[int]
    created_by: int
    transcript: str
    summary: str
    action_points: list[str]
    focus_recommendations: list[str]
    created_at: datetime
    used_fallback: bool = False

    class Config:
        from_attributes = True


class NotesChatMessage(BaseModel):
    role: str  # user | assistant
    content: str


class NotesChatRequest(BaseModel):
    room_id: int
    question: str = Field(min_length=1, max_length=2000)
    note_id: Optional[int] = None
    history: list[NotesChatMessage] = Field(default_factory=list)


class NotesChatResponse(BaseModel):
    answer: str
    note_ids: list[int] = Field(default_factory=list)

