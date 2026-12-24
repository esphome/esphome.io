import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { collectPageAnchors } from "../script/heading-anchors.mjs";
import { createHeadingSlugger } from "../src/lib/heading-slugs.mjs";

const anchors = (content) => [...collectPageAnchors(content)];

describe("createHeadingSlugger", () => {
  test("maps dots to hyphens so automation names stay readable", () => {
    assert.equal(createHeadingSlugger()("`light.turn_on` Action"), "light-turn_on-action");
  });

  test("a dot followed by a space yields two hyphens, as the renderer does", () => {
    assert.equal(createHeadingSlugger()("2. Web Server Authentication"), "2--web-server-authentication");
  });

  test("numbers repeated headings within one page", () => {
    const slug = createHeadingSlugger();
    assert.deepEqual(["Configuration Variables", "Configuration Variables", "Configuration Variables"].map(slug), [
      "configuration-variables",
      "configuration-variables-1",
      "configuration-variables-2",
    ]);
  });

  test("a fresh slugger starts the numbering over", () => {
    assert.equal(createHeadingSlugger()("Configuration Variables"), "configuration-variables");
    assert.equal(createHeadingSlugger()("Configuration Variables"), "configuration-variables");
  });
});

describe("collectPageAnchors", () => {
  test("slugs headings at every level, in document order", () => {
    assert.deepEqual(anchors("# Top\n\n## Middle\n\n###### Deep\n"), ["top", "middle", "deep"]);
  });

  test("uses the rendered text of a heading, not its markdown", () => {
    assert.deepEqual(anchors("## `uart.write` Action\n"), ["uart-write-action"]);
    assert.deepEqual(anchors("## [Home Assistant Yellow](https://home-assistant.io/yellow)\n"), [
      "home-assistant-yellow",
    ]);
    assert.deepEqual(anchors("## **Bold** and *italic*\n"), ["bold-and-italic"]);
  });

  test("ignores frontmatter, whose closing --- would otherwise make a setext heading", () => {
    assert.deepEqual(anchors('---\ntitle: "Web Server"\ndescription: "Serves a page"\n---\n\n## Real\n'), ["real"]);
  });

  test("tolerates a BOM and CRLF line endings", () => {
    assert.deepEqual(anchors('﻿---\r\ntitle: "T"\r\n---\r\n\r\n## Real\r\n'), ["real"]);
  });

  test("applies smartypants, as the site's markdown pipeline does", () => {
    // `...` renders as a single `…`, which github-slugger drops; the literal dots would have
    // become three hyphens.
    assert.deepEqual(anchors("## I have a question... How can I contact you?\n"), [
      "i-have-a-question-how-can-i-contact-you",
    ]);
  });

  test("ignores # inside a fenced code block", () => {
    assert.deepEqual(anchors("## Real\n\n```yaml\n# Not a heading\nsensor:\n```\n"), ["real"]);
  });

  test("ignores a fence indented inside a list item", () => {
    const content = ["## Before", "", "- ```yaml", "  # pins", "  ```", "", "## After", ""].join("\n");
    assert.deepEqual(anchors(content), ["before", "after"]);
  });

  test("finds a heading nested in a list item or blockquote", () => {
    assert.deepEqual(anchors("- ## In A List\n"), ["in-a-list"]);
    assert.deepEqual(anchors("> ## Quoted\n"), ["quoted"]);
  });

  test("numbers repeated headings the way the renderer does", () => {
    assert.deepEqual(anchors("## Setup\n\n## Setup\n"), ["setup", "setup-1"]);
  });

  test("collects explicit span anchor targets alongside headings", () => {
    assert.deepEqual(anchors('<span id="base_time_config"></span>\n\n## Base Time Configuration\n'), [
      "base-time-configuration",
      "base_time_config",
    ]);
  });

  test("returns nothing for a page with no headings or anchors", () => {
    assert.deepEqual(anchors("Just a paragraph.\n\n---\n"), []);
  });

  describe("live blog posts", () => {
    const livePost = (body) => `---\ntitle: Incident\nlive: true\n---\n\n${body}`;

    test("adds the Updates heading, each update's anchor and its title, newest first", () => {
      const page = livePost(
        [
          "## What happened",
          "",
          ':::live-update{time="2026-12-14T10:00:00Z" title="First"}',
          "One.",
          ":::",
          "",
          ':::live-update{time="2026-12-14T12:30:45Z"}',
          "Two, without a title.",
          ":::",
          "",
        ].join("\n"),
      );
      assert.deepEqual(anchors(page), [
        "what-happened",
        "updates",
        "update-20261214-123045",
        "update-20261214-100000",
        "first",
      ]);
    });

    test("adds nothing more to a live post with no updates yet", () => {
      assert.deepEqual(anchors(livePost("## What happened\n")), ["what-happened"]);
    });

    test("names the file when update blocks are on a page that is not live", () => {
      const page = '## Example\n\n:::live-update{time="2026-12-14T10:00:00Z" title="First"}\nOne.\n:::\n';
      assert.throws(
        () => collectPageAnchors(page, "blog/example.md"),
        /blog\/example\.md: live-update blocks need live: true/,
      );
    });

    for (const spelling of ["live: True", '"live": true', "live: true # ongoing"]) {
      test(`recognizes ${spelling} as a live post`, () => {
        const page = `---\ntitle: Incident\n${spelling}\n---\n\n:::live-update{time="2026-12-14T10:00:00Z"}\nOne.\n:::\n`;
        assert.deepEqual(anchors(page), ["updates", "update-20261214-100000"]);
      });
    }

    test("treats invalid frontmatter as not live", () => {
      assert.deepEqual(anchors("---\nlive: [\n---\n\n## Heading\n"), ["heading"]);
    });

    test("reads math in a live MDX post", () => {
      const page = livePost(
        ':::live-update{time="2026-12-14T10:00:00Z"}\nHalf is $\\frac{\\text{raw count}}{2}$.\n:::\n',
      );
      assert.deepEqual(anchors(page), ["updates", "update-20261214-100000"]);
    });

    test("recognizes live: true with a YAML comment", () => {
      const page =
        '---\ntitle: Incident\nlive: true # ongoing\n---\n\n:::live-update{time="2026-12-14T10:00:00Z"}\nOne.\n:::\n';
      assert.deepEqual(anchors(page), ["updates", "update-20261214-100000"]);
    });

    test("numbers repeated headings in the order the timeline renders them", () => {
      const page = livePost(
        [
          ':::live-update{time="2026-12-14T10:00:00Z" title="Status"}',
          "### Status",
          ":::",
          "",
          ':::live-update{time="2026-12-14T12:00:00Z" title="Status"}',
          "Two.",
          ":::",
          "",
        ].join("\n"),
      );
      assert.deepEqual(anchors(page), [
        "updates",
        "update-20261214-120000",
        "status",
        "update-20261214-100000",
        "status-1",
        "status-2",
      ]);
    });

    test("ignores update examples in code blocks", () => {
      const page = livePost('```md\n:::live-update{time="2026-12-14T10:00:00Z"}\nExample.\n:::\n```\n');
      assert.deepEqual(anchors(page), []);
    });
  });
});
