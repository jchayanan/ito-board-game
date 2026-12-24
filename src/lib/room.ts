export type Card = { id: string; owner: string; faceUp: boolean; number?: number };
export type Player = { id: string; name: string; color: string };
export type RoomState = {
  players: Player[];
  cards: Card[];
  topic: string;
  topicChoices: string[];
  phase: "waiting" | "choosing-topic" | "playing" | "resolving" | "finished";
  resolutionIndex: number;
  roundWon: boolean | null;
  started: boolean;
  round: number;
  hostId: string;
};
export type LiftPreview = { cardId: string; playerId: string; x: number; y: number };

export function clampLiftPosition(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0)),
    y: Math.max(0, Math.min(1, Number.isFinite(y) ? y : 0)),
  };
}

export function createId(randomUUID: (() => string) | null = globalThis.crypto?.randomUUID ? () => globalThis.crypto.randomUUID() : null): string {
  const uuid = randomUUID?.();
  if (uuid) return uuid.replaceAll("-", "").slice(0, 12).toUpperCase();
  return Array.from({ length: 12 }, () => Math.floor(Math.random() * 36).toString(36)).join("").toUpperCase();
}

export function publicCards(cards: Card[]): Card[] {
  return cards.map(({ number, ...card }) => card.faceUp && number !== undefined ? { ...card, number } : card);
}

export function moveCard(cards: Card[], cardId: string, targetId: string): Card[] {
  const from = cards.findIndex((card) => card.id === cardId);
  const to = cards.findIndex((card) => card.id === targetId);
  if (from < 0 || to < 0 || from === to) return cards;
  const next = [...cards];
  const [card] = next.splice(from, 1);
  next.splice(to, 0, card);
  return next;
}

export function revealCard(cards: Card[], cardId: string, number: number): Card[] {
  return cards.map((card) => card.id === cardId ? { ...card, faceUp: true, number } : card);
}

export function removePlayer(room: RoomState, playerId: string): RoomState {
  const players = room.players.filter((player) => player.id !== playerId);
  const cards = room.cards.filter((card) => card.owner !== playerId);
  const resolutionIndex = Math.min(room.resolutionIndex, cards.filter((card) => card.faceUp).length);
  return {
    ...room,
    players,
    cards,
    resolutionIndex,
    ...(room.phase === "resolving" && resolutionIndex >= cards.length ? { phase: "finished" as const, roundWon: false } : {}),
    hostId: room.hostId === playerId ? players[0]?.id ?? "" : room.hostId,
  };
}

export function mergeRoomState(snapshot: RoomState, local: RoomState): RoomState {
  const players = [...snapshot.players];
  const known = new Set(players.map((player) => player.id));
  for (const player of local.players) {
    if (!known.has(player.id)) players.push(player);
  }
  return { ...local, ...snapshot, hostId: snapshot.hostId || local.hostId, players };
}
