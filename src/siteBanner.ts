import { getCollection } from "astro:content";

export interface SiteBanner {
  /** Bold lead-in, always shown. */
  title: string;
  /** Supporting sentence after the title. */
  text?: string;
  /** Where the banner links to: the blog post that turned it on. */
  href: string;
  /** The last day the banner is shown, as YYYY-MM-DD in UTC. */
  until?: string;
}

/**
 * The banner shown above the header on every page, or null for none.
 *
 * A blog post turns the banner on with `sitewide_banner` in its frontmatter:
 *
 *   sitewide_banner:
 *     type: security
 *     title: Critical security update
 *     message: Update to ESPHome 2026.11.3 or later.
 *     until: 2026-12-17
 *
 * `title` defaults to the post title, and `message` and `until` are optional.
 * `sitewide_banner: security` on its own also works. Only the newest post with
 * a banner is shown. A banner with `until` is left out of builds after that
 * day, and SiteBanner.astro also hides it in the browser from midnight UTC
 * after that day. The same field works on home-assistant.io and
 * music-assistant.io.
 */
export async function getSiteBanner(): Promise<SiteBanner | null> {
  const today = new Date().toISOString().slice(0, 10);
  const posts = await getCollection(
    "docs",
    (entry) =>
      entry.id.startsWith("blog/") &&
      Boolean(entry.data.sitewide_banner) &&
      !(import.meta.env.PROD && entry.data.draft),
  );

  const banners = posts
    .map((post) => {
      const banner = post.data.sitewide_banner!;
      const settings = typeof banner === "string" ? {} : banner;
      return {
        date: post.data.date?.getTime() ?? 0,
        title: settings.title ?? post.data.title,
        text: settings.message,
        href: `/${post.id}/`,
        until: settings.until?.toISOString().slice(0, 10),
      };
    })
    .filter((banner) => !banner.until || banner.until >= today)
    .sort((a, b) => b.date - a.date);

  if (!banners.length) return null;
  const { date: _date, ...banner } = banners[0];
  return banner;
}
