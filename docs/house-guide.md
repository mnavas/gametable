# The house and the TV

For whoever runs GameTable in a tavern, a club or at home. [En español](es/guia-de-la-casa.md).

## The TV as the table

1. On the TV, open the address GameTable prints when it starts, with `/tv` at the end
   (for example `http://192.168.1.20:3000/tv`). It shows a four-letter code.
2. The DM opens their campaign, presses **📺 Table screen** and types the code.

If the TV hangs from the DM's own computer by HDMI, press **A screen plugged into this computer**
instead and drag the new window to it.

**What it shows**

| Choice | Use it when |
|---|---|
| **Everything explored** | The TV is on the wall. It grows as you reveal the map. |
| **An area** | You want one room, large. Draw a box on your map. |
| **For miniatures** | The TV lies flat. Each square is one inch. |

For miniatures, type the size of the TV in inches (corner to corner) and press **Check it with a ruler**.
If the bar isn't the length it says, type what you measured and it corrects itself. Then **T** moves what
the TV shows. In **What else it shows** you can take the heroes' tokens off, turn the picture, or hide the
dice, the turn order and the code.

**Before the first night**

- Use a computer on an HDMI cable, or a streaming stick with a current browser. The browser inside some
  TVs is too old, and the page says so. We haven't tried every TV: test yours before people arrive.
- Turn off the TV's own sleep timer and set its picture size to "1:1", "Just scan" or "Full".
  Otherwise it crops the edges and an inch stops being an inch.
- If the TV lies flat, cover the glass. Miniatures and drinks are not kind to it.

## Your house page

**🏠 Your house** (top right, only for the first account) holds the name of the place, who can be a DM,
and the public page **/tonight** with the tables that take new players. That page also prints a poster
with a QR code.

**Who can create a DM account**

- **With the house code**: whoever knows the six letters.
- **They ask, I approve**: they fill in the form, you see who it is and press **Approve**.
- **Anybody**, or **Only me**.

Players never need an account.

## Tavern mode

Off until you turn it on in **Your house**. At home, leave it off.

With it on, **players and TVs can't enter a DM's table until you accept it**. DMs can still sign in and
prepare at any time.

1. Write your tables, one per line ("Table by the window", "Bar").
2. A DM opens **Invite players** and asks for a table: **my party** (private) or **open to players**,
   with the day, hours and number of people.
3. It appears on **Your house**. Choose the table, answer if you want, and press **Accept**. The page
   doesn't let you give the same table twice at the same time.
4. Players who already had the link are waiting on a page that opens by itself. Open tables also show
   on **/tonight**, up to two weeks ahead.
5. **Close** ends it: players and the TV leave, and the DM keeps everything.

More you can do:

- **Reserve a table for a DM** who called you. They see it in **Invite players** and choose the adventure.
- **☆ Trusted**: that DM's tables are accepted by themselves. You still see them.
- **Pause** a DM: their players leave now and they can't open tables. They can still export their work.
- **Tables played**: how many tables each DM ran in a month, and a file for a spreadsheet.

A table nobody closes ends by itself eight hours after its planned end.

**Money.** GameTable doesn't handle any. If you charge for a table, you do it your way.

**What you can see.** You see who runs a table, when, how many people, and the adventure's name. The
pages don't show you a DM's secret notes, but **Save a copy** (below) puts everything in a file, secrets
included. So do the backups: keep them safe, and don't peek if you also play.

**DMs who prepare at home.** Your server is only on your Wi-Fi. They can run GameTable on their own
computer, **Export** the campaign, and **Import** it at your place.

## DMs who stopped coming, and space

**Your house → DMs and space** answers three questions.

**How full is it?** The bar shows what GameTable's pictures take and what is free on the computer. You are
warned under 5 GB. Under 1 GB, GameTable takes no more pictures, so that the games can go on.

**Who still comes?** Each DM shows their last visit and the space they take. Order them by **Longest away**
or **Most space**. Open one to see each campaign: its size, when it was last played with players, and when
its DM last opened it. 💤 means six months without use.

**What can I do?** From gentle to final:

1. **Each DM may use** 2 GB unless you change it. You can give one DM more or less. At the limit they can't
   add pictures, but everything they have keeps working. You have no limit yourself.
2. **Write to them** opens an email that names their campaigns and asks if they still use them.
3. **Save a copy** downloads a campaign to your computer. **Remove** then deletes it here. The DM is told the
   next time they come, and can import the copy again. You can't remove one its DM has open.
4. **Delete account** takes everything they have here, without a copy.

GameTable never deletes a campaign by itself. **Clean up** appears when there are leftover pictures of maps and
cards that were already deleted.

## Looking after it

In the GameTable folder (on Windows without `./`):

```bash
./gametable backup      # accounts, campaigns, maps and pictures in one file, in backups/
./gametable restore     # puts one back; it first saves what is there now
./gametable password    # a new password for somebody locked out
./gametable update      # makes a backup, then updates
```

Copy the backup to another disk now and then.
