import { toString } from "mdast-util-to-string";
import remarkMath from "remark-math";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkSmartypants from "remark-smartypants";
import { unified } from "unified";

import { createHeadingSlugger } from "../src/lib/heading-slugs.mjs";
import { parseLiveUpdates } from "../src/lib/live-updates.mjs";

// The page is parsed rather than scanned line by line so that `#` inside a fenced code block (a
// YAML comment, for instance) is not mistaken for a heading. That matters more than it used to:
// the slugger numbers repeated headings, so one phantom heading would shift the `-1`/`-2` suffix
// of every later duplicate. Fences also appear indented inside list items, which no line-based
// fence tracker gets right.
//
// remark-smartypants is part of Astro's default markdown pipeline and it reaches heading text:
// `I have a question... How can I contact you?` renders with a `…`, which github-slugger drops,
// where the literal `...` would have become three hyphens.
const processor = unified().use(remarkParse).use(remarkMath).use(remarkMdx).use(remarkSmartypants);

// Frontmatter is not markdown, and left in place its closing `---` turns the `description:` line
// into a setext heading. Blank it rather than cut it, so the line-based scan below still lines up
// with the file.
const FRONTMATTER_RE = /^---\n[\s\S]*?\n---\n/;

function blankFrontmatter(content) {
  return content.replace(FRONTMATTER_RE, (fm) => fm.replace(/[^\n]/g, " "));
}

// Live blog posts (src/lib/live-updates.mjs) write each update as a `:::live-update{time="…"}`
// directive. The site's pipeline reads those, but this parser has no directive support and would
// read the `{…}` attributes as an MDX expression, so they are blanked before parsing. The opening
// and closing `:::` lines are then plain text, as for Starlight's asides.
const LIVE_UPDATE_ATTRIBUTES_RE = /^(:{3,}live-update)(\{[^}\n]*\})/gm;
const LIVE_POST_RE = /^live:\s*true\s*$/m;

function blankLiveUpdateAttributes(content) {
  return content.replace(LIVE_UPDATE_ATTRIBUTES_RE, (_, name, attributes) => name + " ".repeat(attributes.length));
}

// Explicit anchor targets, used where a heading anchor will not do (mid-list or mid-paragraph link
// targets). Matched against the raw source, because both spellings survive into the HTML and a
// stray extra id only ever loosens the link check.
const SPAN_ANCHOR_RE = /<span id="([^"]+)"><\/span>/;

/**
 * Every anchor id a page offers: one per heading, plus any explicit anchor target.
 *
 * @param {string} content Raw markdown or MDX source.
 * @returns {Set<string>}
 */
export function collectPageAnchors(content) {
  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const source = blankLiveUpdateAttributes(blankFrontmatter(normalized));
  const anchors = new Set();
  const slugHeading = createHeadingSlugger();

  for (const node of headings(processor.runSync(processor.parse(source)))) {
    anchors.add(slugHeading(toString(node)));
  }

  // A live post gets an "Updates" heading at the end, then each update newest first, with its own
  // anchor and its title as a heading. See remarkLiveUpdates in src/lib/live-updates.mjs.
  const frontmatter = normalized.match(FRONTMATTER_RE)?.[0] ?? "";
  if (LIVE_POST_RE.test(frontmatter)) {
    const updates = parseLiveUpdates(normalized.slice(frontmatter.length), "a live post");
    if (updates.length) anchors.add(slugHeading("Updates"));
    for (const update of updates) {
      anchors.add(update.anchor);
      if (update.title) anchors.add(slugHeading(update.title));
    }
  }

  for (const line of source.split("\n")) {
    const span = line.match(SPAN_ANCHOR_RE);
    if (span) anchors.add(span[1]);
  }

  return anchors;
}

/**
 * Heading nodes in document order, which is the order the slugger has to see them in.
 *
 * @param {{type: string, children?: unknown[]}} node
 * @returns {Generator<object>}
 */
function* headings(node) {
  if (node.type === "heading") yield node;
  for (const child of node.children ?? []) {
    yield* headings(child);
  }
}
