import { Agent, request } from "node:http";

const agent = new Agent({ keepAlive: true, maxSockets: 64 });

export interface Reply {
  readonly ok: boolean;
  readonly ms: number;
  // Why a request failed: a status code or a socket error code.
  readonly failure?: string | undefined;
}

export function get(
  port: number,
  host: string,
  expected: string,
  timeout = 10_000,
): Promise<Reply> {
  const started = performance.now();

  return new Promise((resolve) => {
    const done = (failure?: string) =>
      resolve({
        ok: failure === undefined,
        ms: performance.now() - started,
        failure,
      });
    const req = request(
      { host: "127.0.0.1", port, headers: { host }, timeout, agent },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => body += chunk);
        res.on("end", () => {
          if (res.statusCode !== 200) done("status-" + res.statusCode);
          else done(body.includes(expected) ? undefined : "wrong-body");
        });
        res.on("error", () => done("response-error"));
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on(
      "error",
      (error: NodeJS.ErrnoException) => done(error.code ?? error.message),
    );
    req.end();
  });
}

export interface Percentiles {
  readonly count: number;
  readonly p50: number | null;
  readonly p95: number | null;
  readonly p99: number | null;
}

export function percentiles(values: number[]): Percentiles {
  const sorted = values.toSorted((a, b) => a - b);
  const at = (p: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? null;

  return { count: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}
