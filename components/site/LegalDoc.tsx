// The legal pages (privacy, terms, cookies) share one plain document shape:
// h1, lede, the sections in the approved copy's order, then one way back to
// the tool. Every word comes from content/<page>.json.

import type { PageContent } from "@/lib/content";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "./SiteChrome";
import { withLinks } from "./md";

type SectionLike = { id: string; title: string; body: string; items?: { title: string; body: string }[] };

export function LegalDoc({
  content,
  config,
  currentPath,
}: {
  content: PageContent;
  config: SiteConfig;
  currentPath: string;
}) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as unknown as SectionLike[];
  return (
    <>
      <SiteHeader config={config} currentPath={currentPath} />
      <main id="main" className="container legal">
        <h1 className="legal-h1">{content.h1}</h1>
        {content.heroText ? <p className="legal-lede">{withLinks(content.heroText, "lede")}</p> : null}
        {sections.map((section) => (
          <section key={section.id} id={section.id} className="legal-section">
            <h2>{section.title}</h2>
            <p>{withLinks(section.body, `s-${section.id}`)}</p>
            {section.items && section.items.length > 0 ? (
              <dl className="legal-items">
                {section.items.map((item) => (
                  <div key={item.title} className="legal-item">
                    <dt>{item.title}</dt>
                    <dd>{withLinks(item.body, `i-${section.id}`)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </section>
        ))}
        <p className="legal-back">
          <a href="/">{t.legalBackToTool}</a>
        </p>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
