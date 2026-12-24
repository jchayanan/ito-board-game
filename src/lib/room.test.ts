import assert from "node:assert/strict";
import test from "node:test";
import { clampLiftPosition, createId, mergeRoomState, moveCard, publicCards, removePlayer, revealCard, type RoomState } from "./room.ts";

test("id creation works when randomUUID is unavailable on a browser", () => {
  const id = createId(null);
  assert.match(id, /^[A-Z0-9]{12}$/);
});

test("public cards omit hidden numbers", () => {
  assert.deepEqual(publicCards([
    { id: "a", owner: "p1", faceUp: false, number: 41 },
    { id: "b", owner: "p2", faceUp: false, number: 87 },
  ]), [
    { id: "a", owner: "p1", faceUp: false },
    { id: "b", owner: "p2", faceUp: false },
  ]);
});

test("moving a card places it at the target position", () => {
  const cards = ["a", "b", "c", "d"].map((id) => ({ id, owner: id, faceUp: false }));
  assert.deepEqual(moveCard(cards, "a", "c").map((card) => card.id), ["b", "c", "a", "d"]);
});

test("reveal publishes only the selected card number", () => {
  const cards = [{ id: "a", owner: "p1", faceUp: false }, { id: "b", owner: "p2", faceUp: false }];
  assert.deepEqual(revealCard(cards, "a", 41), [
    { id: "a", owner: "p1", faceUp: true, number: 41 },
    { id: "b", owner: "p2", faceUp: false },
  ]);
});

test("a room snapshot merges players who joined during a sync race in snapshot order", () => {
  const snapshot: RoomState = { players: [{ id: "host", name: "Mali", color: "red" }], cards: [], topic: "topic", started: false, round: 1, hostId: "host" };
  const local: RoomState = { ...snapshot, players: [{ id: "guest", name: "Nok", color: "blue" }], hostId: "" };
  assert.deepEqual(mergeRoomState(snapshot, local).players.map((player) => player.id), ["host", "guest"]);
  assert.equal(mergeRoomState(snapshot, local).hostId, "host");
});

test("removing a player also removes their card and transfers host to a remaining player", () => {
  const room: RoomState = {
    players: [{ id: "host", name: "Mali", color: "red" }, { id: "guest", name: "Nok", color: "blue" }],
    cards: [{ id: "a", owner: "host", faceUp: false }, { id: "b", owner: "guest", faceUp: false }],
    topic: "topic", started: true, round: 1, hostId: "host",
  };
  assert.deepEqual(removePlayer(room, "host"), {
    ...room,
    players: [{ id: "guest", name: "Nok", color: "blue" }],
    cards: [{ id: "b", owner: "guest", faceUp: false }],
    hostId: "guest",
  });
});

test("lift positions stay within the normalized play area", () => {
  assert.deepEqual(clampLiftPosition(-0.2, 1.3), { x: 0, y: 1 });
  assert.deepEqual(clampLiftPosition(0.4, 0.7), { x: 0.4, y: 0.7 });
});
