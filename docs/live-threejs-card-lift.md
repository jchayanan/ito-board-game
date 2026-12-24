# Live Three.js card lift

## Goal

When a player lifts and drags a card, everyone in the room sees a face-down 3D card follow that player's pointer in real time. Existing cards remain the source for the final ordering.

## Interaction

- Pointer down starts a lift immediately; pointer movement updates the local preview without waiting for the network.
- The room receives the lifted card, its owner, and normalized coordinates within the shared play area. The card stays face down for every viewer, including the owner.
- Pointer up or cancel ends the lift. A valid drop updates the ordered cards through the existing room state flow; an invalid drop simply returns the preview to its card.
- A new lift replaces any stale lift. A short expiry clears previews if a release event is lost.

## Implementation

- Add Three.js and render one transparent overlay canvas per game view, with a lightweight card mesh and a locally drawn back texture.
- Use Supabase Broadcast for lift start, throttled pointer updates, and lift end. Send only card/player IDs and normalized coordinates; never send a hidden number.
- Keep current DOM cards for controls, accessibility, and final ordering. Three.js renders only the transient floating preview.
- Disable or avoid WebGL rendering where unsupported while preserving the existing drag and ordering behavior.

## Verification

- Unit test lift state validation and cleanup behavior.
- Run the project test suite and production build.
- Verify two clients receive start, movement, and release events with the card face hidden.
