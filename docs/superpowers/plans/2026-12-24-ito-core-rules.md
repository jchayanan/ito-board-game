# ITO Core Rules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the selected core ITO rules in the online game using only translated prompts published by Arclight Games: choose a category, arrange cards from Zero, then resolve the row one card at a time.

**Architecture:** Keep the existing Supabase room channel and private per-player number channels. Extend the shared room state with a round phase, topic choices, resolution progress, and result; only the host can change phase or request the next reveal, while each card owner still reveals their own secret number.

**Tech Stack:** Next.js 15, React 19, TypeScript, Supabase Realtime, existing CSS and Three.js card renderer.

**Spec:** `docs/superpowers/specs/2026-12-24-ito-core-rules-design.md`

## Global Constraints

- Keep one secret number per player in every round.
- Use only the 32 prompts published by Arclight Games as selected prompts for ito Rainbow; translate them into Thai without adding prompt text.
- Keep secret numbers private until their cards are revealed during resolution.
- Exclude Challenge and Extreme modes and do not recreate the physical 50-card category deck.
- The host controls topic selection, round start, and sequential resolution.

## Review Focus

- A non-host cannot select the topic or advance resolution; validate all handlers before changing shared state.
- A secret number remains private before its exact card is requested; retain existing per-player private channels.
- Repeated or delayed reveal messages cannot advance the resolution more than once per card; ignore already revealed cards.
- A departing player or a reset cannot leave the room stuck on an obsolete resolution index; clear round progress with the round state.
- Rooms with two through eight players preserve one card per player, including the host; verify the allocation path in the build and inspect the state transitions.

---

### Task 1: Define the shared core-rule round state

**Files:**
- Modify: `src/lib/room.ts`
- Modify: `src/app/page.tsx`

**Interfaces:**
- `RoomState` gains `phase: "waiting" | "choosing-topic" | "playing" | "resolving" | "finished"`, `topicChoices: string[]`, `resolutionIndex: number`, and `roundWon: boolean | null`.
- `started` remains for existing lobby rendering and is false only in `waiting`.
- `src/lib/topics.ts` exports only Thai translations of those officially published prompts.

- [ ] Replace the current authored topic set with the 32 officially published prompts translated to Thai; record the Arclight source in a code comment.
- [ ] Add the new fields to `RoomState` and initialize them in `emptyRoom`.
- [ ] Update reset and player departure state paths so round progress is reset consistently.
- [ ] Run `./node_modules/.bin/next build` and confirm the new shape is used consistently.

### Task 2: Implement shared topic selection and sequential reveal

**Files:**
- Modify: `src/app/page.tsx`

**Interfaces:**
- `startGame()` deals one number to each player, selects two distinct topics from `topics`, and moves the room to `choosing-topic`.
- `chooseTopic(topic: string)` is host-only and moves to `playing` only when `topic` belongs to `topicChoices`.
- `beginResolution()` is host-only and moves from `playing` to `resolving` with index `0`.
- `revealNextCard()` requests the owner of the card at `resolutionIndex` to reveal it. The owner updates the shared state once, increments progress, and marks the completed round successful only when all revealed values are strictly ascending from the implicit Zero anchor.
- [ ] Replace the all-at-once reveal flow with host-controlled targeted reveal requests.
- [ ] Ignore invalid topic selections, invalid phase transitions, and duplicate reveal requests.
- [ ] Add a next-round action that clears private numbers and starts a fresh one-card-per-player round.
- [ ] Run `./node_modules/.bin/next build` and confirm the multiplayer state transitions type-check.

### Task 3: Show the official core flow in the game UI

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/styles.css`
- Modify: `src/components/ThreeCardBoard.tsx` only if needed to layer the Zero marker clearly with the canvas.

**Interfaces:**
- Show two topic choices during `choosing-topic`, with selection available only to the host.
- Show a Zero marker before the first card and label the order as low-to-high.
- During `playing`, explain that hints can change and that players must not say numbers, values, or quantities or reveal cards.
- During `resolving`, show the next-card action to the host and display each revealed number in sequence.
- During `finished`, show correct/incorrect result and the host's next-round action.
- [ ] Replace the current all-at-once reveal button with phase-specific controls and guidance.
- [ ] Update the help panel to match the approved core rules.
- [ ] Check desktop and narrow-screen layout via the existing styles and run `./node_modules/.bin/next build`.

### Task 4: Final verification

**Files:**
- No additional files.

- [ ] Run `git diff --check`.
- [ ] Run `./node_modules/.bin/next build`.
- [ ] Review the final diff against every requirement in the approved design and report that live multi-device play was or was not exercised.
