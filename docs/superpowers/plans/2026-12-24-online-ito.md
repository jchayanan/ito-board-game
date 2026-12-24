# Online ITO and theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make one ITO round playable across two devices and add a persistent dark theme.

**Architecture:** Use Supabase Realtime for public room snapshots and actions, with a separate per-player topic for hidden numbers. Keep the existing Next.js client app and store theme preference per device.

**Tech Stack:** Next.js 15, React 19, TypeScript, Supabase JS Realtime.

**Spec:** `docs/superpowers/specs/2026-12-24-online-ito-design.md`

## Global Constraints
- Never include hidden numbers in public room snapshots.
- Keep the no-signup join flow and public environment variables limited to Supabase URL and publishable/anon key.
- Persist theme choice locally; honor OS preference until a user chooses.

## Review Focus
- A late join or reconnect must receive the current room state.
- Two simultaneous joins must not drop either player.
- A reveal request must result in every client's own number being revealed.
- Touch dragging must not trigger page scrolling or repeated moves from one touch.
- Missing/failed Realtime configuration must show a useful error and must not claim an online room.

### Task 1: Theme preference and visual tokens

**Files:** `src/app/page.tsx`, `src/app/styles.css`
- [x] Add light/dark/system startup handling and a visible theme toggle; persist explicit choice.
- [x] Add dark token values and adapt room, card, inputs, and overlays.
- [x] Verify startup preference, explicit switching, and refresh persistence in browser.

### Task 2: Room transport and hidden cards

**Files:** `src/app/page.tsx`, `src/lib/room.ts`
- [x] Define public state types and pure reducers for player upsert, card move, and reveal result.
- [x] Keep card numbers in per-device local state and send them on a player-specific Realtime topic.
- [x] Add snapshot requests/responses, player join events, round start, reveal, and reset events.
- [x] Add subscription/error/timeout states and clean up both channels on exit/unmount.

### Task 3: Two-session verification

**Files:** `src/app/page.tsx`, `src/app/styles.css`
- [x] Run the local app with the configured Supabase project.
- [x] Verify two isolated browser sessions join the same room and synchronize a round, a touch move, a reveal, and reset.
- [x] Verify public room snapshots do not contain card numbers before reveal.
- [x] Fix regressions and rerun the production build.

**Manual device handoff:** LAN server responds at `http://192.168.1.103:3001`; physical phone interaction still needs a person on the same Wi-Fi.
