from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..auth import get_current_user
from ..database import get_db

router = APIRouter(prefix="/chat", tags=["chat"])


def _message_out(msg: models.Message) -> schemas.MessageOut:
    return schemas.MessageOut(
        id=msg.id,
        content=msg.content,
        user_id=msg.user_id,
        room_id=msg.room_id,
        timestamp=msg.timestamp,
        username=msg.user.username if msg.user else None,
    )


@router.post("/{room_id}", response_model=schemas.MessageOut)
def send_message(
    room_id: int,
    msg: schemas.MessageCreate,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    room = services.get_room_by_id(db, room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    created = services.create_message(db, msg, user_id=user.id, room_id=room_id)
    created = services.get_messages(db, room_id)[-1]
    return _message_out(created)


@router.get("/{room_id}", response_model=list[schemas.MessageOut])
def get_messages(
    room_id: int,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    _ = user
    return [_message_out(m) for m in services.get_messages(db, room_id)]
