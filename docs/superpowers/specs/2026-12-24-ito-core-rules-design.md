# ITO Core Rules Design

## Intent

Bring the online round flow in line with the core gameplay described in the linked ITO Rule Book while keeping the one-number-per-player format and using only officially published ITO prompts.

## Scope

- Deal one private number from 1 to 100 to each player.
- Present two translated prompts from Arclight Games' officially published list of adopted ITO Rainbow prompts and let the room choose one before hints and card placement.
- Show a Zero marker as the leftmost anchor; cards are ordered from lower values near Zero to higher values on the right.
- Let players discuss hints and rearrange cards until the group is ready to resolve. The UI reminds players not to state numbers, values, or quantities and not to show their cards.
- Let the host start resolution and reveal one card at a time from left to right.
- At the end, show whether the full order was correct and offer a fresh one-card round.
- Update the help panel and in-game guidance to describe these rules.

## Out of scope

- Challenge and Extreme modes, including multiple cards per player.
- Recreating the physical deck's complete category deck, whose full text is not published in the linked rule sheet or on the official product pages. Use only prompts that Arclight Games itself has published.
- Enforcing spoken-hint rules in the room.

## Approaches

- **Core rules only (selected):** Add the Zero anchor, topic choice, and sequential resolution while keeping one number per player. This follows the user's selected scope and the current app's card model.
- **Full modes:** Also add Challenge and Extreme progression with multiple cards per player. This is out of scope per the user's choice.

## Constraints and calls

- Secret numbers remain private until their owner reveals them during resolution.
- The host controls category choice, starting a round, and advancing resolution so clients cannot race the shared phase.
- If a revealed card breaks ascending order, resolution continues through the row so everyone sees the complete result; the round is then marked unsuccessful.
- Prompt text will be translated from the 32 prompts published by Arclight Games as selected prompts for ito Rainbow; no new prompt text will be authored.
- Since the supplied PDF does not list its category-card text, candidate choices come from the existing `topics` list.
