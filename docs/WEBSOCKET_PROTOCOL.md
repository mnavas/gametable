# GameTable — Realtime WebSocket Protocol (draft)

Live table state syncs over WebSocket. The **server is authoritative and the
permission gate**: it validates every inbound message and fans out to each
connection only what that role may see. Hidden tokens, hidden fog, and private
rolls are filtered *per connection* — a player's socket never receives them.

## Connections

| Endpoint | Auth | Trust |
|---|---|---|
| `GET /ws/dm?campaign_id=<uuid>&token=<jwt>` | DM JWT (query param) | full |
| `GET /ws/player?share_token=<token>` | Share token | public events only |
| `GET /ws/screen?secret=<secret>` | The screen's own secret | public events only; may only send `screen_rect` |

Close codes: `4401` bad JWT · `4403` not the owner · `4404` bad share link ·
`4410` expired link · `4423` the house hasn't opened the table (tavern mode).

A socket refused before it opens reaches a browser as a failed handshake, without its code. Clients ask
`GET /play/state` (404, 410 or 423) or `GET /screens/state` to learn why.

All messages are JSON objects with a `type` field.

## Client → Server

| type | Sender | Payload | Notes |
|---|---|---|---|
| `ping` | DM, player | `{x, y, lead?}` | a marker on the map; `lead` (DM only) moves every player's view there. At most one per 0.35 s per connection; bad coordinates are dropped |
| `token_move` | DM, player | `{token_id, x, y}` | player may move only `owner_seat_id == self` and not `locked` |
| `token_create` | DM | `{map_id, creature_id?, x, y, ...}` | DM only |
| `token_update` | DM | `{token_id, ...props}` | size/rotation/label/hidden/locked |
| `token_delete` | DM | `{token_id}` | DM only |
| `fog_update` | DM | `{map_id, op, shape}` | op = `reveal` \| `hide`; DM only |
| `active_map` | DM | `{map_id}` | switch the scene players see |
| `active_image` | DM | `{image_id\|null}` | push/clear a gallery handout |
| `player_roll` | player | `{formula, visibility}` | visibility = `public` \| `private` |
| `presence` | DM, player | `{name, color}` | join/update seat presence |

Any message a role isn't allowed to send is rejected (and ignored), never applied.

## Server → Client

| type | Sent to | Payload |
|---|---|---|
| `state` | on connect | full current snapshot (role-filtered: DM gets `MapDM`+all tokens+all cards; player gets `MapPublic`+visible tokens+the cards they may see) |
| `tokens` | players, TVs | `{tokens: [...]}`: every token they may see now, after any change to tokens, fog or map. Players don't get `token_move`, `token_upsert` or `token_delete`, which would tell them something moved in the dark |
| `map_update` | all | `{map_id, map: {grid fields}}` |
| `screen` | one TV | `{screen: {name, settings, view}}`; `view.mode` = `fit` \| `area` \| `inch` |
| `screen_off` | one TV | the DM took the table off it |
| `screens` | DM | `{screens: [...]}`: the TVs, which are on, and what part of the map each shows |
| `ping` | all (sender too) | `{x, y, name, color, is_dm, lead}`; `lead` is true only when the DM sent it |
| `combat` | DM / players | DM: `{combat: {round, turn, entries: [{id, token_id, name, init, bonus, hidden, owner_seat_id, gone}]}}`; players: `{combat: {round, entries: [{id, name, init, token_id, owner_seat_id}], current_id, hidden_turn}}`, with hidden entries and entries for hidden tokens left out. `current_id` is null and `hidden_turn` true while one of those acts. `combat: null` = no fight. Also in the `state` snapshot. |
| `token_move` | DM | `{token_id, x, y}` |
| `token_upsert` | DM | role-filtered token (`TokenDM` vs `TokenPublic`); hidden tokens → DM only. `TokenPublic` carries `conditions` always, but `hp`/`hp_max` only for tokens with an `owner_seat_id` (a monster's are null) |
| `token_delete` | DM | `{token_id}` |
| `fog` | all | DM gets full shapes; players get only the **revealed** regions |
| `active_map` | all | `{map_id}` |
| `active_image` | all | `{image_id\|null}` |
| `dice_roll` | all* | `{roll: DiceRollOut}` — *private rolls go to DM connections only |
| `presence` | all | `{seats: [...], viewers: [...]}` |
| `cards` | each connection its own | `{cards: [...], event?}` — DM: every card as `CardDM`; a player: party-table cards and their own pack as `CardPublic` (no secret rows, no DM notes). `event` (`action`, `card_id`, `title`, `kind`, `by_seat_id`, `from`, `to`) is included only for a connection that could see the card before or after the change. |

## Enforcement rules (non-negotiable)

1. **Never serialize hidden fields to a player.** Use `*Public` schemas for every
   player-bound message (`CreaturePublic`, `TokenPublic`, `MapPublic`).
2. **Hidden tokens / hidden fog** are omitted from player payloads entirely, not
   merely flagged.
3. **Private (silent) rolls** broadcast with `dm_only=True`.
3b. **Combat and HP:** players get `public_combat()` (no hidden entries) and `TokenPublic`, whose validator nulls `hp`/`hp_max` on tokens no seat owns. Players change only their own token's status (`POST /play/tokens/{id}/status`) and roll initiative only for their own entries (`POST /play/combat/initiative`).
3a. **Cards** go out per connection (`hub.broadcast_each`): a player never receives a card
   in the DM's deck or in another character's pack, nor a secret row or DM note of one
   they can see.
4. **Player-originated writes** are authorized server-side (own token, not locked)
   before persist + rebroadcast.
5. The **snapshot on connect** is built with the same role filter as live events,
   so a reconnecting player can't see more than they could live.

> Transport implemented in `backend/app/routers/ws.py`; fan-out + filtering in
> `backend/app/realtime.py`. Handlers marked `TODO` there are filled as the
> maps/tokens/creatures routers land.
