"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError } from "@/lib/api";

/** Runs an async mutation with pending/error state, then refreshes server data. */
export function useAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
  async function run<T>(fn: () => Promise<T>, opts: { refresh?: boolean } = { refresh: true }): Promise<T | undefined> {
    setPending(true);
    setError(null);
    try {
      const out = await fn();
      if (opts.refresh !== false) router.refresh();
      return out;
    } catch (e) {
      setError(e instanceof ApiError ? { message: e.message, code: e.code } : { message: "Unexpected error.", code: "CLIENT" });
      return undefined;
    } finally {
      setPending(false);
    }
  }
  return { run, pending, error, setError, router };
}
