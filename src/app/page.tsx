"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import { clampLiftPosition, createId, mergeRoomState, moveCard, publicCards, removePlayer, revealCard, type Card, type LiftPreview, type Player, type RoomState } from "@/lib/room";
import { topics } from "@/lib/topics";

const ThreeCardBoard = dynamic(() => import("@/components/ThreeCardBoard"), { ssr: false });
const colors = ["#c45337", "#5a709f", "#73936b", "#ca934d", "#866c9b", "#397d7b", "#b55e79", "#7c7553"];
const uniquePlayerColors = (players: Player[]) => {
  const used = new Set<string>();
  return players.map((player) => {
    const color = used.has(player.color) ? colors.find((candidate) => !used.has(candidate)) ?? player.color : player.color;
    used.add(color);
    return color === player.color ? player : { ...player, color };
  });
};
const emptyRoom: RoomState = { players: [], cards: [], topic: "", topicChoices: [], phase: "waiting", resolutionIndex: 0, roundWon: null, started: false, round: 1, hostId: "" };
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const shortId = () => createId();
const secretTopic = (room: string, playerId: string) => `ito-secret:${room}:${playerId}`;
type OpenRoom = { code: string; hostName: string; playerCount: number };
type LobbyPresence = { roomCode: string; hostName: string; started: boolean };

export default function Home() {
  const [room, setRoom] = useState("");
  const [name, setName] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [openRooms, setOpenRooms] = useState<OpenRoom[]>([]);
  const [roomListError, setRoomListError] = useState("");
  const [state, setState] = useState<RoomState>(emptyRoom);
  const stateRef = useRef(state);
  const myNumbersRef = useRef<Record<string, number>>({});
  const [myNumbers, setMyNumbers] = useState<Record<string, number>>({});
  const [channel, setChannel] = useState<RealtimeChannel | null>(null);
  const [privateChannel, setPrivateChannel] = useState<RealtimeChannel | null>(null);
  const channelsRef = useRef<RealtimeChannel[]>([]);
  const lobbyChannelRef = useRef<RealtimeChannel | null>(null);
  const lobbySubscribedRef = useRef(false);
  const lobbyPresenceRef = useRef<LobbyPresence | null>(null);
  const [connected, setConnected] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const [notice, setNotice] = useState("");
  const [liftPreview, setLiftPreview] = useState<LiftPreview | null>(null);
  const [liftRendererReady, setLiftRendererReady] = useState(false);
  const [liftGrabOffset, setLiftGrabOffset] = useState<{ x: number; y: number } | null>(null);
  const activeLiftRef = useRef<LiftPreview | null>(null);
  const lastLiftBroadcastAt = useRef(0);
  const liftExpiryRef = useRef<{ id: number; playerId: string; cardId: string } | undefined>(undefined);
  const lastDropTarget = useRef("");
  const [showRules, setShowRules] = useState(false);
  const [showMyNumber, setShowMyNumber] = useState(false);
  const [pendingRevealId, setPendingRevealId] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");

  const setNumbers = useCallback((next: Record<string, number>) => {
    myNumbersRef.current = next;
    setMyNumbers(next);
  }, []);

  useEffect(() => {
    if (!supabase || !playerId) return;
    const lobbyChannel = supabase.channel("ito-public-lobby", { config: { presence: { key: playerId } } });
    lobbyChannelRef.current = lobbyChannel;
    lobbyChannel.on("presence", { event: "sync" }, () => {
      const grouped = new Map<string, OpenRoom>();
      for (const presences of Object.values(lobbyChannel.presenceState())) {
        for (const raw of presences) {
          const presence = raw as { roomCode?: string; hostName?: string; started?: boolean };
          const code = presence.roomCode;
          if (!code || presence.started) continue;
          const existing = grouped.get(code);
          if (existing) existing.playerCount += 1;
          else grouped.set(code, { code, hostName: presence.hostName || "ผู้เล่น", playerCount: 1 });
        }
      }
      setOpenRooms([...grouped.values()].sort((first, second) => first.code.localeCompare(second.code)));
    });
    lobbyChannel.subscribe((status, error) => {
      if (status === "SUBSCRIBED") {
        lobbySubscribedRef.current = true;
        setRoomListError("");
        if (lobbyPresenceRef.current) {
          void lobbyChannel.track(lobbyPresenceRef.current).then((trackStatus) => {
            if (trackStatus !== "ok") setRoomListError("ประกาศห้องไม่สำเร็จ ลองรีเฟรชหน้า");
          });
        }
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        lobbySubscribedRef.current = false;
        setRoomListError(error?.message || "เชื่อมต่อรายการห้องไม่สำเร็จ ลองรีเฟรชหน้า");
      }
    });
    return () => {
      lobbySubscribedRef.current = false;
      lobbyPresenceRef.current = null;
      if (lobbyChannelRef.current === lobbyChannel) lobbyChannelRef.current = null;
      void supabase?.removeChannel(lobbyChannel);
    };
  }, [playerId]);

  useEffect(() => {
    const lobbyChannel = lobbyChannelRef.current;
    if (!lobbyChannel) { lobbyPresenceRef.current = null; return; }
    if (!connected || !room || !playerId) {
      lobbyPresenceRef.current = null;
      if (lobbySubscribedRef.current) void lobbyChannel.untrack();
      return;
    }
    const host = state.players.find((player) => player.id === state.hostId);
    const presence = { roomCode: room, hostName: host?.name || name.trim() || "ผู้เล่น", started: state.started };
    lobbyPresenceRef.current = presence;
    if (lobbySubscribedRef.current) {
      void lobbyChannel.track(presence).then((trackStatus) => {
        if (trackStatus !== "ok") setRoomListError("ประกาศห้องไม่สำเร็จ ลองรีเฟรชหน้า");
      });
    }
  }, [connected, name, playerId, room, state.hostId, state.players, state.started]);

  const onLiftRendererReady = useCallback((ready: boolean) => setLiftRendererReady(ready), []);

  const commit = useCallback((next: RoomState, send = true) => {
    const safe = { ...next, cards: publicCards(next.cards) };
    stateRef.current = safe;
    setState(safe);
    if (send && channel) void channel.send({ type: "broadcast", event: "room-state", payload: safe });
  }, [channel]);

  const shareSecret = useCallback(async (targetPlayer: string, cardId: string, number: number) => {
    if (!supabase) return;
    const outgoing = supabase.channel(secretTopic(room, targetPlayer));
    await outgoing.send({ type: "broadcast", event: "private-number", payload: { cardId, number } });
    await supabase.removeChannel(outgoing);
  }, [room]);

  useEffect(() => {
    const savedId = localStorage.getItem("ito-player") || shortId();
    localStorage.setItem("ito-player", savedId);
    setPlayerId(savedId);
    const queryRoom = new URLSearchParams(location.search).get("room");
    if (queryRoom) setRoom(queryRoom.toUpperCase());
    const savedTheme = localStorage.getItem("ito-theme");
    const initialTheme = savedTheme === "dark" || savedTheme === "light" ? savedTheme : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    setTheme(initialTheme);
    document.documentElement.dataset.theme = initialTheme;
  }, []);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("ito-theme", next);
    document.documentElement.dataset.theme = next;
  };

  const enterRoom = async (create: boolean, selectedRoom?: string) => {
    const code = create ? shortId().slice(0, 6) : (selectedRoom ?? room).trim().toUpperCase();
    const cleanName = name.trim();
    if (!cleanName || !code) { setNotice("ใส่ชื่อเล่นกับรหัสห้องก่อนนะ"); return; }
    if (!supabase) { setConnectionError("ยังไม่ได้ตั้งค่า Supabase URL หรือ key ในไฟล์ .env"); return; }
    if (channel) await supabase.removeChannel(channel);
    if (privateChannel) await supabase.removeChannel(privateChannel);
    channelsRef.current = [];
    setConnectionError(""); setNotice(""); setRoom(code); setConnected(false);
    const player: Player = { id: playerId, name: cleanName, color: colors[0] };
    const roomChannel = supabase.channel(`ito-room:${code}`, { config: { broadcast: { self: false }, presence: { key: playerId } } });
    const ownSecretChannel = supabase.channel(secretTopic(code, playerId), { config: { broadcast: { self: false } } });
    channelsRef.current = [roomChannel, ownSecretChannel];
    ownSecretChannel.on("broadcast", { event: "private-number" }, ({ payload }) => {
      const data = payload as { cardId: string; number: number };
      setNumbers({ ...myNumbersRef.current, [data.cardId]: data.number });
    });
    roomChannel.on("broadcast", { event: "room-state" }, ({ payload }) => {
      const received = payload as RoomState;
      commit({ ...mergeRoomState(received, stateRef.current), cards: publicCards(received.cards ?? []) }, false);
      setPendingRevealId((pending) => pending && received.cards?.some((card) => card.id === pending && card.faceUp) ? "" : pending);
      if (received.started) roomChannel.send({ type: "broadcast", event: "secret-request", payload: { target: playerId } });
    });
    roomChannel.on("broadcast", { event: "sync-request" }, () => {
      void roomChannel.send({ type: "broadcast", event: "room-state", payload: stateRef.current });
    });
    roomChannel.on("broadcast", { event: "player-joined" }, ({ payload }) => {
      const joined = payload as Player;
      const current = stateRef.current;
      if (current.hostId !== playerId) return;
      const normalized = uniquePlayerColors(current.players);
      const existing = normalized.find((item) => item.id === joined.id);
      const availableColor = colors.find((color) => !normalized.some((item) => item.color === color));
      const joiningPlayer = existing
        ? { ...existing, name: joined.name }
        : availableColor && normalized.length < colors.length
          ? { ...joined, color: availableColor }
          : null;
      if (!joiningPlayer) return;
      const players = existing
        ? normalized.map((item) => item.id === joined.id ? joiningPlayer : item)
        : [...normalized, joiningPlayer];
      commit({ ...current, players, hostId: current.hostId || joined.id });
    });
    roomChannel.on("broadcast", { event: "player-left" }, ({ payload }) => {
      const left = payload as { playerId: string };
      const next = removePlayer(stateRef.current, left.playerId);
      stateRef.current = next;
      setState(next);
      setLiftPreview((current) => current?.playerId === left.playerId ? null : current);
    });
    roomChannel.on("presence", { event: "leave" }, ({ key }) => {
      if (roomChannel.presenceState()[key]?.length) return;
      const next = removePlayer(stateRef.current, key);
      stateRef.current = next;
      setState(next);
      setLiftPreview((current) => current?.playerId === key ? null : current);
    });
    roomChannel.on("broadcast", { event: "card-lift" }, ({ payload }) => {
      const incoming = payload as LiftPreview;
      const card = stateRef.current.cards.find((item) => item.id === incoming.cardId);
      if (incoming.playerId === playerId || !card || !stateRef.current.players.some((player) => player.id === incoming.playerId)) return;
      const position = clampLiftPosition(incoming.x, incoming.y);
      setLiftPreview({ ...incoming, ...position });
      if (liftExpiryRef.current) window.clearTimeout(liftExpiryRef.current.id);
      const id = window.setTimeout(() => {
        setLiftPreview((current) => current?.playerId === incoming.playerId && current.cardId === incoming.cardId ? null : current);
        if (liftExpiryRef.current?.id === id) liftExpiryRef.current = undefined;
      }, 2000);
      liftExpiryRef.current = { id, playerId: incoming.playerId, cardId: incoming.cardId };
    });
    roomChannel.on("broadcast", { event: "card-lift-end" }, ({ payload }) => {
      const ended = payload as { playerId: string; cardId: string };
      if (liftExpiryRef.current?.playerId === ended.playerId && liftExpiryRef.current.cardId === ended.cardId) {
        window.clearTimeout(liftExpiryRef.current.id);
        liftExpiryRef.current = undefined;
      }
      setLiftPreview((current) => current?.playerId === ended.playerId && current.cardId === ended.cardId ? null : current);
    });
    roomChannel.on("broadcast", { event: "secret-request" }, ({ payload }) => {
      const target = (payload as { target: string }).target;
      const myCard = stateRef.current.cards.find((card) => card.owner === playerId);
      const number = myCard ? myNumbersRef.current[myCard.id] : undefined;
      if (target !== playerId && myCard && number !== undefined) void shareSecret(target, myCard.id, number);
    });
    roomChannel.on("broadcast", { event: "reveal-request" }, ({ payload }) => {
      const request = payload as { cardId?: string; resolutionIndex?: number };
      const current = stateRef.current;
      const card = current.phase === "resolving" && current.resolutionIndex === request.resolutionIndex
        ? current.cards[current.resolutionIndex]
        : undefined;
      const number = card ? myNumbersRef.current[card.id] : undefined;
      if (!card || card.id !== request.cardId || card.owner !== playerId || card.faceUp || number === undefined) return;
      const cards = revealCard(current.cards, card.id, number);
      const nextIndex = current.resolutionIndex + 1;
      const finished = nextIndex >= cards.length;
      const values = cards.slice(0, nextIndex).map((item) => item.number ?? Number.POSITIVE_INFINITY);
      const roundWon = finished ? values.every((value, index) => index === 0 ? value > 0 : value > values[index - 1]) : null;
      const next = { ...current, cards, resolutionIndex: nextIndex, phase: finished ? "finished" as const : "resolving" as const, roundWon };
      const safe = { ...next, cards: publicCards(next.cards) };
      stateRef.current = safe;
      setState(safe);
      void roomChannel.send({ type: "broadcast", event: "room-state", payload: safe });
    });
    roomChannel.on("broadcast", { event: "round-reset" }, ({ payload }) => {
      const nextRound = (payload as { round: number }).round;
      if (liftExpiryRef.current) window.clearTimeout(liftExpiryRef.current.id);
      liftExpiryRef.current = undefined;
      activeLiftRef.current = null;
      setLiftPreview(null);
      setNumbers({});
      commit({ ...stateRef.current, cards: [], topic: "", topicChoices: [], phase: "waiting", resolutionIndex: 0, roundWon: null, started: false, round: nextRound });
    });
    const roomStatus = new Promise<void>((resolve, reject) => roomChannel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setChannel(roomChannel); setConnected(true); setConnectionError("");
        void roomChannel.track({ playerId, name: cleanName });
        void roomChannel.send({ type: "broadcast", event: "sync-request", payload: { from: playerId } });
        resolve();
      }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        setConnected(false); setConnectionError("เชื่อมต่อห้องไม่สำเร็จ ลองเข้าห้องอีกครั้ง"); reject(new Error(status));
      }
    }));
    const privateStatus = new Promise<void>((resolve, reject) => ownSecretChannel.subscribe((status) => {
      if (status === "SUBSCRIBED") { setPrivateChannel(ownSecretChannel); resolve(); }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        setConnected(false); setConnectionError("เชื่อมต่อเลขลับไม่สำเร็จ ลองเข้าห้องอีกครั้ง"); reject(new Error(status));
      }
    }));
    try {
      await Promise.all([roomStatus, privateStatus]);
      const current = stateRef.current;
      if (create) {
        const players = uniquePlayerColors([...current.players, player].slice(0, 8));
        commit({ ...current, players, hostId: current.hostId || player.id });
      }
      await roomChannel.send({ type: "broadcast", event: "player-joined", payload: player });
    } catch { /* status callback supplies the user-facing connection error */ }
  };

  useEffect(() => () => {
    if (liftExpiryRef.current) window.clearTimeout(liftExpiryRef.current.id);
    for (const activeChannel of channelsRef.current) void supabase?.removeChannel(activeChannel);
  }, []);

  useEffect(() => {
    const announceDeparture = () => {
      const roomChannel = channelsRef.current[0];
      if (roomChannel && playerId) void roomChannel.send({ type: "broadcast", event: "player-left", payload: { playerId } });
    };
    window.addEventListener("pagehide", announceDeparture);
    return () => window.removeEventListener("pagehide", announceDeparture);
  }, [playerId]);

  const leaveRoom = async () => {
    const activeChannels = channelsRef.current;
    if (channel) await channel.send({ type: "broadcast", event: "player-left", payload: { playerId } });
    channelsRef.current = [];
    for (const activeChannel of activeChannels) await supabase?.removeChannel(activeChannel);
    setChannel(null);
    setPrivateChannel(null);
    setConnected(false);
    setNumbers({});
    activeLiftRef.current = null;
    setLiftPreview(null);
    stateRef.current = emptyRoom;
    setState(emptyRoom);
    setRoom("");
  };

  const myCard = state.cards.find((card) => card.owner === playerId);
  const mySecretNumber = myCard ? myNumbers[myCard.id] : undefined;
  const orderedCards = useMemo(() => state.cards, [state.cards]);
  const getLiftPosition = (clientX: number, clientY: number) => {
    const board = document.querySelector(".three-card-board") ?? document.querySelector(".table-view");
    const rect = board?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return { x: 0.5, y: 0.5 };
    return clampLiftPosition((clientX - rect.left) / rect.width, (clientY - rect.top) / rect.height);
  };
  const beginLift = (cardId: string, clientX: number, clientY: number) => {
    if (activeLiftRef.current?.cardId === cardId) return;
    const cardElement = [...document.querySelectorAll<HTMLElement>(".number-card")].find((element) => element.dataset.card === cardId);
    const cardRect = cardElement?.getBoundingClientRect();
    const grabOffset = cardRect ? { x: clientX - (cardRect.left + cardRect.width / 2), y: clientY - (cardRect.top + cardRect.height / 2) } : null;
    setLiftGrabOffset(grabOffset);
    const position = getLiftPosition(clientX, clientY);
    const next = { cardId, playerId, ...position };
    activeLiftRef.current = next;
    lastLiftBroadcastAt.current = performance.now();
    setLiftPreview(next);
    void channel?.send({ type: "broadcast", event: "card-lift", payload: next });
  };
  const endLift = () => {
    const active = activeLiftRef.current;
    if (!active) return;
    activeLiftRef.current = null;
    setLiftGrabOffset(null);
    setLiftPreview((current) => current?.playerId === playerId ? null : current);
    void channel?.send({ type: "broadcast", event: "card-lift-end", payload: { playerId, cardId: active.cardId } });
  };
  useEffect(() => {
    const updateLiftFromPointer = (event: PointerEvent) => {
      const active = activeLiftRef.current;
      if (!active) return;
      const next = { ...active, ...getLiftPosition(event.clientX, event.clientY) };
      activeLiftRef.current = next;
      setLiftPreview(next);
      const now = performance.now();
      if (now - lastLiftBroadcastAt.current >= 40) {
        lastLiftBroadcastAt.current = now;
        void channel?.send({ type: "broadcast", event: "card-lift", payload: next });
      }
    };
    window.addEventListener("pointermove", updateLiftFromPointer);
    return () => window.removeEventListener("pointermove", updateLiftFromPointer);
  }, [channel]);
  const startGame = async () => {
    const current = stateRef.current;
    if (!channel || !privateChannel || current.players.length < 2 || current.hostId !== playerId || (current.phase !== "waiting" && current.phase !== "finished")) return;
    endLift();
    setShowMyNumber(false);
    setNumbers({});
    const pool = Array.from({ length: 100 }, (_, index) => index + 1);
    for (let index = pool.length - 1; index > 0; index -= 1) {
      const target = Math.floor(Math.random() * (index + 1));
      [pool[index], pool[target]] = [pool[target], pool[index]];
    }
    const players = current.players;
    const cards: Card[] = players.map((player) => ({ id: shortId(), owner: player.id, faceUp: false }));
    const topicPool = [...topics];
    for (let index = topicPool.length - 1; index > 0; index -= 1) {
      const target = Math.floor(Math.random() * (index + 1));
      [topicPool[index], topicPool[target]] = [topicPool[target], topicPool[index]];
    }
    const numbers = pool.slice(0, players.length);
    const nextRound = current.phase === "finished" ? current.round + 1 : current.round;
    const ownIndex = players.findIndex((player) => player.id === playerId);
    if (ownIndex >= 0) setNumbers({ [cards[ownIndex].id]: numbers[ownIndex] });
    commit({ ...current, topic: "", topicChoices: topicPool.slice(0, 2), cards, phase: "choosing-topic", resolutionIndex: 0, roundWon: null, started: true, round: nextRound });
    await Promise.all(players.flatMap((player, index) => player.id === playerId ? [] : [shareSecret(player.id, cards[index].id, numbers[index])]));
  };
  const chooseTopic = (topic: string) => {
    const current = stateRef.current;
    if (current.hostId !== playerId || current.phase !== "choosing-topic" || !current.topicChoices.includes(topic)) return;
    commit({ ...current, topic, phase: "playing" });
  };
  const beginResolution = () => {
    const current = stateRef.current;
    if (current.hostId !== playerId || current.phase !== "playing" || current.cards.length !== current.players.length) return;
    endLift();
    commit({ ...current, phase: "resolving", resolutionIndex: 0, roundWon: null });
  };
  const revealNextCard = async () => {
    const current = stateRef.current;
    if (current.hostId !== playerId || current.phase !== "resolving" || pendingRevealId) return;
    const card = current.cards[current.resolutionIndex];
    if (!card || card.faceUp) return;
    if (card.owner === playerId) {
      const number = myNumbersRef.current[card.id];
      if (number === undefined) return;
      const cards = revealCard(current.cards, card.id, number);
      const nextIndex = current.resolutionIndex + 1;
      const finished = nextIndex >= cards.length;
      const values = cards.slice(0, nextIndex).map((item) => item.number ?? Number.POSITIVE_INFINITY);
      const roundWon = finished ? values.every((value, index) => index === 0 ? value > 0 : value > values[index - 1]) : null;
      commit({ ...current, cards, resolutionIndex: nextIndex, phase: finished ? "finished" : "resolving", roundWon });
      return;
    }
    setPendingRevealId(card.id);
    await channel?.send({ type: "broadcast", event: "reveal-request", payload: { cardId: card.id, resolutionIndex: current.resolutionIndex } });
    window.setTimeout(() => setPendingRevealId((id) => id === card.id ? "" : id), 3000);
  };
  const move = (cardId: string, targetId: string) => {
    if (stateRef.current.phase !== "playing") return;
    if (cardId === targetId) return;
    commit({ ...stateRef.current, cards: moveCard(stateRef.current.cards, cardId, targetId) });
  };
  const copyInvite = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}?room=${room}`); setNotice("คัดลอกลิงก์ห้องแล้ว"); }
    catch { setNotice(`ส่งรหัสห้อง ${room} ให้เพื่อนได้เลย`); }
    window.setTimeout(() => setNotice(""), 2500);
  };
  const onCardTarget = (targetId: string) => {
    const cardId = activeLiftRef.current?.cardId;
    if (cardId && targetId !== cardId && targetId !== lastDropTarget.current) {
      move(cardId, targetId);
      lastDropTarget.current = targetId;
    }
  };

  const onCardPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-card]") as HTMLElement | null;
    const targetId = target?.dataset.card;
    if (targetId) onCardTarget(targetId);
  };

  return <main className="page-shell">
    <header className="topbar"><a className="brand" href="#"><span className="brand-mark">ito</span><span>วงนี้มี <b>ITO</b></span></a><div className="top-actions"><button className="theme-button" onClick={toggleTheme} aria-label={theme === "dark" ? "เปลี่ยนเป็นธีมสว่าง" : "เปลี่ยนเป็นธีมมืด"}>{theme === "dark" ? "☼" : "☾"}<span>{theme === "dark" ? "สว่าง" : "มืด"}</span></button><button className="icon-button rules-button" onClick={() => setShowRules(!showRules)} aria-label="วิธีเล่น">?</button></div></header>
    {showRules && <aside className="rules-pop"><b>วิธีเล่น</b><p>เจ้าของห้องเลือกหนึ่งในสองโจทย์ ทุกคนใบ้เลขของตัวเองโดยห้ามบอกตัวเลข ค่าหรือจำนวน และห้ามเปิดไพ่ จากนั้นช่วยกันเรียงไพ่โดยเริ่มจากศูนย์ เมื่อพร้อม เจ้าของห้องเปิดเฉลยทีละใบตามลำดับ ไพ่ทุกใบต้องเรียงจากน้อยไปมากจึงชนะ</p><button onClick={() => setShowRules(false)}>เข้าใจแล้ว</button></aside>}
    {!connected ? <section className="lobby"><div className="lobby-copy"><div className="eyebrow"><span className="live-dot"/> PARTY GAME · เล่นพร้อมกัน</div><h1>วงนี้จะ<br/><em>เรียงถูกไหม?</em></h1><p>ใบ้เลขลับให้เพื่อน แล้วช่วยกันลากเรียงลำดับให้ถูก<br className="desktop-break"/> อย่าเผลอพูดเลขออกมาล่ะ 🍻</p><div className="feature-row"><span>🤝 ร่วมมือกัน</span><span>📱 มือถือคนละเครื่อง</span><span>🎴 เลข 1–100</span></div></div>
    <div className="join-card"><div className="join-card-top"><span className="card-stamp">ITO<br/>CLUB</span><span className="tiny-label">เริ่มวงใหม่ได้เลย</span></div><label htmlFor="player-name">ชื่อเล่นของคุณ</label><input id="player-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="เช่น มะลิ" maxLength={18} onKeyDown={(event) => event.key === "Enter" && enterRoom(true)}/><label htmlFor="room-code">รหัสห้อง <span>(ถ้ามีคนสร้างไว้แล้ว)</span></label><input id="room-code" className="room-input" value={room} onChange={(event) => setRoom(event.target.value.toUpperCase())} placeholder="เช่น A7K9Q2" maxLength={6} onKeyDown={(event) => event.key === "Enter" && enterRoom(false)}/><button className="primary-button" onClick={() => enterRoom(!room.trim())}>{room ? "เข้าห้องเลย" : "สร้างห้องใหม่"}<span>→</span></button>{(notice || connectionError) && <div className="notice">{connectionError || notice}</div>}<div className="join-foot"><span className="avatar-stack"><i>น</i><i>ม</i><i>ต</i></span> เล่นได้ 2–8 คน <span className="divider">·</span> ไม่ต้องสมัคร</div>{!room.trim() && <div className="open-rooms"><div className="open-rooms-heading"><b>ห้องที่เปิดอยู่</b><span>{openRooms.length} ห้อง</span></div>{openRooms.length ? <div className="open-room-list">{openRooms.map((openRoom) => <button className="open-room-button" key={openRoom.code} disabled={!name.trim()} onClick={() => void enterRoom(false, openRoom.code)}><span><strong>{openRoom.code}</strong><small>เจ้าของห้อง {openRoom.hostName}</small></span><span className="open-room-count">{openRoom.playerCount} คน <b>เข้าร่วม →</b></span></button>)}</div> : <p className={`open-rooms-empty ${roomListError ? "has-error" : ""}`}>{roomListError || "ยังไม่มีห้องที่กำลังรอเพื่อนอยู่"}</p>}</div>}</div><div className="hero-doodle doodle-one">✳</div><div className="hero-doodle doodle-two">〰</div></section> : <section className="table-view">
    <div className="table-heading"><div><div className="eyebrow"><span className="live-dot"/> ห้องออนไลน์ · เรียลไทม์</div><div className="room-code-display"><small>รหัสห้อง</small><strong>{room}</strong><button className="share-button" onClick={copyInvite}>คัดลอกลิงก์ชวนเพื่อน ↗</button></div></div><button className="share-button leave-button" onClick={leaveRoom}>ออกจากห้อง</button></div>
    {!state.started ? <div className="waiting-panel"><div className="waiting-art"><span>?</span><span>?</span><span>?</span></div><h2>ชวนเพื่อนเข้าวงกัน!</h2><p>ส่งรหัสห้องให้ทุกคน แล้วเริ่มเกมเมื่อพร้อม</p><div className="prompt-members waiting-members" aria-label="สมาชิกที่เข้าห้องแล้ว">{state.players.map((player) => <div className={`prompt-member ${player.id === playerId ? "is-self" : ""}`} key={player.id}><span className="prompt-member-dot" style={{ background: player.color }}>{player.name.slice(0, 1)}</span><span>{player.name}</span></div>)}</div><button className="primary-button start-button" onClick={startGame} disabled={state.players.length < 2 || !privateChannel || state.hostId !== playerId}>เริ่มแจกเลข <span>→</span></button>{state.players.length < 2 ? <small>ต้องมีผู้เล่นอย่างน้อย 2 คน</small> : state.hostId !== playerId ? <small>รอเจ้าของห้องเริ่มเกม</small> : null}</div> : <>
      <div className="prompt-members" aria-label="สมาชิกในห้อง">{state.players.map((player) => <div className={`prompt-member ${player.id === playerId ? "is-self" : ""}`} key={player.id}><span className="prompt-member-dot" style={{ background: player.color }}>{player.name.slice(0, 1)}</span><span>{player.name}</span></div>)}</div>
      {state.phase === "choosing-topic" ? <section className="topic-choice-panel"><div className="round-kicker">รอบที่ {state.round} · เลือกโจทย์</div><h2>จะเรียงไพ่ตามหัวข้อไหน?</h2><p>{state.hostId === playerId ? "เลือกหนึ่งข้อให้ทุกคนในวง" : "รอเจ้าของห้องเลือกโจทย์"}</p><div className="topic-choice-grid">{state.topicChoices.map((topic) => <button key={topic} className="topic-choice-button" disabled={state.hostId !== playerId} onClick={() => chooseTopic(topic)}>{topic}<span>เลือกโจทย์ →</span></button>)}</div></section> : <>
        <div className="topic-banner"><div><small>โจทย์รอบที่ {state.round}</small><h2>{state.topic}</h2></div><span className="topic-ornament">✳</span></div>
        <div className="play-area"><div className="play-hint"><span>{state.phase === "playing" ? "คุยใบ้ได้ แต่อย่าบอกเลขหรือจำนวน และอย่าเปิดไพ่" : state.phase === "resolving" ? `เฉลยทีละใบ · ใบที่ ${Math.min(state.resolutionIndex + 1, state.cards.length)} จาก ${state.cards.length}` : state.roundWon ? "เรียงถูกครบทุกใบ!" : "มีเลขอย่างน้อยหนึ่งใบเรียงผิด"}</span></div>
          <div className="order-scale" aria-label="เรียงจากเลข 0 ทางซ้ายไปเลข 100 ทางขวา"><span>0</span><div className="order-scale-track"><i/></div><span>100</span></div>
          <div className={`card-row ${liftRendererReady ? "three-ready" : ""}`}>{orderedCards.map((card, index) => { const owner = state.players.find((player) => player.id === card.owner); const mine = card.owner === playerId; const ownNumber = myNumbers[card.id]; const draggable = state.phase === "playing"; return <button key={card.id} className={`number-card ${mine ? "my-card" : ""} ${draggable ? "is-draggable" : ""}`} data-card={card.id} aria-label={mine ? `การ์ดของคุณ${ownNumber === undefined ? "" : ` เลข ${ownNumber}`}` : `การ์ดของ ${owner?.name ?? "ผู้เล่น"}`} onPointerDown={draggable ? (event) => { lastDropTarget.current = ""; beginLift(card.id, event.clientX, event.clientY); event.currentTarget.setPointerCapture(event.pointerId); } : undefined} onPointerMove={draggable ? onCardPointerMove : undefined} onPointerUp={draggable ? () => { endLift(); lastDropTarget.current = ""; } : undefined} onPointerCancel={draggable ? () => { endLift(); lastDropTarget.current = ""; } : undefined}><span className="card-index">{String(index + 1).padStart(2, "0")}</span><span className={`card-owner ${card.faceUp ? "revealed-number" : ""}`} style={{ "--owner-color": owner?.color ?? "#77776d", color: owner?.color ?? "#77776d" } as React.CSSProperties}><span className="owner-avatar" aria-hidden="true">{owner?.name.slice(0, 1) ?? "?"}</span>{card.faceUp ? card.number : owner?.name ?? "ผู้เล่น"}</span></button>; })}</div>
        </div>
        <div className="game-actions"><button className={`my-number-button ${showMyNumber ? "is-showing" : ""}`} onClick={() => setShowMyNumber((visible) => !visible)} disabled={mySecretNumber === undefined || state.phase === "finished"} aria-expanded={showMyNumber}>{mySecretNumber === undefined ? "กำลังรับเลข…" : showMyNumber ? `เลขของคุณ: ${mySecretNumber}` : "ดูเลขของฉัน"}</button>
          {state.phase === "playing" && <button className="reveal-button" onClick={beginResolution} disabled={state.hostId !== playerId}>{state.hostId === playerId ? "จัดเสร็จ · เริ่มเฉลย" : "กำลังจัดลำดับไพ่"}</button>}
          {state.phase === "resolving" && <button className="reveal-button" onClick={() => void revealNextCard()} disabled={state.hostId !== playerId || !!pendingRevealId}>{pendingRevealId ? "กำลังเปิดไพ่…" : state.hostId === playerId ? "เปิดใบถัดไป" : "รอเจ้าของห้องเปิดใบถัดไป"}</button>}
          {state.phase === "finished" && state.hostId === playerId && <button className="reset-button" onClick={() => void startGame()}>เริ่มรอบถัดไป ↻</button>}
        </div>
        <p className="bottom-note">{state.phase === "playing" ? "คุยและเปลี่ยนตำแหน่งไพ่ได้จนกว่าจะเริ่มเฉลย · เลขลับเห็นได้เฉพาะเจ้าของ" : state.phase === "finished" ? (state.roundWon ? "ทุกใบเรียงจากน้อยไปมาก · ผ่านรอบนี้" : "ลำดับไม่ถูกต้อง · ลองรอบใหม่ได้เลย") : "เลขจะเปิดตามลำดับจากศูนย์ โดยเจ้าของการ์ดเป็นผู้เปิด"}</p>
        <ThreeCardBoard cards={orderedCards.map((card) => { const owner = state.players.find((player) => player.id === card.owner); return { ...card, label: card.faceUp ? String(card.number ?? "") : owner?.name ?? "ผู้เล่น", color: owner?.color ?? "#77776d", mine: card.owner === playerId }; })} lift={state.phase === "playing" ? liftPreview : null} grabOffset={liftGrabOffset} surfaceColor={theme === "dark" ? "#22251f" : "#fffdf8"} onRendererReady={onLiftRendererReady}/>
      </>}
    </>}
    {notice && <div className="toast">{notice}</div>}</section>}
    <footer className="footer"><span>Made for the nights that run a little too long.</span><span>เล่นดี ๆ อย่าเพิ่งเปิดไพ่ 🍺</span></footer>
  </main>;
}
