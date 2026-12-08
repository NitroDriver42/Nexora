"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export type EnvironmentMode = "test" | "production";

export default function EnvironmentSwitch({ initial = "test" }: { initial?: EnvironmentMode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<EnvironmentMode>(() => {
    if (typeof window === "undefined") return initial;
    const urlMode = new URLSearchParams(window.location.search).get("env");
    const cookieMode = document.cookie.split("; ").find((item) => item.startsWith("nexora_environment="))?.split("=")[1];
    return urlMode === "production" ? "production" : urlMode === "test" ? "test" : cookieMode === "production" ? "production" : initial;
  });

  const select = (next: EnvironmentMode) => {
    setMode(next);
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `nexora_environment=${next}; path=/; max-age=31536000; samesite=lax${secure}`;
    const nextParams = new URLSearchParams(searchParams.toString());
    nextParams.set("env", next);
    router.push(`${window.location.pathname}?${nextParams.toString()}`);
  };

  return (
    <div className="flex items-center gap-1 rounded-md border border-ln bg-bg p-1" aria-label="Omgeving kiezen">
      <button type="button" onClick={() => select("test")} className={`rounded px-2 py-1 text-xs ${mode === "test" ? "bg-acs font-bold text-ac" : "text-mu"}`}>Test</button>
      <button type="button" onClick={() => select("production")} className={`rounded px-2 py-1 text-xs ${mode === "production" ? "bg-acs font-bold text-ac" : "text-mu"}`}>Productie</button>
    </div>
  );
}
