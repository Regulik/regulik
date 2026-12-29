// For tests that never store a bundle. Any write below this path fails.
export const unusedArtifacts = "/dev/null/artifacts";

// Nothing listens there, so validation ends without a verdict.
export const unusedGateway = "http://127.0.0.1:1";
