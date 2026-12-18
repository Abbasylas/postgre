import { runWorker } from "./worker";

const signal = { stopped: false };
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { signal.stopped = true; });

runWorker({ signal }).then(
  () => process.exit(0),
  (e: unknown) => {
    process.stderr.write(`rehearsal worker not started: ${e instanceof Error ? e.message : "unknown error"}\n`);
    process.exit(1);
  },
);
