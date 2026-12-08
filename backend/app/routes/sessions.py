from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..auth import get_current_user
from ..database import get_db

router = APIRouter(prefix="/sessions", tags=["sessions"])


@router.post("/", response_model=schemas.StudySessionOut, status_code=201)
def start_session(
    payload: schemas.StudySessionCreate,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    if payload.phase not in {"focus", "break"}:
        raise HTTPException(status_code=400, detail="phase must be focus or break")
    return services.start_session(db, user.id, payload)


@router.post("/{session_id}/complete", response_model=schemas.StudySessionOut)
def complete_session(
    session_id: int,
    payload: schemas.StudySessionComplete,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    session = (
        db.query(models.StudySession)
        .filter(models.StudySession.id == session_id)
        .first()
    )
    if not session or session.user_id != user.id:
        raise HTTPException(status_code=404, detail="Session not found")
    return services.complete_session(db, session, completed=payload.completed)
