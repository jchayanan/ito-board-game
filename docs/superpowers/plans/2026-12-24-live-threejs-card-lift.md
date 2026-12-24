# Live Three.js Card Lift Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a face-down Three.js card following a player's drag on every connected device in real time.

**Architecture:** Keep the existing DOM cards as accessible controls and ordering state. A dynamically loaded client-only Three.js overlay renders one transient card; Supabase Broadcast distributes the card/player IDs and normalized pointer coordinates, while start/end events and a timeout clear the preview.

**Tech Stack:** Next.js client component, React, Three.js, Supabase Realtime Broadcast, Node test runner.

**Spec:** `docs/live-threejs-card-lift.md`

## Global Constraints

- Never include a hidden card number in lift events or the Three.js texture.
- Position coordinates are normalized to the table view and clamped to 0–1.
- Keep the current DOM card interactions and ordering behavior.
- Dynamically load the WebGL overlay; if WebGL is unavailable, ordering must still work.

## Review Focus

- Invalid or out-of-range network coordinates: clamp before rendering; test boundary values.
- Lost release events: expire an active preview; verify cleanup timer behavior.
- Rapid pointer movement: throttle network broadcasts while keeping local preview responsive.
- WebGL unavailable: catch renderer initialization errors and leave current game controls usable.
- Small/mobile viewports: use normalized table coordinates and resize the renderer with its host.

---

### Task 1: Lift payload model and validation

**Files:**
- Modify: `src/lib/room.ts`
- Test: `src/lib/room.test.ts`

**Interfaces:**
- Produce `LiftPreview = { cardId: string; playerId: string; x: number; y: number }`.
- Produce `clampLiftPosition(x: number, y: number): { x: number; y: number }`.

- [x] Add a test that negative coordinates clamp to 0 and values above 1 clamp to 1.
- [x] Run `CI=true pnpm test` and confirm the new import is missing.
- [x] Implement the type and clamp helper.
- [x] Run `CI=true pnpm test` and confirm all tests pass.

### Task 2: Three.js overlay

**Files:**
- Create: `src/components/ThreeLiftOverlay.tsx`
- Modify: `package.json`, `pnpm-lock.yaml`

**Interfaces:**
- Consume `LiftPreview | null` and `playerName: string` props.
- Render a face-down card in a transparent canvas, position it using normalized host coordinates, and resize with `ResizeObserver`.
- Load Three.js dynamically from the page with SSR disabled.

- [x] Install a pinned `three` dependency and matching types if needed.
- [x] Create a face-down card mesh and local canvas texture without any secret number.
- [x] Catch renderer setup failure and release geometry, material, texture, renderer, and animation frame on cleanup.
- [x] Run `CI=true pnpm build` and verify the client-only component compiles.

### Task 3: Realtime lift lifecycle

**Files:**
- Modify: `src/app/page.tsx`, `src/app/styles.css`

**Interfaces:**
- Broadcast `card-lift` with `LiftPreview` at most once per 40 ms during movement.
- Broadcast `card-lift-end` with `{ playerId, cardId }` on drop/cancel.
- Start local preview immediately and render the latest preview through the Three.js overlay.

- [x] Add listeners that ignore self echoes, validate and clamp incoming coordinates, and clear the preview on end.
- [x] Add a 2-second expiry so a lost end message cannot leave a card suspended.
- [x] Start preview on pointer down, update local position on pointer move, and end on pointer up/cancel or drag end.
- [x] Keep ordering updates routed through the existing `move` and room-state broadcasts.
- [x] Dim the source DOM card while its Three.js preview is active; keep the preview card face down.
- [x] Run the project tests and build.

### Task 4: Final verification

**Files:**
- Verify: `src/components/ThreeLiftOverlay.tsx`, `src/app/page.tsx`, `src/app/styles.css`

- [x] Run `CI=true pnpm test`, `CI=true pnpm build`, and `git diff --check`.
- [x] Confirm by code inspection that lift payloads contain no card number and mouse/touch paths send a lift end.

## Verification Note

Two independent browser storage sessions joined the same room and started a round. A physical pointer hold/drag across clients was not exercised through browser automation in this environment.
