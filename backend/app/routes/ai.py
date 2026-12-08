from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .. import models, schemas, services
from ..ai_service import answer_notes_question, generate_break_notes
from ..auth import get_current_user
from ..database import get_db

router = APIRouter(prefix="/ai", tags=["ai"])


def _note_out(note: models.BreakNote, used_fallback: bool = False) -> schemas.BreakNoteOut:
    return schemas.BreakNoteOut(
        id=note.id,
        room_id=note.room_id,
        session_id=note.session_id,
        created_by=note.created_by,
        transcript=note.transcript,
        summary=note.summary,
        action_points=list(note.action_points or []),
        focus_recommendations=list(note.focus_recommendations or []),
        created_at=note.created_at,
        used_fallback=used_fallback,
    )


@router.post("/break-notes", response_model=schemas.BreakNoteOut, status_code=201)
async def create_break_notes(
    payload: schemas.BreakNoteGenerate,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    room = services.get_room_by_id(db, payload.room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    transcript_text = "\n".join(
        f"{m.sender}: {m.text}".strip()
        for m in payload.transcript
        if m.text.strip()
    )

    generated = await generate_break_notes(
        room_name=room.name,
        transcript=transcript_text,
        revision_notes=payload.revision_notes,
    )

    note = services.create_break_note(
        db,
        room_id=room.id,
        created_by=user.id,
        session_id=payload.session_id,
        transcript=transcript_text,
        summary=generated["summary"],
        action_points=generated["action_points"],
        focus_recommendations=generated["focus_recommendations"],
    )
    return _note_out(note, used_fallback=bool(generated.get("used_fallback")))


@router.get("/break-notes", response_model=list[schemas.BreakNoteOut])
def list_room_break_notes(
    room_id: int = Query(...),
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    _ = user
    room = services.get_room_by_id(db, room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    return [_note_out(n) for n in services.list_break_notes(db, room_id)]


@router.get("/break-notes/{note_id}", response_model=schemas.BreakNoteOut)
def get_break_note(
    note_id: int,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    _ = user
    note = services.get_break_note(db, note_id)
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    return _note_out(note)


@router.post("/chat", response_model=schemas.NotesChatResponse)
async def notes_chat(
    payload: schemas.NotesChatRequest,
    db: Session = Depends(get_db),
    user: models.User = Depends(get_current_user),
):
    _ = user
    room = services.get_room_by_id(db, payload.room_id)
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    if payload.note_id:
        note = services.get_break_note(db, payload.note_id)
        if not note or note.room_id != payload.room_id:
            raise HTTPException(status_code=404, detail="Note not found")
        notes = [note]
    else:
        notes = services.list_break_notes(db, payload.room_id)[:5]

    context = services.format_notes_context(notes)
    history = [
        {"role": m.role, "content": m.content}
        for m in payload.history
        if m.role in {"user", "assistant"} and m.content.strip()
    ]
    answer = await answer_notes_question(
        question=payload.question,
        notes_context=context,
        chat_history=history,
    )
    return schemas.NotesChatResponse(
        answer=answer,
        note_ids=[n.id for n in notes],
    )
