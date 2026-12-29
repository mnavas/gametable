"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api, getToken } from "../lib/api";
import { tr } from "../lib/i18n";

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    if (getToken()) router.replace("/campaigns");
    // Nobody has an account yet: go straight to creating the first one.
    else api.house().then((h) => router.replace(h.registration === "first" ? "/register" : "/login")).catch(() => router.replace("/login"));
  }, [router]);
  return <main className="empty" style={{ height: "100vh" }}>{tr("Loading GameTable…")}</main>;
}
