"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};
const DAY = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });

/** Date line + "Good morning / afternoon / evening, <name>" in the reader's own time zone. */
export function Greeting({ firstName }: { firstName: string }) {
  // Server render has no time zone → neutral text, then the browser fills in its own time
  const now = useSyncExternalStore(noop, () => new Date().toDateString() + "|" + new Date().getHours(), () => null);
  const hour = now ? Number(now.split("|")[1]) : null;
  const greeting = hour === null ? "Welcome back" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  return (
    <div>
      <p className="meta min-h-5">{now ? DAY.format(new Date()) : ""}</p>
      <h1 className="h1 mt-1">
        {greeting}
        {firstName ? `, ${firstName}` : ""}
      </h1>
    </div>
  );
}
