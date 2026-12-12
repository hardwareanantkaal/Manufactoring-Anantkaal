"use client";

import dynamic from "next/dynamic";

// Web Serial and esptool-js only work in the browser.
const FlashStation = dynamic(() => import("@/components/FlashStation"), { ssr: false, loading: () => <div className="text-sm text-slate-500">Loading Flash Station…</div> });

export default function FlashPage() {
  return <FlashStation />;
}
