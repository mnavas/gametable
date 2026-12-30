# Dungeon Master's Guide

How to run a session in GameTable — from creating a campaign to sharing the table
with your players. If you haven't set up the server yet, start with the
[installation guide](installation.md).

---

## 1. Your account and campaigns

- Open the web app and **create your account**. The first one on a new server runs the house; after that
  you may need the house code, or for the house to approve you.
- In **Ready to play** there are adventures you can start at once. **📚 Share** on one of your campaigns
  lets the other DMs here start their own copy.
- From the dashboard, **create a campaign** — one per game/group. Everything below
  lives inside a campaign and is private to you.

Each campaign holds its **maps**, a **creature library**, **notes**, a **gallery**,
and the **share links** you give players.

---

## 2. The session screen

One window, four zones:

- **Top bar** — the campaign name, **Players see …** (the map or image on your players'
  screens right now), a **Live** connection dot, how many players are connected, and
  **Invite players** (the one button you need before the game).
- **Library (left)** — tabs for **Creatures**, **Maps**, **Images** and **Notes**.
- **The table (middle)** — the map, a **tool rail** (Select, Reveal, Cover, Undo) and
  zoom controls.
- **At the table & Dice (right)** — who's connected, who plays which character, and the
  dice log.

Press **?** at any time for every keyboard shortcut.

---

## 3. Maps & fog of war

- **Drop a map image** (PNG/JPG/WebP) onto the empty table, or use the **Maps** tab. The
  first map goes straight onto the table; later ones offer **Show it now**. Click any map
  in the Maps tab to switch scenes — the top bar confirms what players now see.
- A square **grid** is drawn over the map, and tokens **snap** to it (hold **Alt** while
  dragging to place freely). If the picture already has squares, press **▦**, drag a box over exactly 5×5 of
  them, and the grid lines up; then nudge it with the arrows and press **Save**.
- **Fog of war:** players start seeing nothing. Press **R** (Reveal) and drag a rectangle
  to uncover an area; press **C** (Cover) and drag to hide an area again. The options bar
  also has **Reveal all** and **Cover all**. Every fog change can be undone with
  **Ctrl+Z** (or the toast's **Undo** button). You always see the whole map — fog shows as
  a dim tint — while players see only the revealed regions. Their view is framed on the
  revealed area and the fog runs past the map's edges, so they can't tell how big the map
  is; when you reveal more, their view widens to include it (unless they've moved it).

Pan by dragging empty space, zoom with the wheel or **+ / −**, and press **0** to fit the map.

---

## 4. Creatures: public vs hidden

Open the **Creatures** tab to build your library — monsters, NPCs, and the players'
characters. Type a name and press Enter to create one, then click it to open its editor,
where you set:

- **Name & type** (creature / NPC / player).
- **Who can see it:** *DM only*, *Players* (players see the public parts when they click
  the token), or *Bestiary* (also contributes the creature's **public** content to the
  shared bestiary every DM on this server can browse — your hidden stats and hidden image
  stay private to you).
- **Public stats** — rich text players see when they click the token.
- **Hidden stats** — DM-only text (HP, tactics, secret identity). **Never sent to
  players.**
- **Three images** (click or drop a file on each): a **token** (shown on the map), a
  **portrait** (public, shown to players on click), and a **secret image** (DM-only —
  e.g. the real stat block).

Closing the editor with unsaved changes asks first; **Ctrl+Enter** saves.

> The split is enforced on the server: hidden stats and the hidden image are never
> delivered to a player's browser, not merely hidden in their UI.

**Reuse creatures across campaigns — the shared bestiary.** Click **📚 Browse the shared
bestiary** in the Creatures tab to see every creature any DM has shared. **Add**
one and it's copied into the current campaign (public stats and art only; its art is
duplicated into your campaign, so it keeps working even if the original is later changed
or removed). The copy starts with empty hidden stats — fill in your own secrets. To
contribute, set one of your own creatures to *Bestiary* in its editor.

---

## 5. Tokens on the map

- **Drag a creature from the library onto the map** to place a token right there (or
  hover it and click **＋** to drop it in the middle of the map).
- **Drag** tokens to move them — every connected player sees the move live.
- **Click a token** to select it. The token panel (top right of the map) lets you:
  - **Hide / show it to players** (**H**) — perfect for an ambush. Hidden tokens show for
    you faded, with a dashed outline and a small "hidden" badge; players don't receive them
    at all until you reveal them.
  - **Resize** it (**[** / **]**).
  - **Edit** its creature (**E**).
  - **Remove** it from the map (**Del**).
  - Set its **health and conditions** (see *Fights* below).

  Every one of these, except health and conditions, can be undone.
- Players can move **their own** character token once they've claimed that character
  (see below); everything else is yours to move. Place a **player character** creature on
  the map and it automatically becomes a claimable character — no extra setup.

### Fights: turn order, health, conditions

- **Start a fight** with **⚔** on the map's tool rail. Everyone in the party and every
  token players can see starts ticked; tick hidden monsters to bring them in.
  - Type each creature's initiative, press 🎲 on a row to roll d20 + its bonus, or press
    **Roll for everyone but the players**.
  - Leave a player character's number blank and the player rolls it themselves from their
    screen. It shows up in the dice log and slots into the order.
  - **Hide** keeps an entry out of the players' view (hidden tokens are hidden there too).
    When it acts, players see only "The DM".
  - **+ Add a turn** for things that aren't tokens: a lair action, a trap.
- **The turn strip** across the top of the map shows the round and the order, with
  whoever is acting in gold (their token glows too). Press **N** for the next turn,
  **Shift+N** to go back. Click a chip to select that token. **✎** changes the order,
  **✕** ends the fight (Ctrl+Z brings it back).
- **Health and conditions:** select a token. In its panel, set HP and max, then type an
  amount and press **− Damage** or **+ Heal** (Enter = damage). **+ Condition** adds
  Prone, Poisoned, Concentrating… or anything you type.
  - Everyone sees conditions as small badges on a token they can see.
  - **Health bars**: players see them only on the party's tokens. A monster's HP stays yours.

### Pings

**Alt+click** the map (or press and hold on a touch screen) to ping it: rings in your
colour, with your name, for everyone. **Shift+Alt+click** is **look here**: every
player's view moves to that spot. Players can ping too.

---

## 6. Dice — open or secret

Use the **Dice** panel:

- Build the roll, then press **🎲 Roll** (or Enter): click dice to add them (right-click
  removes one), set the **Bonus** with − / + or by typing, or type any formula —
  `2d6 + 1d4 + 3` mixes dice fine.
- **☆ Save** rolls you make often with a name ("Goblin scimitar", "Fireball"); they stay
  at the top of the panel for this campaign. Click to load, **▶** to roll at once. The name
  shows in the log.
- The newest roll is shown large; a natural 20 is green and a natural 1 is red.
- **Public** rolls appear in the shared log everyone sees.
- Turn on **🤫 Secret** to roll privately — only you see the result. Players' rolls are
  always public.

---

## 7. Showing images

- Drop pictures (character art, letters, item cards) into the **Images** tab.
- Click **Show** to put one on every player's screen. The top bar then reads
  **Players see 🖼 …** — click **Back to map** (or **Showing**) to send them back.

---

## 8. Notes

Open the **Notes** tab and click **＋ New note**, or click any note to
read and edit it. Each note is either **🔒 DM-only** or a **👁 player handout** — flip it
with one click in the editor, per note. Deleting a note can be undone. DM-only notes (tactics, the villain's plan,
read-aloud text) never reach players; player handouts show up under the **Notes** button
in their view. Imported adventures — like the included one-shot — carry all their notes,
so everything you need to run them is right here.

---

## 9. Cards: items, quests, spells and clues

Open the **Cards** tab. Click a kind next to **New** (🎁 item, 📜 quest, ✨ spell, 🔍 clue,
🃏 other) and fill in the card: a title, a short line under it ("Potion · common"), what the
players read, and **details** such as *Damage*, *Reward* or *Weight*. The chips under the
details suggest the usual ones for each kind. Add art with **🖼 Add art**.

**Secrets.** Click 👁 next to a detail to lock it 🔒: players never see it, but you do, on
the same card. Use it for a selling price, a curse, or what a clue really points to. The
**🔒 DM notes** box is for anything else only you should know. Switch the preview to
**As players see it** to check what they'll get.

**Where a card is**, chosen at the bottom of the editor:

| Place | Who sees it |
|---|---|
| 🔒 **Your deck** | Only you. New cards start here. |
| 👥 **Party table** | Every player. Any of them can take it into their pack. |
| 🎒 **A character's pack** | That character's player (and you). |

During play, hover a card in your deck and click **👥 Table** to share it at once, or open
it and **Give to** the hero who picked it up. The list groups cards by place: party table,
each pack, then your deck. Moves and deletes can be undone with **Ctrl+Z**. **Duplicate**
makes another copy, e.g. a second potion.

Players move cards too: they take from the table, give to each other, put cards back, or
hand a used-up potion back to you. A toast tells you each time. They can also make their
own cards for spells and gear; you see those in their pack, marked *made by*.

**Dice on a card roll.** Write `1d8 + 2` in a detail or the description and it turns into a
🎲 button in the preview: you, or a player holding the card, can tap it to roll in the open.

---

## 10. Invite your players

- Click **Invite players** (or press **I**) and then **Copy**. The link looks like
  `https://your-server/play/<token>`; the same link stays valid until you replace it.
- **Players join from:** pick **📶 Other devices** (the default) so the link works on
  phones and other laptops. The address box takes your computer's home-network address
  (`192.168.1.20`), a name (`mypc.local`) or an online address
  (`https://game.example.com`):
  - **Find it** looks the address up (from `HOST_LAN_IP` in `.env`, or your computer).
  - GameTable **checks** every address you type: ✓ means it answers there.
  - **Save** remembers it for next time.
  - **💻 This computer only** gives a `localhost` link — handy for testing, useless for others.
- **Scan to join:** the QR code opens the table on a phone in one go. **Show it big** puts
  it full screen for a TV or a laptop facing the table.
- Send it to your players. They open it — **no account, no install** — and land in the
  player view, seeing only the revealed map, visible tokens, and whatever you're showing.
- **Replace link…** stops the old link working (anyone using it is disconnected) and
  gives you a new one.

### Players pick their characters

You don't need a separate link per player. Send everyone the **same table link**; when
they open it, each player chooses a character from a picker. Taken characters show as
unavailable, so two people can't grab the same one. **At the table** (right side)
shows each character, who claimed it and whether they're online — hover a character and
click **Free** if someone picked the wrong one or a player drops out. Any **player**-type creature you
place on the map shows up here automatically; the included one-shot ships with its four
pre-gens ready to claim.

See the [player guide](player-guide.md) for what your players will see.

### Walk-ins, or a tavern's table

If you play somewhere with strangers around, turn on **Open to anyone who walks in** in **Invite
players**: your table appears on the **Tables tonight** page.

In a place with **tavern mode**, you ask for a table in the same spot: **my party** or **open to
players**, when, and how many of you. Players can't come in until the house says yes; those who already
have your link just wait, and the game opens by itself.

### The TV as the table

Press **📺 Table screen** and type the code the TV shows at `/tv`. **T** moves what it shows. Everything
else is in the [house and TV guide](house-guide.md).

### On a tablet

Under 1100 pixels wide the library and the dice become drawers, opened from the buttons at the bottom.
Pinch to zoom.

## 11. Take your game anywhere (export / import)

A whole campaign — maps, fog, tokens, your creature library (hidden stats and all),
notes, and gallery — can travel as a single `.zip` **bundle**.

- **Export:** on the Campaigns page, click **⬇ Export** on a campaign. Your browser
  downloads `that-campaign.gtbundle.zip`.
- **Import:** click **⬆ Import bundle** and pick a `.zip` — or just drop the `.zip`
  anywhere on the Campaigns page. It comes in as a brand-new
  campaign you own — nothing else in your account is touched. Create fresh share links
  afterwards (links and live-session data don't travel in a bundle).

This is how you prep at home and run at the table: build it on your home server,
export, and import on the laptop at game night.

**Try the included one-shot:** it is in **Ready to play**, in English and in Spanish. You can also **hand-author** a bundle
(or edit that one) — the layout is documented in the [bundle format](BUNDLE_FORMAT.md).

---

## Quick reference

| I want to… | Do this |
|---|---|
| Change the scene players see | Maps tab → click a map |
| Reveal part of the map | **R**, then drag a rectangle |
| Hide part of it again | **C**, then drag a rectangle |
| Hide the whole map again | **R** or **C** → **Cover all** |
| Take back a fog change | **Ctrl+Z** |
| Put a monster on the board | Drag it from the Creatures tab onto the map |
| Spring an ambush | Select the token → **H** to hide; **H** again to reveal |
| Remove a token | Select it → **Del** (undo with **Ctrl+Z**) |
| Start a fight | **⚔** on the tool rail → roll → **Start the fight** |
| Next turn | **N** (**Shift+N** back) |
| Hurt or heal a monster | Select it → type the amount → **− Damage** / **+ Heal** |
| Mark someone Prone, Poisoned… | Select the token → **+ Condition** |
| Point at something | **Alt+click** the map; **Shift+Alt+click** moves everyone's view there |
| Show players a picture | Images tab → **Show** |
| Hand out loot or a quest | Cards tab → hover the card → **👥 Table**, or open it → **Give to** |
| Keep a price secret | Open the card → click 👁 next to the detail so it shows 🔒 |
| Roll behind the screen | Dice → **🤫 Secret**, then roll |
| Put the map on a TV | **📺 Table screen** → type its code |
| Line up the grid | **▦** → drag a box over 5×5 squares |
| Let players in | **Invite players** → **Copy**, send the link |
| Let players run their own PCs | Send the link; they pick a character when they arrive |
| Free a character a player grabbed | At the table → hover the character → **Free** |
| Kick everyone off the link | Invite players → **Replace link…** |
| Back up / move a campaign | ⬇ Export it as a `.zip` |
| Load a campaign or adventure | ⬆ Import bundle, or drop the `.zip` on the Campaigns page |
| See every shortcut | **?** |
