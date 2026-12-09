"use client";
import { useEffect, useRef } from "react";

export function useReadingAnchor(rows: Array<{ id: string }>) {
  const visited = useRef("");
  useEffect(() => {
    if (!rows.length) return;
    const hash = window.location.hash;
    if (!hash.startsWith("#passage-") || hash === visited.current) return;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      target.scrollIntoView({ block: "start" });
      visited.current = hash;
    });
    return () => cancelAnimationFrame(frame);
  }, [rows]);
}
