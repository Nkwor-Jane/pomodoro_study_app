import { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Users,
  BookOpen,
  MessageCircle,
  RotateCcw,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { ensureNotificationPermission, notify } from "../lib/notifications";
import { useAuthStore } from "../middleware/useAuthStore";
import { useStudyStore } from "../middleware/useStudyStore";
import { useWebRTC } from "../middleware/useWebRTC";
import AINotesPanel from "./AINotesPanel";
import NotesChatbot from "./NotesChatbot";
import VideoGrid from "./VideoGrid";

const formatTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
};

export default function StudyApp() {
  const {
    roomName,
    setRoom,
    setRoomMeta,
    roomMeta,
    isRunning,
    timeLeft,
    tick,
    logs,
    localStream,
    participants,
    messages,
    addLog,
    phase,
    focusSeconds,
    breakSeconds,
    setPhase,
    setShowRevisionPrompt,
    showRevisionPrompt,
    activeSessionId,
    setActiveSessionId,
    resetRoomState,
    breakNotes,
    setBreakNotes,
    upsertBreakNote,
    selectedBreakNoteId,
    setSelectedBreakNoteId,
  } = useStudyStore();

  const { sendChat, sendTimerAction, sendRoomEvent } = useWebRTC();
  const token = useAuthStore((s) => s.token);
  const [chatInput, setChatInput] = useState("");
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [revisionText, setRevisionText] = useState("");
  const [savingRevision, setSavingRevision] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [generatingNotes, setGeneratingNotes] = useState(false);
  const { roomName: roomParam } = useParams();
  const navigate = useNavigate();
  const memberCount = useStudyStore((s) => s.memberCount);
  const handlingPhaseEnd = useRef(false);
  const breakTranscript = useRef<{ sender: string; text: string }[]>([]);
  const revisionNotesThisBreak = useRef<string[]>([]);
  const lastMessageCount = useRef(0);
  const generatingLock = useRef(false);

  useEffect(() => {
    ensureNotificationPermission();
  }, []);

  useEffect(() => {
    if (!isRunning) return;
    const interval = setInterval(() => tick(), 1000);
    return () => clearInterval(interval);
  }, [isRunning, tick]);

  useEffect(() => {
    if (!roomParam || !token) return;
    const decoded = decodeURIComponent(roomParam);
    let cancelled = false;

    (async () => {
      try {
        const room = await api.getRoomByName(token, decoded);
        if (cancelled) return;
        setRoomMeta(room);
        setRoom(room.name);
        setJoinError(null);
        const notes = await api.listBreakNotes(token, room.id);
        if (!cancelled) setBreakNotes(notes);
      } catch (e) {
        if (!cancelled) {
          setJoinError(e instanceof Error ? e.message : "Room not found");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [roomParam, token, setRoom, setRoomMeta, setBreakNotes]);

  useEffect(() => {
    if (localStream) {
      const videoTrack = localStream.getVideoTracks()[0];
      if (videoTrack) videoTrack.enabled = videoEnabled;
    }
  }, [videoEnabled, localStream]);

  useEffect(() => {
    if (localStream) {
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack) audioTrack.enabled = audioEnabled;
    }
  }, [audioEnabled, localStream]);

  // Capture chat that happens during break for AI meeting notes.
  useEffect(() => {
    if (phase !== "break") {
      lastMessageCount.current = messages.length;
      return;
    }
    if (messages.length > lastMessageCount.current) {
      const fresh = messages.slice(lastMessageCount.current);
      for (const msg of fresh) {
        breakTranscript.current.push({
          sender: msg.sender,
          text: msg.text,
        });
      }
    }
    lastMessageCount.current = messages.length;
  }, [messages, phase]);

  const generateAiNotes = async (sessionId?: number | null) => {
    if (!token || !roomMeta || generatingLock.current) return;
    generatingLock.current = true;
    setGeneratingNotes(true);
    try {
      // Prefer break-phase chat; if empty (manual summarize), use recent room chat.
      const transcript =
        breakTranscript.current.length > 0
          ? breakTranscript.current
          : messages.slice(-40).map((m) => ({
              sender: m.sender,
              text: m.text,
            }));
      const note = await api.generateBreakNotes(token, {
        room_id: roomMeta.id,
        session_id: sessionId ?? undefined,
        transcript,
        revision_notes: revisionNotesThisBreak.current,
      });
      upsertBreakNote(note);
      sendRoomEvent("ai-notes", { note });
      addLog({
        id: Date.now(),
        type: "note",
        duration: 0,
        label: "AI break notes ready",
      });
      notify("AI notes ready", "Action points and focus recommendations are in.");
      breakTranscript.current = [];
      revisionNotesThisBreak.current = [];
    } catch (e) {
      console.error("AI notes failed", e);
      addLog({
        id: Date.now(),
        type: "note",
        duration: 0,
        label: "AI notes failed — try Summarize break",
      });
    } finally {
      setGeneratingNotes(false);
      generatingLock.current = false;
    }
  };

  // When a locally tracked phase hits zero, complete it and advance focus↔break.
  useEffect(() => {
    if (
      timeLeft !== 0 ||
      isRunning ||
      handlingPhaseEnd.current ||
      !roomName ||
      !activeSessionId
    ) {
      return;
    }

    handlingPhaseEnd.current = true;
    const finishedPhase = phase;
    const sessionId = activeSessionId;

    (async () => {
      if (token) {
        try {
          await api.completeSession(token, sessionId, true);
        } catch (e) {
          console.error("Failed to complete session", e);
        }
      }
      setActiveSessionId(null);

      if (finishedPhase === "focus") {
        notify(
          "Focus complete",
          "Nice work — take a short break, then note what you studied."
        );
        setShowRevisionPrompt(true);
        addLog({
          id: Date.now(),
          type: "phase",
          duration: focusSeconds,
          label: "Focus complete",
        });
        breakTranscript.current = [];
        const nextDuration = breakSeconds;
        sendTimerAction("phase", {
          phase: "break",
          duration: nextDuration,
          isRunning: true,
          focusSeconds,
          breakSeconds,
        });
        if (token && roomMeta) {
          try {
            const session = await api.startSession(token, {
              room_id: roomMeta.id,
              phase: "break",
              planned_seconds: nextDuration,
            });
            setActiveSessionId(session.id);
          } catch (e) {
            console.error(e);
          }
        }
      } else {
        notify("Break over", "AI is summarizing your discussion.");
        addLog({
          id: Date.now(),
          type: "phase",
          duration: breakSeconds,
          label: "Break complete",
        });
        await generateAiNotes(sessionId);
        const nextDuration = focusSeconds;
        sendTimerAction("phase", {
          phase: "focus",
          duration: nextDuration,
          isRunning: true,
          focusSeconds,
          breakSeconds,
        });
        if (token && roomMeta) {
          try {
            const session = await api.startSession(token, {
              room_id: roomMeta.id,
              phase: "focus",
              planned_seconds: nextDuration,
            });
            setActiveSessionId(session.id);
          } catch (e) {
            console.error(e);
          }
        }
      }
      handlingPhaseEnd.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    timeLeft,
    isRunning,
    phase,
    token,
    activeSessionId,
    roomName,
    roomMeta,
    focusSeconds,
    breakSeconds,
    sendTimerAction,
    setActiveSessionId,
    setShowRevisionPrompt,
    addLog,
  ]);

  const handleStartPause = async () => {
    if (isRunning) {
      sendTimerAction("pause", { timeLeft, phase });
      addLog({
        id: Date.now(),
        type: phase === "focus" ? "study" : "break",
        duration: (phase === "focus" ? focusSeconds : breakSeconds) - timeLeft,
        label: "Paused",
      });
      return;
    }

    const duration = timeLeft || (phase === "focus" ? focusSeconds : breakSeconds);
    sendTimerAction("start", {
      duration,
      phase,
      focusSeconds,
      breakSeconds,
    });
    addLog({
      id: Date.now(),
      type: phase === "focus" ? "study" : "break",
      duration,
      label: "Started",
    });
    notify(
      phase === "focus" ? "Focus started" : "Break started",
      `${formatTime(duration)} on the clock`
    );

    if (token && roomMeta && !activeSessionId) {
      try {
        const session = await api.startSession(token, {
          room_id: roomMeta.id,
          phase,
          planned_seconds: duration,
        });
        setActiveSessionId(session.id);
      } catch (e) {
        console.error(e);
      }
    }
  };

  const handleReset = () => {
    sendTimerAction("reset", { focusSeconds, breakSeconds });
    setActiveSessionId(null);
    setShowRevisionPrompt(false);
    setPhase("focus", focusSeconds, false);
  };

  const saveRevision = async () => {
    if (!token || !revisionText.trim()) return;
    setSavingRevision(true);
    try {
      await api.createRevisionLog(token, {
        content: revisionText.trim(),
        room_id: roomMeta?.id,
        session_id: activeSessionId ?? undefined,
      });
      revisionNotesThisBreak.current.push(revisionText.trim());
      addLog({
        id: Date.now(),
        type: "note",
        duration: 0,
        label: revisionText.trim().slice(0, 80),
      });
      setRevisionText("");
      setShowRevisionPrompt(false);
    } catch (e) {
      console.error(e);
    } finally {
      setSavingRevision(false);
    }
  };

  if (joinError) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-md w-full text-center space-y-4">
          <h1 className="text-xl font-semibold text-slate-900">Can’t join room</h1>
          <p className="text-sm text-slate-600">{joinError}</p>
          <button
            onClick={() => navigate("/")}
            className="w-full bg-[#1f4b99] text-white py-2.5 rounded-xl"
          >
            Back to dashboard
          </button>
        </div>
      </div>
    );
  }

  if (!roomName) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center text-slate-600">
        Joining room…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="bg-slate-900 border-b border-slate-800 p-4">
        <div className="flex items-center justify-between max-w-6xl mx-auto">
          <div className="flex items-center space-x-3">
            <BookOpen className="w-6 h-6 text-sky-400" />
            <h1 className="text-xl font-semibold">{roomName}</h1>
            <div className="flex items-center space-x-1 text-sm text-slate-400">
              <Users className="w-4 h-4" />
              <span>
                {memberCount} {memberCount === 1 ? "member" : "members"}
              </span>
            </div>
            <button
              onClick={() => {
                const link = `${window.location.origin}/room/${encodeURIComponent(roomName)}`;
                navigator.clipboard.writeText(link);
              }}
              className="ml-4 text-xs text-sky-400 hover:text-sky-200"
            >
              Copy invite link
            </button>
          </div>

          <button
            onClick={() => {
              resetRoomState();
              navigate("/");
            }}
            className="text-slate-400 hover:text-white transition-colors"
          >
            Leave room
          </button>
        </div>
      </header>

      <div className="flex flex-col lg:flex-row max-w-6xl mx-auto">
        <div className="flex-1 p-6 space-y-6">
          <VideoGrid
            localStream={localStream}
            participants={participants}
            videoEnabled={videoEnabled}
            audioEnabled={audioEnabled}
            setVideoEnabled={setVideoEnabled}
            setAudioEnabled={setAudioEnabled}
          />

          {roomMeta && token && (
            <div className="grid md:grid-cols-2 gap-4">
              <AINotesPanel
                notes={breakNotes}
                generating={generatingNotes}
                canGenerate={!!roomMeta}
                onGenerate={() => generateAiNotes(activeSessionId)}
                selectedNoteId={selectedBreakNoteId}
                onSelectNote={setSelectedBreakNoteId}
              />
              <NotesChatbot
                token={token}
                roomId={roomMeta.id}
                noteId={selectedBreakNoteId}
              />
            </div>
          )}
        </div>

        <div className="w-full lg:w-80 bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col min-h-[28rem]">
          <div className="p-6 border-b border-slate-800">
            <div className="text-center">
              <div className="text-6xl font-mono font-bold mb-3 text-sky-400">
                {formatTime(timeLeft)}
              </div>
              <div className="text-sm font-medium mb-4 text-sky-300">
                {phase === "focus"
                  ? isRunning
                    ? "Focus — cameras optional, stay quiet"
                    : "Focus ready"
                  : isRunning
                    ? "Break — chat & revise (AI listens)"
                    : "Break ready"}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handleStartPause}
                  className={`flex-1 py-3 px-4 rounded-lg font-medium transition-colors ${
                    isRunning
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-sky-600 hover:bg-sky-700"
                  }`}
                >
                  {isRunning ? (
                    <>
                      <Pause className="w-4 h-4 inline mr-2" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 inline mr-2" />
                      Start
                    </>
                  )}
                </button>
                <button
                  onClick={handleReset}
                  className="px-3 rounded-lg bg-slate-700 hover:bg-slate-600"
                  title="Reset to focus"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="p-6 border-b border-slate-800">
            <h3 className="flex items-center text-lg font-semibold mb-4">
              <MessageCircle className="w-5 h-5 mr-2" />
              Activity
            </h3>
            <div className="space-y-3 max-h-40 overflow-y-auto">
              {logs.length === 0 ? (
                <p className="text-sm text-slate-500">No activity yet</p>
              ) : (
                logs
                  .slice()
                  .reverse()
                  .map((log) => (
                    <div key={log.id} className="bg-slate-800 rounded-lg p-3">
                      <div className="text-xs text-slate-400 mb-1">
                        {new Date(log.id).toLocaleTimeString()}
                      </div>
                      <div className="text-sm">
                        {log.label || log.type}
                        {log.duration > 0 ? ` · ${log.duration}s` : ""}
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>

          <div className="p-6 flex-1 flex flex-col">
            <h3 className="font-semibold mb-2">Chat</h3>
            <div className="space-y-2 flex-1 overflow-y-auto mb-2 max-h-48">
              {messages.length === 0 ? (
                <p className="text-sm text-slate-500">No messages yet</p>
              ) : (
                messages.map((msg) => (
                  <div key={msg.id} className="text-sm bg-slate-800 rounded p-2">
                    <span className="font-medium text-sky-400">{msg.sender}: </span>
                    <span className="text-slate-200">{msg.text}</span>
                  </div>
                ))
              )}
            </div>
            <div className="flex space-x-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && chatInput.trim()) {
                    sendChat(chatInput);
                    setChatInput("");
                  }
                }}
                placeholder={
                  phase === "break"
                    ? "Discuss what you learned…"
                    : "Type a message..."
                }
                className="flex-1 px-3 py-2 rounded bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                onClick={() => {
                  if (!chatInput.trim()) return;
                  sendChat(chatInput);
                  setChatInput("");
                }}
                className="bg-sky-600 px-3 py-2 rounded text-sm hover:bg-sky-700 transition-colors"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      </div>

      {showRevisionPrompt && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white text-slate-900 rounded-2xl p-6 w-full max-w-md space-y-4">
            <h2 className="text-xl font-semibold">What did you study?</h2>
            <p className="text-sm text-slate-600">
              Capture a quick revision note — AI will use these during break
              summarization.
            </p>
            <textarea
              value={revisionText}
              onChange={(e) => setRevisionText(e.target.value)}
              rows={4}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
              placeholder="e.g. Finished chapter 4 practice problems on derivatives"
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowRevisionPrompt(false)}
                className="px-4 py-2 text-sm text-slate-600"
              >
                Skip
              </button>
              <button
                onClick={saveRevision}
                disabled={savingRevision || !revisionText.trim()}
                className="px-4 py-2 rounded-xl bg-[#1f4b99] text-white text-sm disabled:opacity-50"
              >
                {savingRevision ? "Saving…" : "Save note"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
