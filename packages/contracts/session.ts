import * as v from "valibot";
import { installationView } from "./installation.ts";

export const signedIn = v.strictObject({
  status: v.literal("authenticated"),
  firstLogin: v.boolean(),
  installation: installationView,
});

export const signedOut = v.strictObject({ success: v.literal(true) });
