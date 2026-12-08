from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    JSON,
)
from sqlalchemy.orm import relationship

from .database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, index=True, nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    rooms = relationship("Room", back_populates="owner")
    messages = relationship("Message", back_populates="user")
    sessions = relationship("StudySession", back_populates="user")
    revision_logs = relationship("RevisionLog", back_populates="user")
    break_notes = relationship("BreakNote", back_populates="created_by_user")


class Room(Base):
    __tablename__ = "rooms"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), unique=True, index=True, nullable=False)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    focus_minutes = Column(Integer, default=25, nullable=False)
    break_minutes = Column(Integer, default=5, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    owner = relationship("User", back_populates="rooms")
    messages = relationship("Message", back_populates="room", cascade="all, delete-orphan")
    sessions = relationship("StudySession", back_populates="room")
    revision_logs = relationship("RevisionLog", back_populates="room")
    break_notes = relationship("BreakNote", back_populates="room", cascade="all, delete-orphan")


class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, index=True)
    content = Column(Text, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    room_id = Column(Integer, ForeignKey("rooms.id"), nullable=False)

    user = relationship("User", back_populates="messages")
    room = relationship("Room", back_populates="messages")


class StudySession(Base):
    __tablename__ = "study_sessions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    room_id = Column(Integer, ForeignKey("rooms.id"), nullable=True)
    phase = Column(String(16), default="focus", nullable=False)  # focus | break
    planned_seconds = Column(Integer, nullable=False)
    completed = Column(Boolean, default=False, nullable=False)
    started_at = Column(DateTime, default=datetime.utcnow)
    ended_at = Column(DateTime, nullable=True)

    user = relationship("User", back_populates="sessions")
    room = relationship("Room", back_populates="sessions")
    revision_logs = relationship("RevisionLog", back_populates="session")


class RevisionLog(Base):
    __tablename__ = "revision_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    room_id = Column(Integer, ForeignKey("rooms.id"), nullable=True)
    session_id = Column(Integer, ForeignKey("study_sessions.id"), nullable=True)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="revision_logs")
    room = relationship("Room", back_populates="revision_logs")
    session = relationship("StudySession", back_populates="revision_logs")


class DailyStreak(Base):
    """One row per user per calendar day with at least one completed focus session."""

    __tablename__ = "daily_streaks"
    __table_args__ = (UniqueConstraint("user_id", "day", name="uq_user_day"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    day = Column(String(10), nullable=False)  # YYYY-MM-DD UTC
    sessions_completed = Column(Integer, default=1, nullable=False)


class BreakNote(Base):
    """AI meeting notes captured from a break-time discussion."""

    __tablename__ = "break_notes"

    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(Integer, ForeignKey("rooms.id"), nullable=False, index=True)
    session_id = Column(Integer, ForeignKey("study_sessions.id"), nullable=True)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    transcript = Column(Text, nullable=False, default="")
    summary = Column(Text, nullable=False, default="")
    action_points = Column(JSON, nullable=False, default=list)
    focus_recommendations = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime, default=datetime.utcnow)

    room = relationship("Room", back_populates="break_notes")
    created_by_user = relationship("User", back_populates="break_notes")
    session = relationship("StudySession")

