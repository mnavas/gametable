"use client";

// For the person who runs this GameTable: its name, who may open a DM account, the public
// page with tonight's tables, and the DMs.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import HouseTables from "../../components/HouseTables";
import { LanguageSwitch } from "../../components/Language";
import { Logo, Modal, friendlyError, useUI } from "../../components/ui";
import { ApiError, api, getToken } from "../../lib/api";
import { plural, tr } from "../../lib/i18n";
import { joinOrigin } from "../../lib/net";
import type { HouseSettings, HouseUser, User } from "../../lib/types";

export default function HousePage() {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [me, setMe] = useState<User | null>(null);
  const [house, setHouse] = useState<HouseSettings | null>(null);
  const [name, setName] = useState("");
  const [users, setUsers] = useState<HouseUser[]>([]);
  const [lan, setLan] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [dm, setDm] = useState("");
  const [given, setGiven] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [places, setPlaces] = useState("");

  const load = useCallback(async () => {
    if (!getToken()) return router.push("/login");
    try {
      const [u, h, us, pub] = await Promise.all([api.me(), api.houseSettings(), api.houseUsers(), api.house()]);
      setMe(u);
      setHouse(h);
      setName(h.name);
      setPlaces(h.places.join("\n"));
      setUsers(us);
      setLan(pub.lan_address);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.push("/login");
      else if (err instanceof ApiError && err.status === 403) router.push("/campaigns");
      else setError(friendlyError(err, tr("Couldn't open this page.")));
    }
  }, [router]);
  useEffect(() => void load(), [load]);
  useEffect(() => { // somebody new may ask while this page is open
    const t = setInterval(() => api.houseUsers().then(setUsers).catch(() => undefined), 15000);
    return () => clearInterval(t);
  }, []);

  async function setDmState(u: HouseUser, data: Partial<Pick<HouseUser, "status" | "trusted">>, said: string) {
    try {
      await api.updateHouseUser(u.id, data);
      toast(said, { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save that.")), { kind: "error" });
    }
    setUsers(await api.houseUsers().catch(() => users));
  }
  async function pause(u: HouseUser) {
    const ok = await confirm({ title: tr("Pause {0}?", u.display_name), body: tr("Their players and screens leave now. They can still prepare and export their adventures."), confirmLabel: tr("Pause") });
    if (ok) await setDmState(u, { status: "paused" }, tr("Paused · {0}", u.display_name));
  }

  async function change(data: Partial<HouseSettings>, said?: string) {
    if (!house) return;
    const before = house;
    setHouse({ ...house, ...data });
    try {
      setHouse(await api.updateHouse(data));
      if (said) toast(said, { kind: "ok" });
    } catch (err) {
      setHouse(before);
      toast(friendlyError(err, tr("Couldn't save that.")), { kind: "error" });
    }
  }

  async function addDm(e: React.FormEvent) {
    e.preventDefault();
    try {
      setGiven(await api.createHouseUser(email.trim(), dm.trim()));
      setEmail("");
      setDm("");
      setUsers(await api.houseUsers());
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't create the account.")), { kind: "error" });
    }
  }

  async function resetPassword(u: HouseUser) {
    const ok = await confirm({
      title: tr("New password for {0}?", u.display_name),
      body: tr("The one they have stops working, and they are signed out everywhere."),
      confirmLabel: tr("Make a new password"),
    });
    if (!ok) return;
    try {
      setGiven(await api.resetHouseUser(u.id));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't change the password.")), { kind: "error" });
    }
  }

  async function removeDm(u: HouseUser) {
    const ok = await confirm({
      title: tr("Delete {0}'s account?", u.display_name),
      body: u.campaigns
        ? tr("Their campaigns go with it for good: {0}. Ask them to export what they want to keep.", plural(u.campaigns, "campaign"))
        : tr("They have no campaigns here."),
      confirmLabel: tr("Delete account"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteHouseUser(u.id);
      setUsers((x) => x.filter((y) => y.id !== u.id));
      toast(tr("Deleted · {0}", u.display_name));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't delete the account.")), { kind: "error" });
    }
  }

  if (error) return <main className="empty" style={{ height: "100dvh" }}><p>{error}</p><button className="btn btn-primary" onClick={load}>{tr("Try again")}</button></main>;
  if (!house || !me) return <main className="empty" style={{ height: "100dvh" }}><Logo size={36} />{tr("Loading…")}</main>;

  const origin = joinOrigin(lan);
  const pending = users.filter((u) => u.status === "pending");
  const reg: [HouseSettings["registration"], string, string][] = [
    ["code", tr("With the house code"), tr("Give the code to the DMs you know.")],
    ["ask", tr("They ask, I approve"), tr("You see who it is before they can sign in.")],
    ["open", tr("Anybody"), tr("Whoever can open this page can make an account.")],
    ["closed", tr("Only me"), tr("You create the accounts below.")],
  ];

  return (
    <div style={{ minHeight: "100dvh" }}>
      <header className="bar">
        <Link href="/campaigns" className="icon-btn" title={tr("All campaigns")} aria-label={tr("All campaigns")}>←</Link>
        <Logo size={26} />
        <strong style={{ fontSize: 16 }}>{tr("Your house")}</strong>
        <div style={{ flex: 1 }} />
        <LanguageSwitch />
      </header>
      <main className="page">
        {pending.length > 0 && (
          <section className="card sect attn">
            <h2>🔔 {tr("They want to be a DM here")}</h2>
            {pending.map((u) => (
              <div key={u.id} className="person">
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b className="ellipsis" style={{ display: "block" }}>{u.display_name}</b>
                  <span className="muted small" style={{ display: "block", overflowWrap: "anywhere" }}>{u.email}{u.about && ` · ${u.about}`}</span>
                </span>
                <button className="btn btn-sm btn-primary" onClick={() => void setDmState(u, { status: "active" }, tr("{0} can sign in now", u.display_name))}>{tr("Approve")}</button>
                <button className="btn btn-sm" onClick={() => void removeDm(u)}>{tr("Say no")}</button>
              </div>
            ))}
          </section>
        )}
        {house.tavern && <HouseTables users={users} places={house.places} />}

        <section className="card sect">
          <h2>{tr("Name")}</h2>
          <p className="muted small">{tr("Shown on the TV and on the page with tonight's tables. Your tavern, your club or your family.")}</p>
          <form style={{ display: "flex", gap: 8 }} onSubmit={(e) => { e.preventDefault(); void change({ name: name.trim() }, tr("Saved")); }}>
            <input className="input input-lg" style={{ flex: 1 }} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={tr("e.g. The Copper Dragon")} aria-label={tr("Name")} />
            <button className="btn btn-primary" disabled={name.trim() === house.name}>{tr("Save")}</button>
          </form>
        </section>

        <section className="card sect">
          <h2>🍺 {tr("Tavern mode")}</h2>
          <label className="switch">
            <input type="checkbox" checked={house.tavern} onChange={(e) => void change({ tavern: e.target.checked })} />
            <span>{tr("DMs ask you for a table before they can play")}</span>
          </label>
          <p className="muted small">{tr("Players can't come in until you accept, so you know who plays, when and at which table. At home, leave it off.")}</p>
          {house.tavern && (
            <form onSubmit={(e) => { e.preventDefault(); void change({ places: places.split("\n").map((x) => x.trim()).filter(Boolean) }, tr("Saved")); }}>
              <label className="small" htmlFor="places">{tr("Your tables, one per line")}</label>
              <textarea id="places" className="input" style={{ width: "100%", margin: "4px 0 8px" }} rows={4} value={places} onChange={(e) => setPlaces(e.target.value)} placeholder={tr("Table by the window")} />
              <button className="btn btn-sm">{tr("Save")}</button>
            </form>
          )}
        </section>

        <section className="card sect">
          <h2>{tr("Tables tonight")}</h2>
          <label className="switch">
            <input type="checkbox" checked={house.board} onChange={(e) => void change({ board: e.target.checked })} />
            <span>{tr("Public page with the tables that take new players")}</span>
          </label>
          <p className="muted small">
            {house.tavern ? tr("The open tables you accept appear here, on phones and on the TV by the door:") : tr("Each DM opens their own table from Invite players. Then it appears here, on phones and on the TV by the door:")}{" "}
            <Link href="/tonight">{origin.replace(/^https?:\/\//, "")}/tonight</Link>
          </p>
          {house.board && <Link href="/tonight" className="btn">🖨 {tr("Open it, or print the poster")}</Link>}
        </section>

        <section className="card sect">
          <h2>{tr("Who can create a DM account")}</h2>
          <div className="choices">
            {reg.map(([k, label, hint]) => (
              <button key={k} type="button" className={`choice ${house.registration === k ? "on" : ""}`} aria-pressed={house.registration === k} onClick={() => void change({ registration: k })}>
                <b>{label}</b>
                <span>{hint}</span>
              </button>
            ))}
          </div>
          {house.registration === "code" && (
            <p style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "14px 0 0" }}>
              {tr("House code")} <code className="bigcode">{house.code}</code>
              <button className="btn btn-sm" onClick={async () => { try { setHouse(await api.newHouseCode()); toast(tr("New code. The old one no longer works."), { kind: "ok" }); } catch (err) { toast(friendlyError(err, tr("Couldn't save that.")), { kind: "error" }); } }}>{tr("Change it")}</button>
            </p>
          )}
          <p className="faint small" style={{ marginBottom: 0 }}>{tr("Players never need an account.")}</p>
        </section>

        <section className="card sect">
          <h2>{tr("DMs here")}</h2>
          <div>
            {users.filter((u) => u.status !== "pending").map((u) => (
              <div key={u.id} className="person">
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b className="ellipsis" style={{ display: "block" }}>{u.display_name} {u.is_admin && <span className="badge badge-dm">{tr("runs this house")}</span>} {u.status === "paused" && <span className="badge badge-dm">{tr("paused")}</span>}</b>
                  <span className="muted small ellipsis" style={{ display: "block" }}>{u.email} · {plural(u.campaigns, "campaign")}</span>
                </span>
                {u.id !== me.id && (
                  <>
                    {house.tavern && u.status === "active" && (
                      <button className={`btn btn-sm ${u.trusted ? "active" : ""}`} aria-pressed={u.trusted} title={tr("Their tables don't need your yes")} onClick={() => void setDmState(u, { trusted: !u.trusted }, u.trusted ? tr("{0} asks first from now on", u.display_name) : tr("{0} doesn't need to ask any more", u.display_name))}>{u.trusted ? "★" : "☆"} {tr("Trusted")}</button>
                    )}
                    {u.status === "paused"
                      ? <button className="btn btn-sm" onClick={() => void setDmState(u, { status: "active" }, tr("{0} is back", u.display_name))}>{tr("Let them back")}</button>
                      : <button className="btn btn-sm" onClick={() => void pause(u)}>{tr("Pause")}</button>}
                    <button className="btn btn-sm" onClick={() => void resetPassword(u)}>{tr("New password")}</button>
                    <button className="icon-btn" title={tr("Delete account")} aria-label={tr("Delete account")} onClick={() => void removeDm(u)}>🗑</button>
                  </>
                )}
              </div>
            ))}
          </div>
          <form onSubmit={addDm} className="add-dm">
            <input className="input" required value={dm} maxLength={120} onChange={(e) => setDm(e.target.value)} placeholder={tr("Name players see")} aria-label={tr("Name players see")} />
            <input className="input" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={tr("Email")} aria-label={tr("Email")} />
            <button className="btn btn-primary">{tr("Add a DM")}</button>
          </form>
        </section>
      </main>

      {given && (
        <Modal onClose={() => setGiven(null)} width={420}>
          <h2 style={{ margin: "0 0 6px" }}>{tr("Give them this password")}</h2>
          <p className="muted" style={{ margin: 0 }}>{tr("It is shown only now. They can change it after signing in, from their name at the top.")}</p>
          <p style={{ margin: "14px 0 4px" }}>{given.email}</p>
          <code className="bigcode">{given.password}</code>
          <div className="modal-foot" style={{ justifyContent: "flex-end" }}>
            <button className="btn btn-primary" autoFocus onClick={() => setGiven(null)}>{tr("Done")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
