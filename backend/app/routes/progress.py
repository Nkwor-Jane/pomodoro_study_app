from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..auth import get_current_user
from ..database import get_db

router = APIRouter(prefix="/progress", tags=["progress"])


@router.get("/me", response_model=schemas.ProgressOut)
def my_progress(
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    return services.get_progress(db, user.id)


@router.post("/revision-logs", response_model=schemas.RevisionLogOut, status_code=201)
def create_revision_log(
    payload: schemas.RevisionLogCreate,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    return services.create_revision_log(db, user.id, payload)


@router.get("/revision-logs", response_model=list[schemas.RevisionLogOut])
def list_revision_logs(
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    return services.get_revision_logs(db, user.id)
