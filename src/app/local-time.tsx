"use client";
import { useSyncExternalStore } from "react";
const subscribe = () => () => {};
const local = () => true,
  server = () => false;
export function LocalTime({ date }: { date: Date }) {
  const browser = useSyncExternalStore(subscribe, local, server);
  const utc = date.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  return (
    <time dateTime={date.toISOString()} title={utc}>
      {browser
        ? date.toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
            timeZoneName: "short",
          })
        : utc}
    </time>
  );
}
