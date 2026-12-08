import { useCallback, useEffect, useRef } from "react";
import { getWsUrl } from "../lib/api";
import { useAuthStore } from "./useAuthStore";
import { useStudyStore, type TimerPhase } from "./useStudyStore";

export const useWebRTC = () => {
  const roomName = useStudyStore((s) => s.roomName);
  const addParticipant = useStudyStore((s) => s.addParticipant);
  const removeParticipant = useStudyStore((s) => s.removeParticipant);
  const setLocalStream = useStudyStore((s) => s.setLocalStream);
  const setMemberCount = useStudyStore((s) => s.setMemberCount);
  const addMessage = useStudyStore((s) => s.addMessage);
  const upsertBreakNote = useStudyStore((s) => s.upsertBreakNote);
  const setTimerState = useStudyStore((s) => s.setTimerState);
  const startTimer = useStudyStore((s) => s.startTimer);
  const setPhase = useStudyStore((s) => s.setPhase);
  const setPhaseConfig = useStudyStore((s) => s.setPhaseConfig);
  const focusSeconds = useStudyStore((s) => s.focusSeconds);
  const breakSeconds = useStudyStore((s) => s.breakSeconds);

  const username = useAuthStore((s) => s.user?.username) || "Anonymous";

  const wsRef = useRef<WebSocket | null>(null);
  const peers = useRef<{ [id: string]: RTCPeerConnection }>({});
  const localStream = useRef<MediaStream | null>(null);
  const myId = useRef<string>(Math.random().toString(36).substr(2, 9));
  const hasJoined = useRef(false);
  const focusSecondsRef = useRef(focusSeconds);
  const breakSecondsRef = useRef(breakSeconds);
  const usernameRef = useRef(username);
  focusSecondsRef.current = focusSeconds;
  breakSecondsRef.current = breakSeconds;
  usernameRef.current = username;

  const handleTimerAction = useCallback(
    (action: string, data: Record<string, unknown> = {}) => {
      const focus = focusSecondsRef.current;
      const brk = breakSecondsRef.current;
      switch (action) {
        case "start":
          if (data.phase) {
            setPhase(
              data.phase as TimerPhase,
              (data.duration as number) || focus,
              true
            );
          } else {
            startTimer((data.duration as number) || focus);
          }
          break;
        case "pause":
          setTimerState(
            false,
            (data.timeLeft as number) || 0,
            data.phase as TimerPhase | undefined
          );
          break;
        case "resume":
          setTimerState(
            true,
            (data.timeLeft as number) || 0,
            data.phase as TimerPhase | undefined
          );
          break;
        case "reset":
          setPhase("focus", (data.focusSeconds as number) || focus, false);
          setPhaseConfig(
            (data.focusSeconds as number) || focus,
            (data.breakSeconds as number) || brk
          );
          break;
        case "phase":
          setPhase(
            (data.phase as TimerPhase) || "focus",
            (data.duration as number) ||
              (data.timeLeft as number) ||
              focus,
            data.isRunning !== false
          );
          break;
      }
    },
    [setPhase, setPhaseConfig, setTimerState, startTimer]
  );

  const handleTimerActionRef = useRef(handleTimerAction);
  handleTimerActionRef.current = handleTimerAction;

  useEffect(() => {
    if (!roomName) return;

    const ws = new WebSocket(getWsUrl(roomName));
    wsRef.current = ws;

    const createPeer = (peerId: string) => {
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
        ],
      });

      peers.current[peerId] = pc;

      if (localStream.current) {
        localStream.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStream.current!);
        });
      }

      pc.ontrack = (event) => {
        addParticipant(peerId, event.streams[0]);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          ws.send(
            JSON.stringify({
              type: "candidate",
              candidate: event.candidate,
              from: myId.current,
              to: peerId,
            })
          );
        }
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === "failed" ||
          pc.connectionState === "disconnected"
        ) {
          removeParticipant(peerId);
        }
      };

      return pc;
    };

    navigator.mediaDevices
      .getUserMedia({ video: true, audio: true })
      .then((stream) => {
        localStream.current = stream;
        setLocalStream(stream);
      })
      .catch((err) => console.error("Media error:", err));

    ws.onopen = () => {
      if (!hasJoined.current) {
        ws.send(
          JSON.stringify({
            type: "join",
            id: myId.current,
            username: usernameRef.current,
            focusSeconds: focusSecondsRef.current,
            breakSeconds: breakSecondsRef.current,
          })
        );
        hasJoined.current = true;
      }
    };

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data);

      switch (msg.type) {
        case "new-peer":
          if (msg.id !== myId.current && localStream.current) {
            const pc = createPeer(msg.id);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            ws.send(
              JSON.stringify({
                type: "offer",
                offer,
                from: myId.current,
                to: msg.id,
              })
            );
          }
          break;

        case "offer":
          if (msg.to === myId.current || !msg.to) {
            const pc = createPeer(msg.from);
            await pc.setRemoteDescription(new RTCSessionDescription(msg.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            ws.send(
              JSON.stringify({
                type: "answer",
                answer,
                from: myId.current,
                to: msg.from,
              })
            );
          }
          break;

        case "answer":
          if (msg.to === myId.current) {
            const pc = peers.current[msg.from];
            if (pc) {
              await pc.setRemoteDescription(
                new RTCSessionDescription(msg.answer)
              );
            }
          }
          break;

        case "candidate":
          if (msg.to === myId.current || !msg.to) {
            const pc = peers.current[msg.from];
            if (pc && msg.candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            }
          }
          break;

        case "members":
          setMemberCount(msg.count);
          break;

        case "chat":
          if (msg.from !== myId.current) {
            addMessage({
              id: Date.now() + Math.random(),
              sender: msg.sender || "Anonymous",
              text: msg.text,
              timestamp: Date.now(),
            });
          }
          break;

        case "timer":
          if (msg.from !== myId.current) {
            handleTimerActionRef.current(msg.action, msg.data || {});
          }
          break;

        case "timer-sync":
          if (msg.data) {
            if (msg.data.focusSeconds || msg.data.breakSeconds) {
              setPhaseConfig(
                msg.data.focusSeconds || focusSecondsRef.current,
                msg.data.breakSeconds || breakSecondsRef.current
              );
            }
            setTimerState(
              !!msg.data.isRunning,
              msg.data.timeLeft ?? focusSecondsRef.current,
              (msg.data.phase as TimerPhase) || "focus"
            );
          }
          break;

        case "peer-left":
          if (peers.current[msg.id]) {
            peers.current[msg.id].close();
            delete peers.current[msg.id];
            removeParticipant(msg.id);
          }
          break;

        case "ai-notes":
          if (msg.note && msg.from !== myId.current) {
            upsertBreakNote(msg.note);
          }
          break;
      }
    };

    ws.onerror = (error) => console.error("WebSocket error:", error);
    ws.onclose = () => {
      hasJoined.current = false;
    };

    return () => {
      Object.values(peers.current).forEach((pc) => pc.close());
      peers.current = {};
      localStream.current?.getTracks().forEach((track) => track.stop());
      setLocalStream(null);
      if (ws.readyState === WebSocket.OPEN) ws.close();
      hasJoined.current = false;
    };
  }, [
    roomName,
    addParticipant,
    removeParticipant,
    setLocalStream,
    setMemberCount,
    addMessage,
    upsertBreakNote,
    setPhaseConfig,
    setTimerState,
  ]);

  const sendChat = useCallback(
    (text: string) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "chat",
            text,
            sender: usernameRef.current,
            from: myId.current,
          })
        );
        addMessage({
          id: Date.now(),
          sender: "You",
          text,
          timestamp: Date.now(),
        });
      }
    },
    [addMessage]
  );

  const sendTimerAction = useCallback(
    (action: string, data: Record<string, unknown>) => {
      handleTimerAction(action, data);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "timer",
            action,
            data,
            from: myId.current,
          })
        );
      }
    },
    [handleTimerAction]
  );

  const sendRoomEvent = useCallback((type: string, payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type,
          ...payload,
          from: myId.current,
        })
      );
    }
  }, []);

  return { sendChat, sendTimerAction, sendRoomEvent, peerId: myId };
};
