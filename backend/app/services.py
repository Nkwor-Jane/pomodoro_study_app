from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy.orm import Session, joinedload

from . import models, schemas
from .auth import hash_password


def create_user(db: Session, user: schemas.UserCreate) -> models.User:
    db_user = models.User(
        username=user.username.strip(),
        email=user.email.lower().strip(),
        hashed_password=hash_password(user.password),
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user


def create_room(
    db: Session, room: schemas.RoomCreate, owner_id: int
) -> models.Room:
    db_room = models.Room(
        name=room.name.strip(),
        owner_id=owner_id,
        focus_minutes=room.focus_minutes,
        break_minutes=room.break_minutes,
    )
    db.add(db_room)
    db.commit()
    db.refresh(db_room)
    return db_room


def get_rooms(db: Session, active_only: bool = True) -> list[models.Room]:
    query = db.query(models.Room).options(joinedload(models.Room.owner))
    if active_only:
        query = query.filter(models.Room.is_active.is_(True))
    return query.order_by(models.Room.created_at.desc()).all()


def get_room_by_name(db: Session, name: str) -> Optional[models.Room]:
    return (
        db.query(models.Room)
        .options(joinedload(models.Room.owner))
        .filter(models.Room.name == name)
        .first()
    )


def get_room_by_id(db: Session, room_id: int) -> Optional[models.Room]:
    return (
        db.query(models.Room)
        .options(joinedload(models.Room.owner))
        .filter(models.Room.id == room_id)
        .first()
    )


def create_message(
    db: Session, message: schemas.MessageCreate, user_id: int, room_id: int
) -> models.Message:
    db_msg = models.Message(
        content=message.content, user_id=user_id, room_id=room_id
    )
    db.add(db_msg)
    db.commit()
    db.refresh(db_msg)
    return db_msg


def get_messages(db: Session, room_id: int) -> list[models.Message]:
    return (
        db.query(models.Message)
        .options(joinedload(models.Message.user))
        .filter(models.Message.room_id == room_id)
        .order_by(models.Message.timestamp.asc())
        .all()
    )


def start_session(
    db: Session, user_id: int, payload: schemas.StudySessionCreate
) -> models.StudySession:
    session = models.StudySession(
        user_id=user_id,
        room_id=payload.room_id,
        phase=payload.phase,
        planned_seconds=payload.planned_seconds,
        completed=False,
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def complete_session(
    db: Session, session: models.StudySession, completed: bool = True
) -> models.StudySession:
    session.completed = completed
    session.ended_at = datetime.utcnow()
    db.add(session)

    if completed and session.phase == "focus":
        day = datetime.utcnow().strftime("%Y-%m-%d")
        streak = (
            db.query(models.DailyStreak)
            .filter(
                models.DailyStreak.user_id == session.user_id,
                models.DailyStreak.day == day,
            )
            .first()
        )
        if streak:
            streak.sessions_completed += 1
        else:
            db.add(
                models.DailyStreak(
                    user_id=session.user_id, day=day, sessions_completed=1
                )
            )

    db.commit()
    db.refresh(session)
    return session


def create_revision_log(
    db: Session, user_id: int, payload: schemas.RevisionLogCreate
) -> models.RevisionLog:
    log = models.RevisionLog(
        user_id=user_id,
        room_id=payload.room_id,
        session_id=payload.session_id,
        content=payload.content.strip(),
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


def get_revision_logs(db: Session, user_id: int) -> list[models.RevisionLog]:
    return (
        db.query(models.RevisionLog)
        .filter(models.RevisionLog.user_id == user_id)
        .order_by(models.RevisionLog.created_at.desc())
        .all()
    )


def _streak_lengths(days: list[str]) -> tuple[int, int]:
    if not days:
        return 0, 0
    day_set = set(days)
    sorted_days = sorted(day_set)
    best = 1
    run = 1
    for i in range(1, len(sorted_days)):
        prev = datetime.strptime(sorted_days[i - 1], "%Y-%m-%d").date()
        cur = datetime.strptime(sorted_days[i], "%Y-%m-%d").date()
        if (cur - prev).days == 1:
            run += 1
            best = max(best, run)
        else:
            run = 1

    today = datetime.utcnow().date()
    current = 0
    cursor = today
    # Allow streak to count if last activity was yesterday or today
    if today.strftime("%Y-%m-%d") not in day_set:
        yesterday = (today - timedelta(days=1)).strftime("%Y-%m-%d")
        if yesterday not in day_set:
            return 0, best
        cursor = today - timedelta(days=1)

    while cursor.strftime("%Y-%m-%d") in day_set:
        current += 1
        cursor -= timedelta(days=1)

    return current, max(best, current)


def get_progress(db: Session, user_id: int) -> schemas.ProgressOut:
    focus_sessions = (
        db.query(models.StudySession)
        .filter(
            models.StudySession.user_id == user_id,
            models.StudySession.phase == "focus",
            models.StudySession.completed.is_(True),
        )
        .all()
    )
    total_focus = len(focus_sessions)
    total_minutes = sum(s.planned_seconds for s in focus_sessions) // 60

    week_ago = datetime.utcnow() - timedelta(days=7)
    sessions_this_week = sum(
        1 for s in focus_sessions if s.ended_at and s.ended_at >= week_ago
    )

    streak_rows = (
        db.query(models.DailyStreak)
        .filter(models.DailyStreak.user_id == user_id)
        .all()
    )
    current_streak, best_streak = _streak_lengths([r.day for r in streak_rows])

    revision_count = (
        db.query(models.RevisionLog)
        .filter(models.RevisionLog.user_id == user_id)
        .count()
    )

    return schemas.ProgressOut(
        total_focus_sessions=total_focus,
        total_focus_minutes=total_minutes,
        current_streak_days=current_streak,
        best_streak_days=best_streak,
        sessions_this_week=sessions_this_week,
        revision_log_count=revision_count,
    )


def create_break_note(
    db: Session,
    *,
    room_id: int,
    created_by: int,
    transcript: str,
    summary: str,
    action_points: list[str],
    focus_recommendations: list[str],
    session_id: Optional[int] = None,
) -> models.BreakNote:
    note = models.BreakNote(
        room_id=room_id,
        session_id=session_id,
        created_by=created_by,
        transcript=transcript,
        summary=summary,
        action_points=action_points,
        focus_recommendations=focus_recommendations,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


def list_break_notes(db: Session, room_id: int) -> list[models.BreakNote]:
    return (
        db.query(models.BreakNote)
        .filter(models.BreakNote.room_id == room_id)
        .order_by(models.BreakNote.created_at.desc())
        .all()
    )


def get_break_note(db: Session, note_id: int) -> Optional[models.BreakNote]:
    return db.query(models.BreakNote).filter(models.BreakNote.id == note_id).first()


def format_notes_context(notes: list[models.BreakNote]) -> str:
    if not notes:
        return "No break notes have been saved for this room yet."
    blocks: list[str] = []
    for note in notes:
        actions = "\n".join(f"- {a}" for a in (note.action_points or []))
        focus = "\n".join(f"- {f}" for f in (note.focus_recommendations or []))
        blocks.append(
            "\n".join(
                [
                    f"Note #{note.id} ({note.created_at.isoformat()} UTC)",
                    f"Summary: {note.summary}",
                    "Action points:",
                    actions or "- (none)",
                    "Focus recommendations:",
                    focus or "- (none)",
                    "Transcript excerpt:",
                    (note.transcript or "")[:1500],
                ]
            )
        )
    return "\n\n---\n\n".join(blocks)

