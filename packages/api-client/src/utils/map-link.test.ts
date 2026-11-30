import { describe, expect, it } from "vitest";
import { isAllowedMapLink } from "./map-link";

const allowed = [
  "https://www.google.com/maps/place/Lahore",
  "https://google.com/maps?q=Lahore",
  "https://maps.google.com/?q=Lahore",
  "https://maps.app.goo.gl/abc123",
  "https://goo.gl/maps/abc123",
];

const rejected = [
  "http://www.google.com/maps/place/Lahore",
  "https://evil.test/maps",
  "https://google.com.evil.test/maps?q=x",
  "https://evilgoogle.com/maps?q=x",
  "https://user:pass@maps.app.goo.gl/abc123",
  "javascript:alert(1)",
  "data:text/html,hello",
  "https://google.com/search?q=Lahore",
  "https://goo.gl/notmaps/abc123",
  `https://www.google.com/maps/${"a".repeat(500)}`,
];

describe("isAllowedMapLink", () => {
  it.each(allowed)("accepts %s", (value) => {
    expect(isAllowedMapLink(value)).toBe(true);
  });

  it.each(rejected)("rejects %s", (value) => {
    expect(isAllowedMapLink(value)).toBe(false);
  });
});
