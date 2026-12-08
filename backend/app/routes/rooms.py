from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..auth import get_current_user
from ..database import get_db

router = APIRouter(prefix="/rooms", tags=["rooms"])


def _room_out(room: models.Room) -> schemas.RoomOut:
    return schemas.RoomOut(
        id=room.id,
        name=room.name,
        owner_id=room.owner_id,
        focus_minutes=room.focus_minutes,
        break_minutes=room.break_minutes,
        is_active=room.is_active,
        created_at=room.created_at,
        owner_username=room.owner.username if room.owner else None,
    )


@router.post("/", response_model=schemas.RoomOut, status_code=status.HTTP_201_CREATED)
def create_room(
    room: schemas.RoomCreate,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    existing = services.get_room_by_name(db, room.name.strip())
    if existing:
        raise HTTPException(status_code=400, detail="Room name already exists")
    created = services.create_room(db, room, owner_id=user.id)
    created = services.get_room_by_id(db, created.id)
    return _room_out(created)


@router.get("/", response_model=list[schemas.RoomOut])
def list_rooms(
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    _ = user
    return [_room_out(r) for r in services.get_rooms(db)]


@router.get("/by-name/{name}", response_model=schemas.RoomOut)
def get_room_by_name(
    name: str,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    _ = user
    room = services.get_room_by_name(db, name)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    return _room_out(room)


@router.get("/{room_id}", response_model=schemas.RoomOut)
def get_room(
    room_id: int,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    _ = user
    room = services.get_room_by_id(db, room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    return _room_out(room)
