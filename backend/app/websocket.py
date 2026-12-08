# WebSocket signaling for timer sync, chat, and WebRTC
from typing import Dict, List, Optional

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

router = APIRouter()


class ConnectionManager:
    def __init__(self):
        self.rooms: Dict[str, List[tuple[WebSocket, str, Optional[str]]]] = {}
        self.room_states: Dict[str, dict] = {}

    async def connect(
        self,
        room: str,
        websocket: WebSocket,
        peer_id: str = None,
        username: str = None,
    ):
        if room not in self.rooms:
            self.rooms[room] = []
            self.room_states[room] = {
                "isRunning": False,
                "timeLeft": 25 * 60,
                "phase": "focus",
                "focusSeconds": 25 * 60,
                "breakSeconds": 5 * 60,
            }

        self.rooms[room].append((websocket, peer_id, username))

        if room in self.room_states:
            try:
                await websocket.send_json(
                    {"type": "timer-sync", "data": self.room_states[room]}
                )
            except Exception as e:
                print(f"Error sending timer sync: {e}")

        member_count = len(self.rooms[room])
        members = [
            {"id": pid, "username": uname or "Anonymous"}
            for _, pid, uname in self.rooms[room]
        ]
        await self.broadcast(
            room,
            {"type": "members", "count": member_count, "members": members},
        )
        await self.broadcast_except(
            room,
            websocket,
            {"type": "new-peer", "id": peer_id, "username": username},
        )

    def disconnect(self, room: str, websocket: WebSocket):
        if room not in self.rooms:
            return None

        peer_id = None
        for ws, pid, _ in self.rooms[room]:
            if ws == websocket:
                peer_id = pid
                break

        self.rooms[room] = [
            (ws, pid, uname)
            for ws, pid, uname in self.rooms[room]
            if ws != websocket
        ]

        if len(self.rooms[room]) == 0:
            del self.rooms[room]
            if room in self.room_states:
                del self.room_states[room]

        return peer_id

    async def broadcast(self, room: str, message: dict):
        if room not in self.rooms:
            return

        dead_connections = []
        for conn, _, _ in self.rooms[room]:
            try:
                await conn.send_json(message)
            except Exception as e:
                print(f"Error broadcasting to connection: {e}")
                dead_connections.append(conn)

        for conn in dead_connections:
            self.disconnect(room, conn)

    async def broadcast_except(
        self, room: str, exclude_ws: WebSocket, message: dict
    ):
        if room not in self.rooms:
            return

        dead_connections = []
        for conn, _, _ in self.rooms[room]:
            if conn != exclude_ws:
                try:
                    await conn.send_json(message)
                except Exception as e:
                    print(f"Error broadcasting to connection: {e}")
                    dead_connections.append(conn)

        for conn in dead_connections:
            self.disconnect(room, conn)

    async def send_to_peer(self, room: str, peer_id: str, message: dict):
        if room not in self.rooms:
            return

        for conn, pid, _ in self.rooms[room]:
            if pid == peer_id:
                try:
                    await conn.send_json(message)
                except Exception as e:
                    print(f"Error sending to peer {peer_id}: {e}")
                break

    def update_timer_state(
        self,
        room: str,
        is_running: bool,
        time_left: int,
        phase: Optional[str] = None,
        focus_seconds: Optional[int] = None,
        break_seconds: Optional[int] = None,
    ):
        if room not in self.room_states:
            self.room_states[room] = {
                "isRunning": False,
                "timeLeft": 25 * 60,
                "phase": "focus",
                "focusSeconds": 25 * 60,
                "breakSeconds": 5 * 60,
            }
        self.room_states[room]["isRunning"] = is_running
        self.room_states[room]["timeLeft"] = time_left
        if phase is not None:
            self.room_states[room]["phase"] = phase
        if focus_seconds is not None:
            self.room_states[room]["focusSeconds"] = focus_seconds
        if break_seconds is not None:
            self.room_states[room]["breakSeconds"] = break_seconds


manager = ConnectionManager()


@router.websocket("/ws/{room}")
async def websocket_endpoint(websocket: WebSocket, room: str):
    peer_id = None
    username = None
    await websocket.accept()

    try:
        data = await websocket.receive_json()
        if data.get("type") == "join":
            peer_id = data.get("id")
            username = data.get("username") or "Anonymous"
            focus_seconds = data.get("focusSeconds")
            break_seconds = data.get("breakSeconds")
            await manager.connect(room, websocket, peer_id, username)
            if focus_seconds or break_seconds:
                state = manager.room_states.get(room, {})
                manager.update_timer_state(
                    room,
                    state.get("isRunning", False),
                    state.get("timeLeft", focus_seconds or 25 * 60),
                    phase=state.get("phase", "focus"),
                    focus_seconds=focus_seconds or state.get("focusSeconds"),
                    break_seconds=break_seconds or state.get("breakSeconds"),
                )
        else:
            await websocket.close()
            return

        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")

            if msg_type == "chat":
                await manager.broadcast(
                    room,
                    {
                        "type": "chat",
                        "text": data.get("text"),
                        "sender": data.get("sender") or username or "Anonymous",
                        "from": data.get("from"),
                    },
                )

            elif msg_type == "timer":
                action = data.get("action")
                timer_data = data.get("data", {}) or {}

                if action == "start":
                    manager.update_timer_state(
                        room,
                        True,
                        timer_data.get("duration", 25 * 60),
                        phase=timer_data.get("phase"),
                        focus_seconds=timer_data.get("focusSeconds"),
                        break_seconds=timer_data.get("breakSeconds"),
                    )
                elif action == "pause":
                    manager.update_timer_state(
                        room,
                        False,
                        timer_data.get("timeLeft", 0),
                        phase=timer_data.get("phase"),
                    )
                elif action == "resume":
                    manager.update_timer_state(
                        room,
                        True,
                        timer_data.get("timeLeft", 0),
                        phase=timer_data.get("phase"),
                    )
                elif action == "reset":
                    focus = timer_data.get("focusSeconds", 25 * 60)
                    manager.update_timer_state(
                        room,
                        False,
                        focus,
                        phase="focus",
                        focus_seconds=focus,
                        break_seconds=timer_data.get("breakSeconds", 5 * 60),
                    )
                elif action == "phase":
                    manager.update_timer_state(
                        room,
                        timer_data.get("isRunning", True),
                        timer_data.get("duration", timer_data.get("timeLeft", 0)),
                        phase=timer_data.get("phase", "focus"),
                        focus_seconds=timer_data.get("focusSeconds"),
                        break_seconds=timer_data.get("breakSeconds"),
                    )

                await manager.broadcast(
                    room,
                    {
                        "type": "timer",
                        "action": action,
                        "data": timer_data,
                        "from": data.get("from"),
                    },
                )

            elif msg_type in ["offer", "answer", "candidate"]:
                to_peer = data.get("to")
                if to_peer:
                    await manager.send_to_peer(room, to_peer, data)
                else:
                    await manager.broadcast(room, data)

            else:
                await manager.broadcast(room, data)

    except WebSocketDisconnect:
        manager.disconnect(room, websocket)
        await manager.broadcast(room, {"type": "peer-left", "id": peer_id})
        room_members = manager.rooms.get(room, [])
        await manager.broadcast(
            room,
            {
                "type": "members",
                "count": len(room_members),
                "members": [
                    {"id": pid, "username": uname or "Anonymous"}
                    for _, pid, uname in room_members
                ],
            },
        )
    except Exception as e:
        print(f"Error in websocket for peer {peer_id}: {e}")
        import traceback

        traceback.print_exc()
        if peer_id and room:
            manager.disconnect(room, websocket)
            room_members = manager.rooms.get(room, [])
            if room_members:
                await manager.broadcast(
                    room, {"type": "members", "count": len(room_members)}
                )
