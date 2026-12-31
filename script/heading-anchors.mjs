import { toString } from "mdast-util-to-string";
import remarkDirective from "remark-directive";
import remarkMath from "remark-math";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkSmartypants from "remark-smartypants";
import { unified } from "unified";
import { parse as parseYaml } from "yaml";

import { createHeadingSlugger } from "../src/lib/heading-slugs.mjs";
import { remarkLiveUpdates } from "../src/lib/live-updates.mjs";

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
// directive. Pages that use them are parsed with directive support, and then the site's own
// transform (remarkLiveUpdates) moves the updates into the timeline. So the headings are seen in
// the order the page renders them, with the "Updates" heading, each update title and each
// update's anchor. Other pages skip directive parsing, as before.
const liveProcessor = unified()
  .use(remarkParse)
  .use(remarkMath)
  .use(remarkMdx)
  .use(remarkDirective)
  .use(remarkSmartypants)
  .use(remarkLiveUpdates);
const LIVE_UPDATE_RE = /^:{3,}live-update\b/m;

/** Whether the frontmatter sets `live: true`, read as YAML, as Astro reads it. */
function isLivePost(frontmatter) {
  try {
    return parseYaml(frontmatter.slice(4, -4))?.live === true;
  } catch {
    // Invalid YAML fails the site build with its own error.
    return false;
  }
}

// Explicit anchor targets, used where a heading anchor will not do (mid-list or mid-paragraph link
// targets). Matched against the raw source, because both spellings survive into the HTML and a
// stray extra id only ever loosens the link check.
const SPAN_ANCHOR_RE = /<span id="([^"]+)"><\/span>/;

/**
 * Every anchor id a page offers: one per heading, plus any explicit anchor target.
 *
 * @param {string} content Raw markdown or MDX source.
 * @param {string} [path] The page's file, named in errors from live update blocks.
 * @returns {Set<string>}
 */
export function collectPageAnchors(content, path = "a page") {
  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const source = blankFrontmatter(normalized);
  const anchors = new Set();
  const slugHeading = createHeadingSlugger();

  const frontmatter = normalized.match(FRONTMATTER_RE)?.[0] ?? "";
  const live = isLivePost(frontmatter);
  let tree;
  if (live || LIVE_UPDATE_RE.test(source)) {
    // remarkLiveUpdates reads the frontmatter from here, as in Astro, and names the file in errors.
    const file = { path, data: { astro: { frontmatter: { live } } } };
    tree = liveProcessor.runSync(liveProcessor.parse(source), file);
  } else {
    tree = processor.runSync(processor.parse(source));
  }

  for (const node of walk(tree)) {
    if (node.type === "heading") anchors.add(slugHeading(toString(node)));
    const id = node.data?.hProperties?.id;
    if (id) anchors.add(id);
  }

  for (const line of source.split("\n")) {
    const span = line.match(SPAN_ANCHOR_RE);
    if (span) anchors.add(span[1]);
  }

  return anchors;
}

/**
 * Every node in document order, which is the order the slugger has to see headings in.
 *
 * @param {{type: string, children?: unknown[]}} node
 * @returns {Generator<object>}
 */
function* walk(node) {
  yield node;
  for (const child of node.children ?? []) {
    yield* walk(child);
  }
}
