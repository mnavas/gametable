"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo, friendlyError, useUI } from "../../components/ui";
import { api, getToken, setToken } from "../../lib/api";
import type { Campaign, User } from "../../lib/types";

/** The free CC BY 4.0 one-shot that ships in the repo (fetched only when the DM asks). */
const ONE_SHOT_URL = "https://raw.githubusercontent.com/mnavas/gametable/main/content/adventures/the-sunless-shrine.zip";
const ONE_SHOT_PAGE = "https://github.com/mnavas/gametable/tree/main/content/adventures";

export default function CampaignsPage() {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [me, setMe] = useState<User | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    (async () => {
      try {
        setMe(await api.me());
        setCampaigns(await api.listCampaigns());
      } catch {
        setToken(null);
        router.push("/login");
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy("create");
    try {
      const c = await api.createCampaign(name.trim());
      router.push(`/campaigns/${c.id}`);
    } catch (err) {
      toast(friendlyError(err, "Couldn't create the campaign."), { kind: "error" });
      setBusy(null);
    }
  };

  const importFile = async (file: File) => {
    if (!/\.zip$/i.test(file.name)) {
      toast(`“${file.name}” isn't a campaign bundle — bundles are .zip files exported from GameTable.`, { kind: "error" });
      return;
    }
    setBusy("import");
    try {
      const c = await api.importBundle(file);
      toast(`Imported · ${c.name}`, { kind: "ok" });
      router.push(`/campaigns/${c.id}`);
    } catch (err) {
      toast(friendlyError(err, "That bundle couldn't be imported."), { kind: "error" });
      setBusy(null);
    }
  };

  const importOneShot = async () => {
    setBusy("oneshot");
    try {
      const res = await fetch(ONE_SHOT_URL);
      if (!res.ok) throw new Error("download");
      const blob = await res.blob();
      const c = await api.importBundle(new File([blob], "the-sunless-shrine.zip", { type: "application/zip" }));
      toast(`Ready to run · ${c.name}`, { kind: "ok" });
      router.push(`/campaigns/${c.id}`);
    } catch (err) {
      setBusy(null);
      const offline = err instanceof Error && (err.message === "download" || /fetch/i.test(err.message));
      toast(
        offline
          ? "Couldn't download the one-shot (no internet?). Grab the .zip from the repo and drop it here."
          : friendlyError(err, "Couldn't import the one-shot."),
        { kind: "error", action: offline ? { label: "Open repo", run: () => window.open(ONE_SHOT_PAGE, "_blank") } : undefined },
      );
    }
  };

  const onExport = async (c: Campaign) => {
    setBusy(`export:${c.id}`);
    try {
      await api.exportBundle(c.id);
      toast(`Exported · ${c.name} — check your downloads`, { kind: "ok" });
    } catch (err) {
      toast(friendlyError(err, "Export failed."), { kind: "error" });
    } finally {
      setBusy(null);
    }
  };

  const onDelete = async (c: Campaign) => {
    const ok = await confirm({
      title: `Delete “${c.name}”?`,
      body: (
        <>
          Every map, creature, note and image in it is removed for good, and its table link stops working.{" "}
          <strong>Export it first</strong> if you might want it back.
        </>
      ),
      confirmLabel: "Delete campaign",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteCampaign(c.id);
      setCampaigns((prev) => prev.filter((x) => x.id !== c.id));
      toast(`Deleted · ${c.name}`);
    } catch (err) {
      toast(friendlyError(err, "Couldn't delete the campaign."), { kind: "error" });
    }
  };

  const logout = () => {
    setToken(null);
    router.push("/login");
  };

  if (loading) return <main className="empty" style={{ height: "100vh" }}>Loading your campaigns…</main>;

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
      <header style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 20px", borderBottom: "1px solid var(--line)", background: "var(--surface)" }}>
        <Logo size={26} />
        <strong style={{ fontSize: 16 }}>GameTable</strong>
        <div style={{ flex: 1 }} />
        <span className="muted small">{me?.display_name}</span>
        <button className="btn btn-ghost btn-sm" onClick={logout}>Log out</button>
      </header>

      <main style={{ maxWidth: 860, margin: "0 auto", padding: "32px 20px 60px" }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 26 }}>Your campaigns</h1>
            <p className="muted" style={{ margin: "6px 0 0" }}>Open one to run the table. Build at home, export a .zip, import it anywhere.</p>
          </div>
          <input ref={fileRef} type="file" accept=".zip,application/zip" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importFile(f); }} />
          <button className="btn" onClick={() => fileRef.current?.click()} disabled={!!busy} title="Import a .zip campaign bundle (or drop it anywhere on this page)">
            {busy === "import" ? "Importing…" : "⬆ Import bundle"}
          </button>
        </div>

        <form onSubmit={create} className="card" style={{ display: "flex", gap: 8, padding: 10, marginTop: 20 }}>
          <input className="input input-lg" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name a new campaign — e.g. Curse of the Hollow King" style={{ flex: 1 }} autoFocus={campaigns.length === 0} />
          <button className="btn btn-primary btn-lg" disabled={!name.trim() || busy === "create"}>
            {busy === "create" ? "Creating…" : "Create campaign"}
          </button>
        </form>

        {campaigns.length === 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 22 }}>
            <div className="card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 10, borderColor: "rgba(99,102,241,.45)" }}>
              <span style={{ fontSize: 30 }}>🕯</span>
              <strong style={{ fontSize: 17 }}>Try the free one-shot</strong>
              <span className="muted small">
                <em>The Sunless Shrine</em> — a ready-to-run 2–3 hour D&amp;D 5e adventure with an illustrated map, tokens,
                four pre-made heroes and full DM notes. CC BY 4.0.
              </span>
              <div style={{ flex: 1 }} />
              <button className="btn btn-primary" onClick={importOneShot} disabled={!!busy}>
                {busy === "oneshot" ? "Downloading & importing…" : "Add The Sunless Shrine"}
              </button>
            </div>
            <button
              className={`card dropzone ${dragOver ? "over" : ""}`}
              onClick={() => fileRef.current?.click()}
              style={{ padding: 22, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, color: "var(--muted)", textAlign: "center" }}
            >
              <span style={{ fontSize: 30 }}>📦</span>
              <strong style={{ color: "var(--text)", fontSize: 17 }}>Have a campaign bundle?</strong>
              <span className="small">Drop the .zip here, or click to choose it.</span>
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10, marginTop: 22 }}>
            {dragOver && (
              <div className="dropzone over empty" style={{ padding: 18 }}>Drop the .zip to import it as a new campaign</div>
            )}
            {campaigns.map((c) => (
              <div key={c.id} className="card campaign-card" style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 14px 14px 18px" }}>
                <Link href={`/campaigns/${c.id}`} style={{ flex: 1, minWidth: 0, color: "inherit", textDecoration: "none" }}>
                  <strong style={{ fontSize: 16.5 }}>{c.name}</strong>
                  <div className="muted small" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", marginTop: 2 }}>
                    {c.description || "No description"}
                  </div>
                  <div className="faint" style={{ fontSize: 11.5, marginTop: 4 }}>Created {new Date(c.created_at).toLocaleDateString()}</div>
                </Link>
                <button className="btn btn-sm btn-ghost" onClick={() => onExport(c)} disabled={busy === `export:${c.id}`} title="Download as a .zip bundle">
                  {busy === `export:${c.id}` ? "Exporting…" : "⬇ Export"}
                </button>
                <button className="icon-btn" onClick={() => onDelete(c)} title="Delete campaign">🗑</button>
                <Link href={`/campaigns/${c.id}`} className="btn btn-primary">Open</Link>
              </div>
            ))}
            <p className="faint small" style={{ textAlign: "center", marginTop: 8 }}>
              Want the free one-shot?{" "}
              <button className="btn btn-ghost btn-sm" onClick={importOneShot} disabled={!!busy} style={{ color: "var(--accent-text)" }}>
                {busy === "oneshot" ? "Importing…" : "Add The Sunless Shrine"}
              </button>
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
