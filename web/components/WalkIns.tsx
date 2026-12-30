"use client";

import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { tr } from "../lib/i18n";
import type { Campaign, House } from "../lib/types";
import TableAsk from "./TableAsk";
import { friendlyError, useUI } from "./ui";

/** Open this table to people who walk in: it appears on "Tables tonight". */
export default function WalkIns({ campaign, onChange }: { campaign: Campaign; onChange: (c: Campaign) => void }) {
  const { toast } = useUI();
  const [house, setHouse] = useState<House | null>(null);
  const [info, setInfo] = useState(campaign.table_info);
  useEffect(() => {
    api.house().then(setHouse).catch(() => undefined);
  }, []);

  async function save(data: Partial<Campaign>) {
    try {
      onChange(await api.updateCampaign(campaign.id, data));
    } catch (err) {
      toast(friendlyError(err, tr("Couldn't save that.")), { kind: "error" });
    }
  }
  const field = (k: "when" | "level" | "blurb", label: string, placeholder: string, max: number) => (
    <input
      className="input input-sm" value={info[k]} maxLength={max} placeholder={placeholder} aria-label={label} title={label} style={{ width: "100%" }}
      onChange={(e) => setInfo({ ...info, [k]: e.target.value })}
      onBlur={() => info[k] !== campaign.table_info[k] && void save({ table_info: info })}
    />
  );

  if (house?.tavern)
    return (
      <>
        <TableAsk campaignId={campaign.id} />
        <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
          {field("level", tr("For whom"), tr("e.g. Beginners welcome"), 60)}
          {field("blurb", tr("About tonight"), tr("One line about tonight's adventure"), 400)}
        </div>
      </>
    );
  if (!house?.board) return null;

  return (
    <div className="walk">
      <label className="switch">
        <input type="checkbox" checked={campaign.table_open} onChange={(e) => void save({ table_open: e.target.checked, table_info: info })} />
        <span><b>{tr("Open to anyone who walks in")}</b></span>
      </label>
      <p className="muted small" style={{ margin: "2px 0 0" }}>
        {tr("Your table appears on")} <a href="/tonight" target="_blank" rel="noreferrer">{tr("Tables tonight")}</a>. {tr("People pick a free character from their phone.")}
      </p>
      {campaign.table_open && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 8 }}>
          {field("when", tr("When"), tr("When, e.g. 19:30"), 60)}
          {field("level", tr("For whom"), tr("e.g. Beginners welcome"), 60)}
          <div style={{ gridColumn: "1 / -1" }}>{field("blurb", tr("About tonight"), tr("One line about tonight's adventure"), 400)}</div>
        </div>
      )}
    </div>
  );
}
