const privateHeader =
  /^(x-(regulik-|platform-|forwarded-|compatibility-|commit-sha$|deploy-)|cf-|forwarded$|proxy-authorization$)/i;

// Platform and proxy headers must not reach applications.
export function isPrivateHeader(name: string): boolean {
  return privateHeader.test(name);
}
