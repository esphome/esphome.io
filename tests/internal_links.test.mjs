import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { needsTrailingSlash, withTrailingSlash } from "../src/lib/internal-links.mjs";

describe("needsTrailingSlash", () => {
  test("flags a site-relative page link without the slash", () => {
    assert.equal(needsTrailingSlash("/components/wifi"), true);
    assert.equal(needsTrailingSlash("/changelog/2025.10.0"), true);
  });

  test("flags a site-relative page link whose anchor follows a slash-less path", () => {
    assert.equal(needsTrailingSlash("/components/wifi#manual-ips"), true);
    assert.equal(needsTrailingSlash("/guides/configuration-types#id"), true);
  });

  test("flags version-numbered pages, whose dotted last segment is not a file extension", () => {
    assert.equal(needsTrailingSlash("/changelog/2025.10.0#changes"), true);
  });

  test("accepts a link that already has the slash", () => {
    assert.equal(needsTrailingSlash("/components/wifi/#manual-ips"), false);
    assert.equal(needsTrailingSlash("/#buy"), false);
  });

  test("accepts a link without an anchor that already has the slash", () => {
    assert.equal(needsTrailingSlash("/components/wifi/"), false);
    assert.equal(needsTrailingSlash("/"), false);
  });

  test("ignores a bare in-page anchor, which is not a site-relative path", () => {
    assert.equal(needsTrailingSlash("#configuration-variables"), false);
  });

  test("ignores external and protocol-relative URLs", () => {
    assert.equal(needsTrailingSlash("https://example.com/docs#section"), false);
    assert.equal(needsTrailingSlash("//example.com/docs#section"), false);
  });

  test("ignores relative links", () => {
    assert.equal(needsTrailingSlash("wifi#manual-ips"), false);
  });

  test("ignores paths carrying a query string", () => {
    assert.equal(needsTrailingSlash("/search?q=wifi#results"), false);
    assert.equal(needsTrailingSlash("/projects?type=bluetooth"), false);
  });

  test("ignores file and legacy .html paths", () => {
    assert.equal(needsTrailingSlash("/components/esphome.html#node-name"), false);
    assert.equal(needsTrailingSlash("/images/badge.SVG#icon"), false);
    assert.equal(needsTrailingSlash("/files/firmware.bin#part"), false);
    assert.equal(needsTrailingSlash("/images/badge.svg"), false);
    assert.equal(needsTrailingSlash("/components/esphome.html"), false);
  });

  test("flags a dotted segment whose extension is not a known file type", () => {
    assert.equal(needsTrailingSlash("/components/foo.bar#baz"), true);
  });

  test("flags a path whose last segment starts with a dot", () => {
    // A leading dot does not introduce an extension, even when what follows it is one, so this
    // stays a page link rather than being mistaken for a file.
    assert.equal(needsTrailingSlash("/guides/.html#section"), true);
    assert.equal(needsTrailingSlash("/guides/.hidden#section"), true);
  });
});

describe("withTrailingSlash", () => {
  test("appends the slash to a link without an anchor", () => {
    assert.equal(withTrailingSlash("/components/wifi"), "/components/wifi/");
  });

  test("inserts the slash before the anchor", () => {
    assert.equal(withTrailingSlash("/components/wifi#manual-ips"), "/components/wifi/#manual-ips");
  });

  test("leaves every other link untouched", () => {
    assert.equal(withTrailingSlash("/components/wifi/#manual-ips"), "/components/wifi/#manual-ips");
    assert.equal(withTrailingSlash("/components/wifi/"), "/components/wifi/");
    assert.equal(withTrailingSlash("/images/badge.svg"), "/images/badge.svg");
    assert.equal(withTrailingSlash("#configuration-variables"), "#configuration-variables");
    assert.equal(withTrailingSlash("https://example.com/docs#section"), "https://example.com/docs#section");
  });
});
