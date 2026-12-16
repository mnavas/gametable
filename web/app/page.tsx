"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { getToken } from "../lib/api";

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    router.replace(getToken() ? "/campaigns" : "/login");
  }, [router]);
  return <main className="empty" style={{ height: "100vh" }}>Loading GameTable…</main>;
}
