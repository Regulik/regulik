import * as v from "valibot";

export const installationRevision = v.pipe(
  v.number(),
  v.safeInteger(),
  v.minValue(1),
  v.brand("InstallationRevision"),
);

export type InstallationRevision = v.InferOutput<typeof installationRevision>;

export const installationView = v.strictObject({
  controlOrigin: v.string(),
  applicationsDomain: v.string(),
  exampleApplicationUrl: v.string(),
  dnsStatus: v.picklist(["unverified"]),
  tlsStatus: v.picklist(["unverified"]),
  revision: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
});

export type InstallationView = v.InferOutput<typeof installationView>;

export const updateInstallationInput = v.strictObject({
  controlOrigin: v.optional(v.string()),
  applicationsDomain: v.optional(v.string()),
  revision: installationRevision,
});
