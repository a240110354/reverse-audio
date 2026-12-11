// Contact: the form is the page's job, so it lands where the eye starts —
// top-left on desktop, first on a phone — with what to write about beside
// it. Every word comes from content/contact.json and lib/ui-strings.ts.

import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { ContactForm } from "../site/ContactForm";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { withLinks } from "../site/md";

type SectionLike = { id: string; title: string; body: string; items?: { title: string; body: string }[] };

export default function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as unknown as SectionLike[];
  return (
    <>
      <SiteHeader config={config} currentPath="/contact/" />
      <main id="main" className="container contact">
        <h1 className="contact-h1">{content.h1}</h1>
        {content.heroText ? <p className="contact-lede">{withLinks(content.heroText, "lede")}</p> : null}
        <div className="contact-grid">
          <div className="contact-form-col">
            <ContactForm strings={t} />
          </div>
          <div className="contact-info-col">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="contact-section">
                <h2>{section.title}</h2>
                <p>{withLinks(section.body, `s-${section.id}`)}</p>
                {section.items && section.items.length > 0 ? (
                  <ul className="items-list">
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <strong>{item.title}</strong>
                        <span>{withLinks(item.body, `i-${section.id}`)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
