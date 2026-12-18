// Live blog posts: a post that is updated as an event develops, such as a
// security incident. The same feature exists on home-assistant.io and
// music-assistant.io.
//
// Set `live: true` in the post's frontmatter and wrap each update in a
// `live-update` block with its time in UTC and an optional title:
//
//   :::live-update{time="2026-12-11T14:30:00Z" title="Fix released"}
//   Any Markdown that works in a post works here.
//   :::
//
// Updates can be written in any order. The post shows them as a timeline,
// newest first, below the rest of the post. The newest update sets the
// post's "Last updated" date and moves it up the blog list. The post's own
// date never changes. Set `status: resolved` when the event is over.
//
// - remarkLiveUpdates (astro.config.mjs) builds the timeline in the post.
// - liveUpdatesBlogOrder (astro.config.mjs) orders the blog list.
// - getLiveUpdates is used by the blog list badges (LiveUpdates.astro).

import { fileURLToPath } from "node:url";

import remarkDirective from "remark-directive";
import remarkMath from "remark-math";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import { unified } from "unified";

// Posts are parsed the way the site renders them, so an example of the
// live-update syntax in a code block, at any depth, is never read as an
// update. The timeline (remarkLiveUpdates) uses the same blocks.
// remark-math matches the site, so math such as `$\\frac{a}{2}$` in an MDX
// post is not read as an MDX expression.
const markdown = unified().use(remarkParse).use(remarkMath).use(remarkDirective);
const mdx = unified().use(remarkParse).use(remarkMath).use(remarkMdx).use(remarkDirective);

/** The live-update blocks in a parsed post, in the order they are written. */
export function liveUpdateBlocks(tree) {
  return tree.children.filter((node) => node.type === "containerDirective" && node.name === "live-update");
}

function parseTime(value, where) {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/.test(value)) {
    throw new Error(
      `${where}: live-update needs a time in UTC, for example time="2026-12-11T14:30:00Z". Got: ${value ?? "nothing"}.`,
    );
  }
  // Reject impossible dates, such as February 30, which Date would roll over.
  const time = new Date(value);
  if (Number.isNaN(time.getTime()) || time.toISOString().slice(0, 19) !== value.replace("Z", "").padEnd(19, ":00")) {
    throw new Error(`${where}: live-update time ${value} is not a real date and time.`);
  }
  return time;
}

function checkUnique(updates, where) {
  const seen = new Set();
  for (const { time } of updates) {
    const key = time.toISOString();
    if (seen.has(key)) {
      throw new Error(`${where}: two live updates have the same time, ${key}. Give each update its own time.`);
    }
    seen.add(key);
  }
}

/** "update-20261211-143000", the link to one update. */
export function updateAnchor(time) {
  const pad = (n) => String(n).padStart(2, "0");
  return `update-${time.getUTCFullYear()}${pad(time.getUTCMonth() + 1)}${pad(time.getUTCDate())}-${pad(
    time.getUTCHours(),
  )}${pad(time.getUTCMinutes())}${pad(time.getUTCSeconds())}`;
}

/** "December 11, 2026, 14:30 UTC" */
export function formatUpdateTime(time) {
  const date = time.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const clock = time.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${date}, ${clock} UTC`;
}

/**
 * The updates in Markdown or MDX source, newest first, as { time, title, anchor }.
 * Throws on a time that isn't UTC or on two updates with the same time.
 */
export function parseLiveUpdates(source, where, { isMdx = false } = {}) {
  const tree = (isMdx ? mdx : markdown).parse(source);
  const updates = liveUpdateBlocks(tree).map((node) => {
    const time = parseTime(node.attributes?.time, where);
    return { time, title: node.attributes?.title || undefined, anchor: updateAnchor(time) };
  });
  checkUnique(updates, where);
  return updates.sort((a, b) => b.time - a.time);
}

/** The updates in a live post, newest first. Empty for posts that are not live. */
const cache = new WeakMap();

export function getLiveUpdates(entry) {
  if (entry.data?.live !== true || !entry.body) return [];
  if (!cache.has(entry)) {
    const where = entry.filePath ?? entry.id;
    cache.set(entry, parseLiveUpdates(entry.body, where, { isMdx: where.endsWith(".mdx") }));
  }
  return cache.get(entry);
}

/** When a post was last changed: its newest update, or its own date. */
export function liveSortTime(entry) {
  const newest = getLiveUpdates(entry)[0]?.time;
  return newest && newest > entry.data.date ? newest.getTime() : entry.data.date.getTime();
}

/** Show a live post's newest update as its "Last updated" date. */
export function applyLiveUpdates(entry) {
  const newest = getLiveUpdates(entry)[0]?.time;
  if (newest && newest > entry.data.date) entry.data.lastUpdated = newest;
}

// ---------------------------------------------------------------------------
// The timeline in the post.

function element(tagName, properties, children = []) {
  return { type: "paragraph", data: { hName: tagName, hProperties: properties }, children };
}

function text(value) {
  return { type: "text", value };
}

/** Remark plugin: moves the update blocks into a timeline at the end of a live post. */
export function remarkLiveUpdates() {
  return (tree, file) => {
    const frontmatter = file.data?.astro?.frontmatter ?? {};
    const where = file.path ?? "a post";
    const blocks = liveUpdateBlocks(tree);

    if (frontmatter.live !== true) {
      if (blocks.length) throw new Error(`${where}: live-update blocks need live: true in the frontmatter.`);
      return;
    }
    if (!blocks.length) return;

    const updates = blocks.map((node) => ({
      time: parseTime(node.attributes?.time, where),
      title: node.attributes?.title,
      children: node.children,
    }));
    checkUnique(updates, where);
    updates.sort((a, b) => b.time - a.time);

    const resolved = frontmatter.status === "resolved";
    const notice = resolved
      ? `This event is resolved. The last update was on ${formatUpdateTime(updates[0].time)}. The updates below are kept for reference.`
      : "This post will be updated as this event is ongoing. The newest update is at the top.";

    const timeline = updates.map(({ time, title, children }) => {
      const anchor = updateAnchor(time);
      const card = [
        ...(title
          ? [
              {
                type: "heading",
                depth: 3,
                data: { hProperties: { className: ["live-update-title"] } },
                children: [text(title)],
              },
            ]
          : []),
        ...children,
      ];
      return element("div", { className: ["live-update"], id: anchor }, [
        element("div", { className: ["live-update-when"] }, [
          element("time", { dateTime: time.toISOString() }, [text(formatUpdateTime(time))]),
          element("a", { className: ["live-update-link"], href: `#${anchor}`, ariaLabel: "Link to this update" }, [
            text("Link"),
          ]),
        ]),
        element("div", { className: ["live-update-card"] }, card),
      ]);
    });

    tree.children = tree.children.filter((node) => !blocks.includes(node));
    tree.children.push(
      { type: "heading", depth: 2, children: [text("Updates")] },
      element("div", { className: ["live-notice", ...(resolved ? ["live-notice-resolved"] : [])] }, [
        element("p", {}, [text(notice)]),
      ]),
      element("div", { className: ["live-timeline"] }, timeline),
    );
  };
}

// ---------------------------------------------------------------------------
// The blog list order.

const SORT = "return b.data.date.getTime() - a.data.date.getTime() ||";
const SELF = fileURLToPath(import.meta.url);

/**
 * Vite plugin: starlight-blog lists posts by their date and has no option to
 * change that, so its sort is adjusted here. A live post is placed by its
 * newest update and shows it as its "Last updated" date. The build stops if
 * a starlight-blog update changes the code this relies on.
 */
export function liveUpdatesBlogOrder() {
  return {
    name: "live-updates-blog-order",
    enforce: "pre",
    transform(code, id) {
      if (!/starlight-blog[\\/]dist[\\/]libs[\\/]content\.js$/.test(id)) return;
      if (!code.includes(SORT) || !code.includes("validateBlogEntries(blogEntries);")) {
        throw new Error(
          "live-updates: starlight-blog's post sort has changed. Update liveUpdatesBlogOrder in src/lib/live-updates.mjs.",
        );
      }
      return (
        `import { applyLiveUpdates as __applyLiveUpdates, liveSortTime as __liveSortTime } from ${JSON.stringify(SELF)};\n` +
        code
          .replace(SORT, "return __liveSortTime(b) - __liveSortTime(a) ||")
          .replace(
            "validateBlogEntries(blogEntries);",
            "validateBlogEntries(blogEntries);\n\tblogEntries.forEach(__applyLiveUpdates);",
          )
      );
    },
  };
}
