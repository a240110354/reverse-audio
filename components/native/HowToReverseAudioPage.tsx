// /how-to-reverse-audio/ — the step-by-step guide. A sticky rail carries the
// quick-steps summary (a collapsible box on a phone); the stack walks the
// steps, then phone before desktop, the uses as quiet two-column cards, the
// free tool's honest limits, the FAQ, and one action back to the tool in
// its own verb. Every word comes from content/how-to-reverse-audio.json and
// lib/ui-strings.ts.

import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { withLinks } from "../site/md";

type Item = { title: string; body: string };
type Section = { id: string; title: string; body: string; items?: Item[]; steps?: Item[] };
type Cta = { label: string; href: string; primary?: boolean };

export default function HowToReverseAudioPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as unknown as Section[];
  const [quickSteps, ...stack] = sections;
  const faq = content.faq ?? [];
  const ctas = (content.ctas ?? []) as unknown as Cta[];
  const primaryCta = ctas.find((c) => c.primary) ?? ctas[0];

  return (
    <>
      <SiteHeader config={config} currentPath="/how-to-reverse-audio/" />
      <main id="main" className="guide">
        <header className="guide-head">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="guide-lede">{withLinks(content.heroText, "lede")}</p> : null}
          <p className="guide-ctas">
            {ctas.map((cta) => (
              <a
                key={cta.href}
                href={cta.href}
                className={cta.primary ? "ra-btn" : "ra-btn-secondary"}
                data-cta={cta.primary ? "primary" : undefined}
              >
                {cta.label}
              </a>
            ))}
          </p>
        </header>
        <div className="guide-row">
          <aside className="guide-rail">
            <details className="guide-sum" open>
              <summary>{quickSteps?.title}</summary>
              {quickSteps?.body ? <p>{withLinks(quickSteps.body, "sum")}</p> : null}
            </details>
          </aside>
          <div className="guide-stack">
            {stack.map((section) => (
              <section key={section.id} id={section.id} className="guide-sec" aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`}>{section.title}</h2>
                {section.body ? <p>{withLinks(section.body, `b-${section.id}`)}</p> : null}
                {section.steps?.length ? (
                  <ol className="steps steps--walk">
                    {section.steps.map((step) => (
                      <li key={step.title}>
                        <strong>{step.title}</strong>
                        <p>{withLinks(step.body, `st-${section.id}`)}</p>
                      </li>
                    ))}
                  </ol>
                ) : null}
                {section.items?.length ? (
                  <ul className={section.id === "section-7" ? "use-cards use-cards--2col" : "ra-quiet-items"}>
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <strong>{item.title}</strong>
                        <p>{withLinks(item.body, `i-${section.id}`)}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
            {faq.length ? (
              <section id="faq" className="guide-sec" aria-labelledby="faq-title">
                <h2 id="faq-title">{t.faqHeading}</h2>
                <div className="faq">
                  {faq.map((item) => (
                    <details className="faq-item" key={item.question}>
                      <summary>{item.question}</summary>
                      <p>{withLinks(item.answer, "faq")}</p>
                    </details>
                  ))}
                </div>
              </section>
            ) : null}
            {primaryCta ? (
              <div className="guide-actions">
                <a className="ra-btn" href="/#tool">
                  {primaryCta.label}
                </a>
              </div>
            ) : null}
          </div>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
