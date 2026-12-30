"use client";

// The DMs of this house: who still comes, how much space each one takes, and what can be done
// about it. Opening a DM shows the rest, so the list stays short.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { ago, locale, plural, size, tr } from "../lib/i18n";
import type { HouseSettings, HouseSpace, HouseUser, SpaceCampaign, SpaceDm } from "../lib/types";
import { friendlyError, useUI } from "./ui";

const QUIET = 180 * 864e5; // half a year
const LIMITS = [500, 1024, 2048, 5120, 10240, 20480, 51200];
const limitName = (mb: number) => (mb === 0 ? tr("No limit") : size(mb * 1048576));
const quiet = (iso: string | null) => !iso || Date.now() - new Date(iso).getTime() > QUIET;
const lastUse = (c: SpaceCampaign) => [c.last_played, c.last_opened, c.created_at].filter(Boolean).sort().at(-1) as string;

type Sort = "name" | "away" | "space";
type SetDm = (u: HouseUser, data: Parameters<typeof api.updateHouseUser>[1], said: string) => Promise<void>;

export default function HouseDms({ users, me, house, onHouse, setDm, onPause, onPassword, onDelete }: {
  users: HouseUser[];
  me: string;
  house: HouseSettings;
  onHouse: (data: Partial<HouseSettings>, said?: string) => Promise<void>;
  setDm: SetDm;
  onPause: (u: HouseUser) => Promise<void>;
  onPassword: (u: HouseUser) => Promise<void>;
  onDelete: (u: HouseUser) => Promise<void>;
}) {
  const { toast, confirm } = useUI();
  const [space, setSpace] = useState<HouseSpace | null>(null);
  const [failed, setFailed] = useState(false);
  const [sort, setSort] = useState<Sort>("name");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => api.houseSpace().then((s) => { setSpace(s); setFailed(false); }).catch(() => setFailed(true)), []);
  // Read again when the DMs or the limit change: approved, paused, deleted.
  const stamp = users.map((u) => u.id + u.status + u.campaigns).join() + house.space_mb;
  useEffect(() => void load(), [load, stamp]);

  const by = useMemo(() => new Map((space?.dms ?? []).map((d) => [d.id, d])), [space]);
  const list = useMemo(() => {
    const rows = users.filter((u) => u.status !== "pending");
    if (sort === "away") rows.sort((a, b) => (by.get(a.id)?.last_seen ?? "").localeCompare(by.get(b.id)?.last_seen ?? ""));
    else if (sort === "space") rows.sort((a, b) => (by.get(b.id)?.bytes ?? 0) - (by.get(a.id)?.bytes ?? 0));
    else rows.sort((a, b) => a.display_name.localeCompare(b.display_name, locale));
    return rows;
  }, [users, by, sort]);
  const old = (space?.dms ?? []).filter((d) => d.id !== me).flatMap((d) => d.campaigns).filter((c) => quiet(lastUse(c)));

  async function clean() {
    setBusy("clean");
    try {
      const r = await api.cleanSpace();
      toast(tr("{0} free again", size(r.bytes)), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't do that.")), { kind: "error" });
    }
    setBusy(null);
    void load();
  }
  async function copy(c: SpaceCampaign) {
    setBusy(c.id);
    try {
      await api.exportBundle(c.id, true);
      toast(tr("Exported · {0} — check your downloads", c.name), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Export failed.")), { kind: "error" });
    }
    setBusy(null);
  }
  async function remove(c: SpaceCampaign, dm: HouseUser) {
    const ok = await confirm({
      title: tr("Remove “{0}”?", c.name),
      body: <>{tr("It's {0}'s. Its maps, notes and pictures go for good, and they are told the next time they come.", dm.display_name)} <strong>{tr("Save a copy first")}</strong> {tr("if they might want it back: they can import it again.")}</>,
      confirmLabel: tr("Remove it"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.houseRemoveCampaign(c.id);
      toast(tr("Removed · {0}", c.name));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't do that.")), { kind: "error" });
    }
    void load();
  }

  const total = space?.disk_total || 1;
  return (
    <>
      {space?.low && (
        <section className="card sect attn">
          <h2>⚠ {tr("This computer is almost full")}</h2>
          <p style={{ margin: 0 }}>{tr("{0} left. With less than 1 GB, GameTable stops taking pictures so the games can go on. Make room below, or delete other things on this computer.", size(space.disk_free))}</p>
        </section>
      )}
      <section className="card sect" id="dms">
        <h2>{tr("DMs and space")}</h2>
        {failed && <p className="muted small">{tr("Couldn't read the space.")} <button className="btn btn-sm" onClick={() => void load()}>{tr("Try again")}</button></p>}
        {space && (
          <>
            <div className="disk" role="img" aria-label={tr("{0} used by GameTable, {1} free", size(space.used), size(space.disk_free))}>
              <i style={{ width: `${Math.max(0.6, (space.used / total) * 100)}%` }} />
              <i className="else" style={{ width: `${Math.max(0, ((total - space.disk_free - space.used) / total) * 100)}%` }} />
            </div>
            <p className="small" style={{ margin: "6px 0 14px" }}>
              <b>{size(space.used)}</b> {tr("GameTable pictures")} <span className="muted">· {tr("{0} free on this computer", size(space.disk_free))}</span>
            </p>
            {space.leftovers.bytes > 1048576 && (
              <p className="tip">🧹 <span>{tr("{0} are pictures of things already deleted.", size(space.leftovers.bytes))}</span> <button className="btn btn-sm" disabled={busy === "clean"} onClick={() => void clean()}>{tr("Clean up")}</button></p>
            )}
            {old.length > 0 && (
              <p className="tip">💤 <span>{tr("Not used in six months: {0}, {1}.", plural(old.length, "campaign"), size(old.reduce((n, c) => n + c.bytes, 0)))}</span> {sort !== "away" && <button className="btn btn-sm" onClick={() => setSort("away")}>{tr("Show who")}</button>}</p>
            )}
          </>
        )}
        <div className="dm-tools">
          <label className="small">{tr("Each DM may use")}
            <select className="select" value={house.space_mb} onChange={(e) => void onHouse({ space_mb: Number(e.target.value) }, tr("Saved"))}>
              {[...new Set([...LIMITS, house.space_mb])].filter(Boolean).sort((a, b) => a - b).map((n) => <option key={n} value={n}>{limitName(n)}</option>)}
              <option value={0}>{tr("No limit")}</option>
            </select>
          </label>
          <label className="small">{tr("First")}
            <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="name">{tr("By name")}</option>
              <option value="away">{tr("Longest away")}</option>
              <option value="space">{tr("Most space")}</option>
            </select>
          </label>
        </div>
        {list.map((u) => {
          const d = by.get(u.id), on = open === u.id, full = !!d?.limit_mb && d.bytes > d.limit_mb * 1048576 * 0.9;
          return (
            <div key={u.id} className={`dm ${on ? "on" : ""}`}>
              <button className="dm-row" aria-expanded={on} onClick={() => setOpen(on ? null : u.id)}>
                <span>
                  <b>{u.display_name}</b>
                  {u.is_admin && <span className="badge badge-dm">{tr("runs this house")}</span>}
                  {u.status === "paused" && <span className="badge badge-dm">{tr("paused")}</span>}
                  {house.tavern && u.trusted && <span className="badge badge-ok">★ {tr("Trusted")}</span>}
                  {full && <span className="badge badge-danger">{tr("almost no room")}</span>}
                  <small>{d ? (d.last_seen ? tr("Last here {0}", ago(d.last_seen)) : tr("Never signed in")) : u.email}{d && quiet(d.last_seen) && d.last_seen ? " 💤" : ""} · {plural(u.campaigns, "campaign")}</small>
                </span>
                {d && <span className="dm-size">{size(d.bytes)}</span>}
                <i aria-hidden="true">{on ? "▾" : "▸"}</i>
              </button>
              {on && d && <Dm u={u} d={d} mine={u.id === me} house={house} busy={busy} setDm={async (x, data, said) => { await setDm(x, data, said); void load(); }} onCopy={copy} onRemove={remove} onPause={onPause} onPassword={onPassword} onDelete={onDelete} />}
            </div>
          );
        })}
        {space?.visits_since && !quiet(space.visits_since) && (
          <p className="faint small" style={{ margin: "12px 0 0" }}>{tr("Visits are written down since {0}. Older dates are the last thing somebody made or rolled, so ask before you delete.", new Date(space.visits_since).toLocaleDateString(locale))}</p>
        )}
      </section>
    </>
  );
}

function Dm({ u, d, mine, house, busy, setDm, onCopy, onRemove, onPause, onPassword, onDelete }: {
  u: HouseUser; d: SpaceDm; mine: boolean; house: HouseSettings; busy: string | null; setDm: SetDm;
  onCopy: (c: SpaceCampaign) => Promise<void>; onRemove: (c: SpaceCampaign, dm: HouseUser) => Promise<void>;
  onPause: (u: HouseUser) => Promise<void>; onPassword: (u: HouseUser) => Promise<void>; onDelete: (u: HouseUser) => Promise<void>;
}) {
  const camps = [...d.campaigns].sort((a, b) => b.bytes - a.bytes);
  const mail = `mailto:${encodeURIComponent(u.email)}?subject=${encodeURIComponent(tr("Your campaigns on {0}", house.name || "GameTable"))}&body=${encodeURIComponent(
    tr("Hi {0}! Do you still use these? If not, I'd like to make room. You can export them from your campaigns page to keep a copy.", u.display_name) + "\n\n" + camps.map((c) => `- ${c.name}`).join("\n"))}`;
  return (
    <div className="dm-more">
      <p className="muted small" style={{ margin: 0, overflowWrap: "anywhere" }}>{u.email}{u.about && ` · ${u.about}`}</p>
      {camps.map((c) => (
        <div key={c.id} className="person">
          <span style={{ flex: 1, minWidth: 0 }}>
            <b className="ellipsis" style={{ display: "block" }}>{c.name}</b>
            <span className="muted small">
              {[size(c.bytes), c.in_use ? tr("open right now") : c.last_played ? tr("played {0}", ago(c.last_played)) : tr("never played with players"), !c.in_use && c.last_opened && c.last_opened !== c.last_played ? tr("opened {0}", ago(c.last_opened)) : ""].filter(Boolean).join(" · ")}
            </span>
          </span>
          {!mine && <button className="btn btn-sm" disabled={busy === c.id} title={tr("It has everything in it, the DM's secrets too")} onClick={() => void onCopy(c)}>⬇ {tr("Save a copy")}</button>}
          {!mine && <button className="btn btn-sm btn-danger" disabled={c.in_use} onClick={() => void onRemove(c, u)}>{tr("Remove")}</button>}
        </div>
      ))}
      {d.shelf_bytes > 0 && <p className="muted small" style={{ margin: "8px 0 0" }}>📚 {tr("Shared on the shelf: {0}. You can take it off from the campaigns page.", size(d.shelf_bytes))}</p>}
      {mine ? <p className="muted small" style={{ margin: "8px 0 0" }}>{tr("Yours: no limit. Manage them from your campaigns page.")}</p> : (
        <>
          <label className="small dm-limit">{tr("Space for {0}", u.display_name)}
            <select className="select" value={d.space_mb ?? "all"} onChange={(e) => void setDm(u, { space_mb: e.target.value === "all" ? null : Number(e.target.value) }, tr("Saved"))}>
              <option value="all">{tr("Like everybody ({0})", limitName(house.space_mb))}</option>
              {[...new Set([...LIMITS, ...(d.space_mb ? [d.space_mb] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{limitName(n)}</option>)}
              <option value={0}>{tr("No limit")}</option>
            </select>
          </label>
          <div className="dm-acts">
            <a className="btn btn-sm" href={mail}>✉ {tr("Write to them")}</a>
            {house.tavern && u.status === "active" && (
              <button className={`btn btn-sm ${u.trusted ? "active" : ""}`} aria-pressed={u.trusted} title={tr("Their tables don't need your yes")} onClick={() => void setDm(u, { trusted: !u.trusted }, u.trusted ? tr("{0} asks first from now on", u.display_name) : tr("{0} doesn't need to ask any more", u.display_name))}>{u.trusted ? "★" : "☆"} {tr("Trusted")}</button>
            )}
            {u.status === "paused"
              ? <button className="btn btn-sm" onClick={() => void setDm(u, { status: "active" }, tr("{0} is back", u.display_name))}>{tr("Let them back")}</button>
              : <button className="btn btn-sm" onClick={() => void onPause(u)}>{tr("Pause")}</button>}
            <button className="btn btn-sm" onClick={() => void onPassword(u)}>{tr("New password")}</button>
            <button className="btn btn-sm btn-danger" onClick={() => void onDelete(u)}>{tr("Delete account")}</button>
          </div>
        </>
      )}
    </div>
  );
}
