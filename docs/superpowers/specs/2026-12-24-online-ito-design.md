# Online ITO and theme design

## Intent
Let friends play the hidden-number ordering game from separate phones in one Supabase Realtime room, and let each device choose a saved light or dark theme.

## Goals
- A room code and invite link let another device join the same live room.
- Player arrivals, round start, shared card order, reveal, and next round stay synchronized.
- The shared board payload contains no hidden numbers. A player's number travels on a player-specific Realtime topic and appears on the shared board only after reveal.
- Touch users can reorder cards; desktop drag and drop remains available.
- Theme choice is saved on each device and defaults to the OS preference.

## Non-goals and constraints
- No sign-up, durable room history, chat, moderation, or server-hosted game archive.
- Realtime Broadcast is the room transport. Player-specific topics reduce accidental disclosure but are not an authorization boundary without Supabase Auth and Realtime RLS. This is a casual-play MVP, not cheat-proof against a technically curious room member.
- Supabase URL and publishable/anon key remain public client configuration; service-role credentials are not used.

## Approaches
- Keep the existing single room broadcast payload: smallest change, but exposes every hidden number to every device. Rejected.
- Use a database-backed game with anonymous auth and RLS: strongest authorization and durable state, but requires schema, auth, and room lifecycle setup beyond the current no-account MVP.
- Keep Realtime Broadcast and split public board state from per-player number topics: supports the existing product flow without signup and removes numbers from routine shared state. Selected for this MVP; server-enforced secrecy remains a future upgrade.

## Design
The room channel carries a versioned public room state, player join events, and reveal requests/results. Each player also subscribes to a topic derived from the room code and their persistent device id; the starter publishes each number only to that topic. Reveal makes each owner publish their own number to the room channel. Incoming snapshots are normalized and applied through a single state path. A reconnect asks the room for a fresh snapshot. A theme button toggles light/dark, persists the choice, and uses `prefers-color-scheme` before a saved choice exists.

## Acceptance
Two isolated browser sessions can create/join one room, see both players, start a round, see the same topic and order, see only their own number in the normal UI/state broadcast, reorder on one session and see it on the other, reveal both numbers, and reset together. Light and dark themes render legibly and persist after refresh.
