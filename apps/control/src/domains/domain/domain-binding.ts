import * as v from "valibot";
import { domainState } from "../../../../../packages/contracts/application.ts";
import {
  hostname,
  revision,
  routeManifest,
} from "../../../../../packages/contracts/route-manifest.ts";

export const domainBindingId = v.pipe(
  v.string(),
  v.regex(/^[A-Za-z0-9_-]{1,128}$/),
  v.brand("DomainBindingId"),
);

export type DomainBindingId = v.InferOutput<typeof domainBindingId>;

export const domainBinding = v.object({
  id: domainBindingId,
  applicationId: routeManifest.entries.applicationId,
  hostname,
  kind: v.picklist(["primary", "custom"]),
  state: domainState,
  revision,
  createdAt: v.date(),
});

export type DomainBinding = v.InferOutput<typeof domainBinding>;
