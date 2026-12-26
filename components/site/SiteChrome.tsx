"use client";

// The site's chrome: the header and footer every page renders.
//
// Words come from the site's own config (lib/site-config.json — nav, footer
// groups, brand logo, footer note) and lib/ui-strings.ts (aria labels),
// never inline marketing copy. The header keeps the approved shape: wordmark
// on the left, the nav links grouped beside it, Contact at the far right; on
// a phone it folds to one short row (brand + Contact) because the nav's one
// link is the brand itself. The footer carries every top-level page,
// grouped, with the smallprint.

import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";
import { formatMessage, uiStringsFor } from "@/lib/ui-strings";
import AdSlot from "../AdSlot";

function contactLinkOf(config: SiteConfig): { label: string; href: string } | null {
  return (config.footerGroups ?? []).flatMap((group) => group.links).find((link) => link.href === "/contact/") ?? null;
}

export function SiteHeader({ config, currentPath = "/" }: { config: SiteConfig; currentPath?: string }) {
  // aria-current comes from the router, not from each page passing a path.
  const pathname = usePathname();
  const activePath = pathname ?? currentPath;
  const t = uiStringsFor(config.language);
  const brandName = config.brandName || config.title || "Reverse Audio";
  const contact = contactLinkOf(config);
  // The header links: the config's nav (minus the brand link) plus every
  // nav group's items, so a group added in the Studio lands in the row.
  const navLinks = [
    ...(config.nav ?? []).filter((link) => link.href !== "/"),
    ...((config.navGroups ?? []).flatMap((group) => group.items)),
  ];
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">{t.skipToContent}</a>
      <div className="site-header-row">
        <a href="/" className="site-brand" aria-label={formatMessage(t.brandHomeAria, { brand: brandName })}>
          {config.brandLogo ? <img className="site-brand-mark" src={config.brandLogo} alt="" width={26} height={26} /> : null}
          <span className="site-brand-name">{brandName}</span>
        </a>
        {navLinks.length > 0 ? (
          <nav className="site-nav" aria-label={t.siteNavLabel}>
            {navLinks.map((link) => (
              <a key={link.href} href={link.href} aria-current={activePath === link.href ? "page" : undefined}>
                {link.label}
              </a>
            ))}
          </nav>
        ) : null}
        {contact ? (
          <a
            className="site-header-contact"
            href={contact.href}
            aria-current={activePath === contact.href ? "page" : undefined}
          >
            {contact.label}
          </a>
        ) : null}
      </div>
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const brandName = config.brandName || config.title || "Reverse Audio";
  const year = new Date().getFullYear();
  return (
    <>
      {/* The pre-footer ad slot rides every page's flow, on the frame's own content line. */}
      <AdSlot placement="preFooter" />
      <footer className="site-footer">
      <div className="site-footer-row">
        <div className="site-footer-brand">
          {config.brandLogo ? <img className="site-brand-mark" src={config.brandLogo} alt="" width={22} height={22} /> : null}
          <span>{brandName}</span>
        </div>
        {(config.footerGroups ?? []).map((group) => (
          <div key={group.title} className="site-footer-group">
            <h2 className="site-footer-heading">{group.title}</h2>
            <ul className="site-footer-links">
              {group.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="site-footer-smallprint">
        {config.footerNote ? <p className="site-footer-note">{config.footerNote}</p> : null}
        <p>© {year} {brandName}</p>
      </div>
      </footer>
    </>
  );
}
