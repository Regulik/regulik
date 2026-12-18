import { errorResponse } from "../error-response.ts";
import { unavailable } from "../runtime/failure.ts";
import * as v from "valibot";
import { hostname } from "../../../../packages/contracts/route-manifest.ts";
import { active, type Bindings, readRoute } from "../runtime/index.ts";

export function normalizeHost(value: string): string | null {
  const [name, port, ...rest] = value.toLowerCase().split(":");

  if (
    rest.length ||
    (port !== undefined && (!/^\d{1,5}$/.test(port) || Number(port) > 65535))
  ) return null;

  const result = v.safeParse(hostname, name?.replace(/\.$/, ""));

  return result.success ? result.output : null;
}

const privateHeader =
  /^(x-(regulik-|platform-|forwarded-|compatibility-|commit-sha$|deploy-)|cf-|forwarded$|proxy-authorization$)/i;

export async function dispatch(
  request: Request,
  env: Bindings,
): Promise<Response> {
  const host = normalizeHost(request.headers.get("host") ?? "");
  if (!host) return errorResponse("not-found");

  const result = await readRoute(env, host);

  if (result.kind !== "found") return errorResponse(result.kind);

  const forwarded = new Request(request);
  const remove: string[] = [];

  forwarded.headers.forEach((_, name) => {
    if (privateHeader.test(name)) remove.push(name);
  });

  for (const name of remove) forwarded.headers.delete(name);

  const response = await active(env, result.route).fetch(forwarded).catch(
    unavailable,
  );

  return response === "unavailable" ? errorResponse(response) : response;
}
