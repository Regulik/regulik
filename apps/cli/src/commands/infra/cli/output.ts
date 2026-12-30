import type { Failure } from "../control-api/responses.ts";
import type { Reply } from "../control-api/request.ts";
import { createUi, type Terminal } from "../../../shared/infra/cli/ui.ts";

type Formatter<T = unknown> = (data: T, terminal: Terminal) => string;

export type FailureFormatter = (
  error: Failure,
  status: number,
  terminal: Terminal,
) => string;

export function terminal(
  stream: Pick<typeof Deno.stdout, "isTerminal"> = Deno.stdout,
): Terminal {
  if (!stream.isTerminal()) return { columns: Infinity, color: false };

  return { columns: Deno.consoleSize().columns, color: !Deno.noColor };
}

export interface Output {
  print<T>(value: T, format?: Formatter<T>): void;
  fail(message: string, example?: string, detail?: string): void;
  reportResponse<T>(
    reply: Reply<T>,
    format?: Formatter<T>,
    failure?: FailureFormatter,
  ): void;
}

export function createOutput(json: boolean): Output {
  function print<T>(value: T, format?: Formatter<T>): void {
    if (json) {
      console.log(JSON.stringify(value));
      return;
    }

    if (format) {
      console.log(format(value, terminal()));
      return;
    }

    if (Array.isArray(value)) {
      for (const item of value) print(item);
      return;
    }

    if (value && typeof value === "object") {
      for (const [key, field] of Object.entries(value)) {
        if (field && typeof field === "object") print(field);
        else console.log(key + " = " + String(field ?? "-"));
      }
      return;
    }

    console.log(value);
  }

  function fail(message: string, example?: string, detail?: string): void {
    Deno.exitCode = 1;
    console.error(
      json
        ? JSON.stringify({ error: detail ? message + " " + detail : message })
        : createUi(terminal(Deno.stderr)).failure(message, detail, example),
    );
  }

  function reportResponse<T>(
    reply: Reply<T>,
    format?: Formatter<T>,
    failure?: FailureFormatter,
  ): void {
    const { response, error } = reply;
    if (!reply.ok && !json && failure) {
      Deno.exitCode = 1;
      console.error(
        failure(reply.error, response.status, terminal(Deno.stderr)),
      );
      return;
    }

    if (response.status === 401) {
      throw new Error(
        "Unauthorized. Check deploy token or run ruli auth login",
      );
    }

    if (!reply.ok) {
      if (!json || !reply.error.code) {
        return fail("Request failed (HTTP " + response.status + ").");
      }

      Deno.exitCode = 1;
      print(error);
      return;
    }

    print(reply.data, format);
  }

  return { print, fail, reportResponse };
}
