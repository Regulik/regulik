import * as v from "valibot";
import type { InstallationService } from "../../../installation/service/installation.ts";
import type { CompleteLoginError } from "../../../installation/service/setup.ts";
import {
  type ControlOrigin,
  originUrl,
} from "../../../shared/domain/origin.ts";
import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import {
  type SessionToken,
  sessionToken,
  signInInput,
} from "../../domain/auth.ts";
import type { OperatorAuthProvider } from "../auth/auth-by-origin.ts";
import type { OperatorAuth } from "../auth/better-auth.ts";
import { authError } from "./auth-error.ts";

type SessionAuth = Pick<OperatorAuthProvider, "forOrigin" | "revokeSession">;

type SessionInstallation = Pick<
  InstallationService,
  "current" | "signInOrigin" | "completeLogin"
>;

function loginFailure(error: CompleteLoginError): Response {
  switch (error) {
    case "origin_required":
      return errorResponse("forbidden");
    case "domain_required":
      return errorResponse("applications_domain_required");
    case "origin_conflict":
    case "application_hostname_conflict":
      return errorResponse("installation_origin_conflict");
  }
}

async function readSignInInput(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return undefined;
  }

  const parsed = v.safeParse(signInInput, body);
  return parsed.success ? parsed.output : undefined;
}

export class OperatorSessions {
  readonly #auth: SessionAuth;
  readonly #installation: SessionInstallation;
  readonly #fallbackAuth: OperatorAuth;

  constructor(
    auth: SessionAuth,
    installation: SessionInstallation,
    fallbackAuth: OperatorAuth,
  ) {
    this.#auth = auth;
    this.#installation = installation;
    this.#fallbackAuth = fallbackAuth;
  }

  async signIn(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const decision = this.#installation.signInOrigin({
      host: request.headers.get("host") ?? url.host,
      forwardedProto: request.headers.get("x-forwarded-proto"),
      originHeader: request.headers.get("origin"),
    });
    if ("error" in decision) return errorResponse("forbidden");

    const mediaType = request.headers.get("content-type")?.split(";", 1)[0];
    if (mediaType?.trim().toLowerCase() !== "application/json") {
      return errorResponse("unsupported_format");
    }

    const input = await readSignInInput(request);
    if (!input) return errorResponse("invalid-request");

    const { origin } = decision;
    const auth = this.#auth.forOrigin(origin);
    const baseUrl = originUrl(origin);
    const headers = new Headers(request.headers);
    headers.set("host", origin);
    headers.delete("content-length");

    const response = await auth.handler(
      new Request(baseUrl + url.pathname + url.search, {
        method: "POST",
        headers,
        body: JSON.stringify(input),
      }),
    );
    if (!response.ok) return authError(response);

    return await this.#completeSignIn(origin, response);
  }

  async signOut(request: Request): Promise<Response> {
    const auth = this.#currentAuth() ?? this.#fallbackAuth;
    const response = await auth.handler(request);
    if (!response.ok) return authError(response);

    // Better Auth clears cookies even when deleting the stored session fails.
    const remaining = await auth.api.getSession({
      headers: request.headers,
      query: { disableCookieCache: true, disableRefresh: true },
    });
    if (!remaining) return response;

    await response.body?.cancel();
    return errorResponse("auth-unavailable");
  }

  async getSession(request: Request): Promise<Response> {
    const auth = this.#currentAuth();
    if (!auth) return errorResponse("unauthorized");

    const result = await auth.api.getSession({ headers: request.headers });
    if (!result) return errorResponse("unauthorized");

    return Response.json(
      {
        user: { email: result.user.email },
        session: { expiresAt: result.session.expiresAt },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  // Only the HttpOnly cookie should carry the operator credential, and only
  // after installation settings are fixed for the verified administrator.
  async #completeSignIn(
    origin: ControlOrigin,
    response: Response,
  ): Promise<Response> {
    const cookies = response.headers.getSetCookie();
    await response.body?.cancel();

    const session = await this.#sessionFromCookies(origin, cookies);
    if (!session) return errorResponse("auth-unavailable");

    const token = v.parse(sessionToken, session.session.token);
    if (session.user.role !== "admin") {
      return this.#rejectSignIn(token, errorResponse("forbidden"));
    }

    const completed = this.#installation.completeLogin(origin);
    if ("error" in completed) {
      return this.#rejectSignIn(token, loginFailure(completed.error));
    }

    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const cookie of cookies) {
      headers.append("Set-Cookie", cookie);
    }

    return Response.json(
      {
        status: "authenticated",
        firstLogin: completed.firstLogin,
        installation: completed.installation,
      },
      { headers },
    );
  }

  async #sessionFromCookies(origin: ControlOrigin, cookies: string[]) {
    const cookie = cookies
      .map((value) => value.split(";")[0])
      .filter(Boolean)
      .join("; ");
    if (!cookie) return null;

    return await this.#auth.forOrigin(origin).api.getSession({
      headers: new Headers({ cookie, origin: originUrl(origin) }),
      query: { disableCookieCache: true, disableRefresh: true },
    });
  }

  #currentAuth(): OperatorAuth | undefined {
    const current = this.#installation.current();
    return current && this.#auth.forOrigin(current.controlOrigin);
  }

  // A rejected sign-in must not leave a usable session behind.
  #rejectSignIn(token: SessionToken, rejection: Response): Response {
    try {
      this.#auth.revokeSession(token);
    } catch {
      return errorResponse("auth-unavailable");
    }

    return rejection;
  }
}
