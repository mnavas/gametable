# The Sunless Shrine — a free GameTable one-shot

A ready-to-run **Dungeons & Dragons 5e** one-shot for **four 2nd-level characters**
(about 2–3 hours). A buried shrine's light has been snuffed and a death cult feeds
the dark that crept in — put the dead sun's cold fire out before the blight reaches
the valley.

It ships as a **GameTable bundle**: import the `.zip` and you get the battlemap (with
fog), pre-placed and pre-hidden monster tokens, four pre-gen player tokens, a reusable
creature library with SRD stat blocks in the DM-only notes, two player handouts, and
full room-by-room DM notes, plus a deck of cards: the quest on the party table, and
every treasure in the DM's deck with its selling price kept secret.

## Run it in 5 minutes

1. **Campaigns → Add The Sunless Shrine** (or **Import bundle** → `the-sunless-shrine.zip`,
   or drop the `.zip` on the Campaigns page). It lands as a new campaign you own.
2. Open it, click **Invite players → Copy**, and send the link to your group.
3. Each player types their name and picks a hero. Their **character sheet is on their
   token** — they click it to read it.
4. Players start with one note, **The Job** — their briefing. Have someone read it aloud.
5. Open the DM note **① Start Here**. Every area note begins with a **▶ IN GAMETABLE** line
   telling you which area to reveal (**R** + drag) and which tokens to show (**H**).

## The heroes

| Hero | Build (SRD 5.1) | Good at |
|---|---|---|
| **Brakka**, the Fighter | Human Fighter 2 · AC 19 · 20 hp | Smashing skeletons (warhammer), Action Surge |
| **Sister Veil**, the Cleric | Human Life Cleric 2 · AC 18 · 17 hp | Healing, Turn Undead |
| **Pip**, the Rogue | Lightfoot Halfling Rogue 2 · AC 14 · 17 hp | Stealth, traps, Sneak Attack |
| **Orin**, the Wizard | Tiefling Evocation Wizard 2 · AC 12 · 12 hp | Fire through webs, *sleep*, *shield* |

Prefer your own characters? Players can just watch instead of picking, and you drag
their own tokens in — or edit a pre-gen's name, art and sheet in the creature editor.

## What's inside

```
bundle.json         the whole adventure (campaign, seats, maps, creatures, notes, gallery, cards)
maps/               the battlemap
tokens/             monster + pre-gen PC token art
portraits/          public "shown on click" images
secret/             DM-only reveal images
handouts/           player map, the warning glyph, the Keeper unmasked
build_assets.py     the earlier procedural (Pillow) art — kept for provenance; running it
                    OVERWRITES the shipped illustrated art and won't match bundle.json
```

Everything here is **hand-editable**. Open `bundle.json`, change the text, drop in
your own PNGs under the folders, and re-zip (`python -m app.bundle pack <folder> out.zip`
from the backend, or just zip the folder with `bundle.json` at its root). After editing,
re-pack the `.zip` next to the folder so the in-app **Add The Sunless Shrine** button
(which downloads it from GitHub) gets the new version.

## License

Original text and art: **CC BY 4.0**. Rules and monster stat blocks: **SRD 5.1**
(Wizards of the Coast), used under CC BY 4.0. See [NOTICE.md](NOTICE.md) for the
required attribution. Unofficial, compatible-with-5E fan content — not affiliated
with or endorsed by Wizards of the Coast.
