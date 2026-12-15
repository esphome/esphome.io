export interface SiteBanner {
  /** Bold lead-in, always shown. */
  title: string;
  /** Supporting sentence, hidden on narrow screens. */
  text?: string;
  /** Call to action at the end of the banner. */
  linkText: string;
  /** Where the banner links to. Internal links keep the trailing slash. */
  href: string;
}

// Site-wide announcement shown above the header on every page.
// Set to null to remove the banner.
export const siteBanner: SiteBanner | null = {
  title: "Critical security update",
  text: "Update to ESPHome 2026.11.3 or later.",
  linkText: "More info",
  href: "/blog/2026/12/11/critical-security-update-in-esphome-2026-11-3/",
};
