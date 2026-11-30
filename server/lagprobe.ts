import { monitorEventLoopDelay } from 'node:perf_hooks';

/** Takt der Messung des Event-Loops (ms) – die Werte unten sind die Verzögerung über diesem Takt */
const RESOLUTION_MS = 10;

/**
 * Messpunkt für den Lasttest (`npm run lasttest`, docs/lasttest.md) – nur mit Umgebungsvariable aktiv:
 *
 *   LAG_PROBE=1      → alle 5 s eine Zeile ins Log
 *   LAG_PROBE=2000   → alle 2 s
 *
 * Zeile: `[lag] {"t":…,"p50":…,"p99":…,"max":…,"cpu":…,"rss":…,"heap":…}` – Verzögerung des Event-Loops in ms
 * (p50/p99/max im Messfenster), CPU in % eines Kerns, Speicher in MB. Ändert nichts am Spiel; ohne Variable passiert nichts.
 * `scripts/lasttest.ts` liest die Zeilen aus dem Log des selbst gestarteten Servers bzw. aus `--laglog=<datei>`.
 */
export function startLagProbe(env = process.env.LAG_PROBE): void {
  if (!env || env === '0') return;
  const every = Number(env) >= 500 ? Number(env) : 5000;
  const h = monitorEventLoopDelay({ resolution: RESOLUTION_MS });
  h.enable();
  let cpu = process.cpuUsage();
  let at = performance.now();
  const lag = (ns: number) => Math.max(0, Math.round((ns / 1e6 - RESOLUTION_MS) * 100) / 100);
  const mb = (b: number) => Math.round(b / 1e5) / 10;
  setInterval(() => {
    const now = performance.now();
    const used = process.cpuUsage(cpu);
    cpu = process.cpuUsage();
    const mem = process.memoryUsage();
    const line = {
      t: Date.now(),
      p50: lag(h.percentile(50)),
      p99: lag(h.percentile(99)),
      max: lag(h.max),
      cpu: Math.round(((used.user + used.system) / 1000 / (now - at)) * 1000) / 10,
      rss: mb(mem.rss),
      heap: mb(mem.heapUsed),
    };
    at = now;
    h.reset();
    console.log(`[lag] ${JSON.stringify(line)}`);
  }, every).unref();
  console.log(`  ⏱️  LAG_PROBE aktiv: alle ${every / 1000} s eine [lag]-Zeile (Event-Loop, CPU, Speicher)`);
}
