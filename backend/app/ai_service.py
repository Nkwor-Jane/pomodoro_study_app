"""OpenAI-compatible helpers for break notes and the notes chatbot."""

from __future__ import annotations

import json
import re
from typing import Any

import httpx

from .config import get_settings


class AINotConfiguredError(RuntimeError):
    pass


class AIRequestError(RuntimeError):
    pass


def ai_configured() -> bool:
    return bool(get_settings().openai_api_key.strip())


async def _chat_completion(
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.4,
    response_json: bool = False,
) -> str:
    settings = get_settings()
    if not settings.openai_api_key.strip():
        raise AINotConfiguredError(
            "OPENAI_API_KEY is not set. Add it to backend/.env to enable AI features."
        )

    url = f"{settings.openai_base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.openai_api_key}",
        "Content-Type": "application/json",
    }
    payload: dict[str, Any] = {
        "model": settings.openai_model,
        "messages": messages,
        "temperature": temperature,
    }
    if response_json:
        payload["response_format"] = {"type": "json_object"}

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            res = await client.post(url, headers=headers, json=payload)
    except httpx.HTTPError as exc:
        raise AIRequestError(f"AI provider request failed: {exc}") from exc

    if res.status_code >= 400:
        raise AIRequestError(
            f"AI provider error ({res.status_code}): {res.text[:400]}"
        )

    data = res.json()
    try:
        return data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise AIRequestError("Unexpected AI provider response shape") from exc


def _fallback_notes(transcript: str, room_name: str) -> dict[str, Any]:
    lines = [ln.strip() for ln in transcript.splitlines() if ln.strip()]
    topics = []
    for line in lines[-8:]:
        cleaned = re.sub(r"^[^:]+:\s*", "", line)
        if cleaned:
            topics.append(cleaned[:120])
    summary = (
        f"Break discussion in {room_name}. "
        + (" ".join(topics[:3]) if topics else "No chat messages were captured.")
    )
    actions = [
        "Review the topics raised during this break before the next focus block.",
        "Assign one person to summarize unanswered questions in chat.",
    ]
    if topics:
        actions.insert(0, f"Follow up on: {topics[0]}")
    focus = topics[:3] or [
        "Clarify the hardest concept from the last focus block",
        "Practice one worked example together next break",
    ]
    return {
        "summary": summary,
        "action_points": actions[:5],
        "focus_recommendations": focus[:5],
        "used_fallback": True,
    }


def _parse_json_content(content: str) -> dict[str, Any]:
    content = content.strip()
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", content, re.DOTALL)
        if match:
            return json.loads(match.group(0))
        raise


async def generate_break_notes(
    *,
    room_name: str,
    transcript: str,
    revision_notes: list[str] | None = None,
) -> dict[str, Any]:
    transcript = transcript.strip()
    if not transcript:
        return {
            "summary": f"No break discussion was captured in {room_name}.",
            "action_points": [
                "Use the next break to compare what each person studied.",
                "Write one question you still have before focus resumes.",
            ],
            "focus_recommendations": [
                "Revisit the weakest topic from the last focus block",
                "Do one short practice problem together next break",
            ],
            "used_fallback": True,
        }

    if not ai_configured():
        return _fallback_notes(transcript, room_name)

    revision_block = ""
    if revision_notes:
        revision_block = "Individual revision notes:\n- " + "\n- ".join(
            revision_notes[:12]
        )

    system = (
        "You are a study coach for a student Pomodoro room. "
        "From a break-time chat transcript, produce concise meeting notes. "
        "Return JSON with keys: summary (string), action_points (array of strings), "
        "focus_recommendations (array of strings). "
        "Action points should be concrete next steps for the students. "
        "Focus recommendations should suggest what to concentrate on in the next focus block. "
        "Keep each list to at most 5 items. Be specific to the transcript."
    )
    user = (
        f"Room: {room_name}\n\n"
        f"Break chat transcript:\n{transcript}\n\n"
        f"{revision_block}"
    )

    try:
        content = await _chat_completion(
            [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            response_json=True,
        )
        data = _parse_json_content(content)
        return {
            "summary": str(data.get("summary") or "").strip()
            or "Break notes generated.",
            "action_points": [
                str(x).strip() for x in (data.get("action_points") or []) if str(x).strip()
            ][:5],
            "focus_recommendations": [
                str(x).strip()
                for x in (data.get("focus_recommendations") or [])
                if str(x).strip()
            ][:5],
            "used_fallback": False,
        }
    except (AIRequestError, json.JSONDecodeError, ValueError):
        return _fallback_notes(transcript, room_name)


async def answer_notes_question(
    *,
    question: str,
    notes_context: str,
    chat_history: list[dict[str, str]] | None = None,
) -> str:
    question = question.strip()
    if not question:
        return "Ask a question about your break notes, action points, or focus recommendations."

    if not ai_configured():
        # Lightweight offline answer from context
        lower_q = question.lower()
        if "action" in lower_q:
            return (
                "From the saved notes, check the Action points section. "
                "AI chat answers need OPENAI_API_KEY configured for fuller replies.\n\n"
                f"Notes context:\n{notes_context[:1200]}"
            )
        if "focus" in lower_q:
            return (
                "Look at Focus recommendations in the latest break notes. "
                "Add OPENAI_API_KEY for conversational answers grounded in those notes.\n\n"
                f"Notes context:\n{notes_context[:1200]}"
            )
        return (
            "AI chatbot needs OPENAI_API_KEY in backend/.env. "
            "Meanwhile, here are the notes I can see:\n\n"
            f"{notes_context[:1500]}"
        )

    system = (
        "You are a helpful study assistant for students in a Pomodoro room. "
        "Answer ONLY using the provided break notes, action points, focus recommendations, "
        "and transcripts. If the notes do not contain the answer, say so and suggest what "
        "to discuss in the next break. Keep answers concise and actionable."
    )
    messages: list[dict[str, str]] = [{"role": "system", "content": system}]
    messages.append(
        {
            "role": "user",
            "content": f"Study notes context:\n{notes_context}\n\n---\n",
        }
    )
    for turn in (chat_history or [])[-8:]:
        role = turn.get("role")
        content = (turn.get("content") or "").strip()
        if role in {"user", "assistant"} and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": question})

    return (await _chat_completion(messages, temperature=0.3)).strip()
