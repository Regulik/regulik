import * as v from "valibot";
import {
  type AuthSecret,
  authSecret,
} from "../../../apps/control/src/operator/domain/auth.ts";
import {
  type ControlOrigin,
  controlOrigin,
} from "../../../apps/control/src/shared/domain/origin.ts";

export function authConfig(
  origin: string,
  secret: string,
): { origin: ControlOrigin; secret: AuthSecret } {
  return {
    origin: v.parse(controlOrigin, origin),
    secret: v.parse(authSecret, secret),
  };
}
