/**
 * Mirrors server MapLinkRules (BE8a-1): https only, no userinfo, max 500 chars,
 * exact host allow-list. Uses URL parsing, no regex on the whole string.
 */
const MAX_MAP_LINK_LENGTH = 500;

export function isAllowedMapLink(value: string): boolean {
  if (value.length > MAX_MAP_LINK_LENGTH) return false;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;

  const host = url.hostname.toLowerCase();
  const path = url.pathname;

  if (host === "maps.app.goo.gl") {
    return path !== "" && path !== "/";
  }

  if (host === "goo.gl") {
    return path.startsWith("/maps");
  }

  if (host === "maps.google.com") {
    return path.startsWith("/maps") || path === "/" || path === "";
  }

  if (host === "google.com" || host === "www.google.com") {
    return path.startsWith("/maps");
  }

  return false;
}
