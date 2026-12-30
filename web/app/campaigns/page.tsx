"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Account from "../../components/Account";
import { LanguageSwitch } from "../../components/Language";
import { Logo, friendlyError, useUI } from "../../components/ui";
import { ApiError, api, getToken, setToken } from "../../lib/api";
import { lang, locale, plural, size, tr } from "../../lib/i18n";
import type { Adventure, Campaign, MySpace, User } from "../../lib/types";

export default function CampaignsPage() {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [me, setMe] = useState<User | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [shelf, setShelf] = useState<Adventure[]>([]);
  const [account, setAccount] = useState(false);
  const [waiting, setWaiting] = useState(0); // things the house has to answer
  const [tavern, setTavern] = useState(false);
  const [space, setSpace] = useState<MySpace | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    (async () => {
      try {
        const who = await api.me();
        setMe(who);
        if (who.is_admin) api.houseWaiting().then((w) => setWaiting(w.dms + w.tables + w.space)).catch(() => undefined);
        api.house().then((h) => setTavern(h.tavern)).catch(() => undefined);
        setCampaigns(await api.listCampaigns());
        api.mySpace().then(setSpace).catch(() => undefined);
        // Those in the reader's language first.
        const all = await api.library().catch(() => [] as Adventure[]);
        setShelf([...all].sort((a, b) => Number(b.lang === lang) - Number(a.lang === lang)));
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setToken(null);
          router.push("/login");
        } else toast(friendlyError(err, tr("Couldn't load your campaigns.")), { kind: "error" });
      } finally {
        setLoading(false);
      }
    })();
  }, [router, toast]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy("create");
    try {
      const c = await api.createCampaign(name.trim());
      router.push(`/campaigns/${c.id}`);
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't create the campaign.")), { kind: "error" });
      setBusy(null);
    }
  };

  const importFile = async (file: File) => {
    if (!/\.zip$/i.test(file.name)) {
      toast(tr("“{0}” isn't a campaign bundle — bundles are .zip files exported from GameTable.", file.name), { kind: "error" });
      return;
    }
    setBusy("import");
    try {
      const c = await api.importBundle(file);
      toast(tr("Imported · {0}", c.name), { kind: "ok" });
      router.push(`/campaigns/${c.id}`);
    } catch (err) {
      toast(friendlyError(err, tr("That bundle couldn't be imported.")), { kind: "error" });
      setBusy(null);
    }
  };

  const startAdventure = async (a: Adventure) => {
    setBusy(`start:${a.id}`);
    try {
      const c = await api.startAdventure(a.id);
      toast(tr("Ready to play · {0}", c.name), { kind: "ok" });
      router.push(`/campaigns/${c.id}`);
    } catch (err) {
      setBusy(null);
      toast(friendlyError(err, tr("Couldn't start that adventure.")), { kind: "error" });
    }
  };

  const shareAdventure = async (c: Campaign) => {
    const ok = await confirm({
      title: tr("Share “{0}” with the other DMs here?", c.name),
      body: tr("They can start their own copy from the shelf. They will read everything in it, your secret notes included. Later changes of yours don't reach the shelf."),
      confirmLabel: tr("Put it on the shelf"),
    });
    if (!ok) return;
    try {
      await api.shareAdventure(c.id);
      setShelf(await api.library());
      toast(tr("On the shelf · {0}", c.name), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't share it.")), { kind: "error" });
    }
  };

  const unshare = async (a: Adventure) => {
    const ok = await confirm({ title: tr("Take “{0}” off the shelf?", a.name), body: tr("Copies that DMs already started stay with them."), confirmLabel: tr("Take it off"), danger: true });
    if (!ok) return;
    try {
      await api.unshareAdventure(a.id);
      setShelf((x) => x.filter((y) => y.id !== a.id));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't take it off.")), { kind: "error" });
    }
  };

  const onExport = async (c: Campaign) => {
    setBusy(`export:${c.id}`);
    try {
      await api.exportBundle(c.id);
      toast(tr("Exported · {0} — check your downloads", c.name), { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, tr("Export failed.")), { kind: "error" });
    } finally {
      setBusy(null);
    }
  };

  const onDelete = async (c: Campaign) => {
    const ok = await confirm({
      title: tr("Delete “{0}”?", c.name),
      body: (
        <>
          {tr("Every map, creature, note and image in it is removed for good, and its table link stops working.")}{" "}
          <strong>{tr("Export it first")}</strong>{" "}{tr("if you might want it back.")}
        </>
      ),
      confirmLabel: tr("Delete campaign"),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteCampaign(c.id);
      setCampaigns((prev) => prev.filter((x) => x.id !== c.id));
      api.mySpace().then(setSpace).catch(() => undefined);
      toast(tr("Deleted · {0}", c.name));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't delete the campaign.")), { kind: "error" });
    }
  };

  const logout = () => {
    setToken(null);
    router.push("/login");
  };

  if (loading) return <main className="empty" style={{ height: "100vh" }}>{tr("Loading your campaigns…")}</main>;

  return (
    <div
      style={{ minHeight: "100vh" }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) importFile(f);
      }}
    >
      <header className="bar">
        <Logo size={26} />
        <strong style={{ fontSize: 16 }}>{tr("GameTable")}</strong>
        <div style={{ flex: 1 }} />
        <LanguageSwitch />
        {me?.is_admin && <Link href="/house" className="btn btn-ghost btn-sm" title={tr("Name, DM accounts and the page with tonight's tables")}>🏠 {tr("Your house")}{waiting > 0 && <span className="badge badge-dm" style={{ marginLeft: 6 }}>{waiting}</span>}</Link>}
        <button className="btn btn-ghost btn-sm ellipsis" style={{ maxWidth: 160 }} onClick={() => setAccount(true)} title={tr("Change your password")}>{me?.display_name}</button>
        <button className="btn btn-ghost btn-sm" onClick={logout}>{tr("Log out")}</button>
      </header>

      <main className="page" style={{ maxWidth: 860 }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 26 }}>{tr("Your campaigns")}</h1>
            <p className="muted" style={{ margin: "6px 0 0" }}>{tr("Open one to run the table. Build at home, export a .zip, import it anywhere.")}</p>
          </div>
          <input ref={fileRef} type="file" accept=".zip,application/zip" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importFile(f); }} />
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={!!busy} title={tr("Import a .zip campaign bundle (or drop it anywhere on this page)")}>
            {busy === "import" ? tr("Importing…") : tr("⬆ Import bundle")}
          </button>
        </div>

        {space && space.notices.length > 0 && (
          <div className="card attn" role="status" style={{ padding: 14, marginTop: 20, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ flex: "1 1 260px" }}>
              {tr("To make room, the house removed:")} {space.notices.map((n) => `“${n.removed}” (${new Date(n.at).toLocaleDateString(locale)})`).join(", ")}. {tr("Ask if they kept a copy: you can import it again.")}
            </span>
            <button className="btn btn-sm" onClick={() => { setSpace({ ...space, notices: [] }); void api.readNotices().catch(() => undefined); }}>{tr("Got it")}</button>
          </div>
        )}
        <form onSubmit={create} className="card" style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: 10, marginTop: 20 }}>
          <input className="input input-lg" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("Name a new campaign — e.g. Curse of the Hollow King")} style={{ flex: "1 1 220px" }} autoFocus={campaigns.length === 0} />
          <button className="btn btn-primary btn-lg" disabled={!name.trim() || busy === "create"}>
            {busy === "create" ? tr("Creating…") : tr("Create campaign")}
          </button>
        </form>

        {dragOver && <div className="dropzone over empty" style={{ padding: 18, marginTop: 22 }}>{tr("Drop the .zip to import it as a new campaign")}</div>}

        {campaigns.length > 0 && (
          <div style={{ display: "grid", gap: 10, marginTop: 22 }}>
            {campaigns.map((c) => (
              <div key={c.id} className="card campaign-card">
                <Link href={`/campaigns/${c.id}`} style={{ flex: "1 1 240px", minWidth: 0, color: "inherit", textDecoration: "none" }}>
                  <strong style={{ fontSize: 16.5 }}>{c.name}</strong> {c.table_open && !tavern && <span className="badge badge-ok">{tr("open to walk-ins")}</span>}
                  <div className="muted small" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", marginTop: 2 }}>
                    {c.description || tr("No description")}
                  </div>
                  <div className="faint" style={{ fontSize: 11.5, marginTop: 4 }}>{tr("Created {0}", new Date(c.created_at).toLocaleDateString(locale))}{space?.campaigns[c.id] ? ` · ${size(space.campaigns[c.id])}` : ""}</div>
                </Link>
                <button className="btn btn-sm btn-ghost" onClick={() => shareAdventure(c)} title={tr("Let the other DMs here start their own copy")}>📚 {tr("Share")}</button>
                <button className="btn btn-sm btn-ghost" onClick={() => onExport(c)} disabled={busy === `export:${c.id}`} title={tr("Download as a .zip bundle")}>
                  {busy === `export:${c.id}` ? tr("Exporting…") : <>⬇ {tr("Export")}</>}
                </button>
                <button className="icon-btn" onClick={() => onDelete(c)} title={tr("Delete campaign")} aria-label={tr("Delete campaign")}>🗑</button>
                <Link href={`/campaigns/${c.id}`} className="btn btn-primary">{tr("Open")}</Link>
              </div>
            ))}
          </div>
        )}

        {space && space.limit_mb > 0 && space.bytes > space.limit_mb * 1048576 * 0.5 && (
          <div style={{ marginTop: 16 }}>
            <div className={`disk ${space.bytes > space.limit_mb * 1048576 * 0.9 ? "full" : ""}`} aria-hidden="true"><i style={{ width: `${Math.min(100, (space.bytes / (space.limit_mb * 1048576)) * 100)}%` }} /></div>
            <p className="muted small" style={{ margin: "6px 0 0" }}>{tr("You use {0} of the {1} the house gives you. Deleting maps and campaigns you don't need makes room.", size(space.bytes), size(space.limit_mb * 1048576))}</p>
          </div>
        )}

        {shelf.length > 0 && (
          <section style={{ marginTop: 34 }}>
            <h2 style={{ margin: 0, fontSize: 19 }}>📚 {tr("Ready to play")}</h2>
            <p className="muted small" style={{ margin: "4px 0 12px" }}>{tr("Maps, characters and DM notes included. Every start is a fresh copy, so each group begins at the beginning.")}</p>
            <div className="shelf">
              {shelf.map((a) => (
                <div key={a.id} className="card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 8 }}>
                  <strong style={{ fontSize: 16.5 }}>{a.name}</strong>
                  <span style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                    {a.lang && <span className="badge" lang={a.lang}>{a.lang === "es" ? tr("Español") : tr("English")}</span>}
                    {a.heroes > 0 && <span className="badge badge-ok">{plural(a.heroes, "hero", "heroes")}</span>}
                    <span className="badge">{plural(a.maps, "map")}</span>
                    {a.by && <span className="badge badge-dm">{tr("by {0}", a.by)}</span>}
                  </span>
                  <span className="muted small shelf-text">{a.description}</span>
                  <div style={{ flex: 1 }} />
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className={`btn ${campaigns.length ? "" : "btn-primary"}`} style={{ flex: 1 }} onClick={() => startAdventure(a)} disabled={!!busy}>
                      {busy === `start:${a.id}` ? tr("Setting the table…") : tr("Start this adventure")}
                    </button>
                    {a.mine && <button className="icon-btn" onClick={() => unshare(a)} title={tr("Take it off the shelf")} aria-label={tr("Take it off the shelf")}>🗑</button>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
        {account && me && <Account me={me} onClose={() => setAccount(false)} />}
      </main>
    </div>
  );
}
