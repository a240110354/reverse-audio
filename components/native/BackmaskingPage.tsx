// /backmasking/ — the explainer. An entry-article layout: title, standfirst
// and one pair of calls to action on top; then a sticky rail (the
// definition, bold-first-sentence style, and a page index) beside the
// reading stack. Every word comes from content/backmasking.json and
// lib/ui-strings.ts; the one figure is drawn in code from the page's claim.

import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { withLinks } from "../site/md";

type Item = { title: string; body: string };
type Section = { id: string; title: string; body: string; items?: Item[]; steps?: Item[] };
type Cta = { label: string; href: string; primary?: boolean };

/** First sentence of a body, for the rail's bold-lead definition. */
function leadSentence(body: string): [string, string] {
  const cut = body.indexOf(". ");
  if (cut === -1) return [body, ""];
  return [body.slice(0, cut + 1), body.slice(cut + 2)];
}

/** The mirrored-swell figure: the same envelope drawn forwards on top and
 *  reversed below, in the site's ink-over-magenta mirror motif. Drawn in
 *  code because it proves the page's claim — reversal mirrors the audio. */
function MirrorSwellFigure({ alt, caption }: { alt: string; caption: string }) {
  const bars = Array.from({ length: 56 }, (_, i) => {
    const swell = Math.abs(Math.sin(i * 0.31) * 16 + Math.sin(i * 0.13) * 22 + Math.sin(i * 0.83) * 9);
    return 6 + Math.min(44, swell);
  });
  return (
    <figure className="guide-figure">
      <svg viewBox="0 0 560 128" role="img" aria-label={alt}>
        {bars.map((h, i) => (
          <rect key={`f${i}`} className="guide-bar" x={4 + i * 10} y={62 - h} width={6} height={h} rx={2} />
        ))}
        {bars.map((_, i) => (
          <rect
            key={`r${i}`}
            className="guide-bar-dim"
            x={4 + i * 10}
            y={66}
            width={6}
            height={bars[bars.length - 1 - i]}
            rx={2}
          />
        ))}
        <line className="guide-axis" x1={0} y1={64} x2={560} y2={64} />
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export default function BackmaskingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as unknown as Section[];
  const [definition, ...stack] = sections;
  const faq = content.faq ?? [];
  const ctas = (content.ctas ?? []) as unknown as Cta[];
  const primaryCta = ctas.find((c) => c.primary) ?? ctas[0];
  const [firstSentence, restSentence] = definition ? leadSentence(definition.body) : ["", ""];

  // The rail's index follows the stack by position (the ids are the
  // anchors): the two kinds, the examples, the check, then the FAQ.
  const index = [stack[0], stack[2], stack[5]]
    .filter((s): s is Section => Boolean(s))
    .map((s) => ({ href: `#${s.id}`, label: s.title }));
  index.push({ href: "#faq", label: t.faqHeading });

  return (
    <>
      <SiteHeader config={config} currentPath="/backmasking/" />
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
            <div className="guide-def" id={definition?.id}>
              <p>
                <strong>{firstSentence}</strong> {restSentence}
              </p>
            </div>
            <nav className="guide-index" aria-label={t.guideIndexLabel}>
              <h2>{t.guideIndexLabel}</h2>
              <ul>
                {index.map((entry) => (
                  <li key={entry.href}>
                    <a href={entry.href}>{entry.label}</a>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>
          <div className="guide-stack">
            {stack.map((section) => (
              <section key={section.id} id={section.id} className="guide-sec" aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`}>{section.title}</h2>
                {section.body ? <p>{withLinks(section.body, `b-${section.id}`)}</p> : null}
                {section.id === "examples" ? <MirrorSwellFigure alt={t.guideFigureAlt} caption={t.guideFigureCaption} /> : null}
                {section.items?.length ? (
                  <ul className="ra-quiet-items">
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <strong>{item.title}</strong>
                        <p>{withLinks(item.body, `i-${section.id}`)}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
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
