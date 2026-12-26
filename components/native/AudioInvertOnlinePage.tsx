// Audio Invert Online: the deck in its invert wording — drop or record a
// clip, hear it backwards, export the WAV — and below, how inverting works
// beside why the export is WAV, what people invert, the honest limits, and
// one action back to the deck.
//
// The section order is content.sections' order: the page walks the array and
// applies the drawn pairing only where the two drawn sections are adjacent,
// so a Studio reorder reorders the page instead of breaking it.

import type { ReactNode } from "react";
import type { NativeRouteProps } from "./registry";
import ReverseAudioTool from "./ReverseAudioTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { withLinks } from "../site/md";
import AdSlot from "../AdSlot";

type Section = {
  id: string;
  title: string;
  body: string;
  steps?: { title: string; body: string }[];
  items?: { title: string; body: string }[];
};

type Cta = { label: string; href: string; primary?: boolean };

function StepsList({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <ol className="steps">
      {steps.map((step) => (
        <li key={step.title}>
          <strong>{step.title}</strong>
          <span>{withLinks(step.body, "step")}</span>
        </li>
      ))}
    </ol>
  );
}

function UseCards({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ul className="use-cards">
      {items.map((item) => (
        <li key={item.title}>
          <strong>{item.title}</strong>
          <p>{withLinks(item.body, "use")}</p>
        </li>
      ))}
    </ul>
  );
}

export default function AudioInvertOnlinePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as unknown as Section[];
  const faq = (content.faq ?? []) as unknown as { question: string; answer: string }[];
  const ctas = (content.ctas ?? []) as unknown as Cta[];
  const primaryCta = ctas.find((cta) => cta.primary) ?? ctas[0];
  const secondaryCta = ctas.find((cta) => !cta.primary);
  const heroText = typeof content.heroText === "string" ? content.heroText : "";

  const blocks: ReactNode[] = [];
  for (let i = 0; i < sections.length; i += 1) {
    const section = sections[i];
    const next = sections[i + 1];

    // Drawn pair: the three inversion steps (7 cols) beside why the export is
    // WAV (5 cols, a quiet aside).
    if (section.id === "how-invert-works" && next && next.id === "why-wav") {
      blocks.push(
        <section className="ra-sec" key="how-invert-works">
          <div className="flow-row">
            <div id={section.id} aria-labelledby={`${section.id}-title`}>
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              <p className="prose">{withLinks(section.body, `s-${section.id}`)}</p>
              {section.steps ? <StepsList steps={section.steps} /> : null}
            </div>
            <aside className="ra-aside" id={next.id} aria-labelledby={`${next.id}-title`}>
              <h2 id={`${next.id}-title`}>{next.title}</h2>
              <p className="prose">{withLinks(next.body, `s-${next.id}`)}</p>
              {next.items ? (
                <ul className="ra-quiet-items">
                  {next.items.map((item) => (
                    <li key={item.title}>
                      <strong>{item.title}</strong>
                      <p>{withLinks(item.body, `i-${next.id}`)}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </aside>
          </div>
        </section>,
      );
      i += 1;
      continue;
    }

    blocks.push(
      <section className="ra-sec" id={section.id} aria-labelledby={`${section.id}-title`} key={section.id}>
        <div className="ra-sec-inner">
          <h2 id={`${section.id}-title`}>{section.title}</h2>
          <p className="prose">{withLinks(section.body, `s-${section.id}`)}</p>
          {section.steps ? <StepsList steps={section.steps} /> : null}
          {section.items ? (
            section.id === "what-people-use-it-for" ? (
              <UseCards items={section.items} />
            ) : (
              <ul className="ra-quiet-items">
                {section.items.map((item) => (
                  <li key={item.title}>
                    <strong>{item.title}</strong>
                    <p>{withLinks(item.body, `i-${section.id}`)}</p>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>
      </section>,
    );
  }

  return (
    <>
      <SiteHeader config={config} currentPath="/audio-invert-online/" />
      <main id="main" className="home">
        {/* First screen: one headline line, the deck speaking invert, one
            short answer under it. */}
        <section className="ss-hero ss-lines" id="tool" aria-labelledby="invert-title">
          <div className="ss-hero-head">
            <h1 id="invert-title">{content.h1}</h1>
            <p className="ra-display" aria-hidden="true">
              {t.displayLine}
            </p>
          </div>
          <div className="ss-hero-tool">
            <ReverseAudioTool strings={t} invert />
          </div>
          {heroText ? (
            <div className="ss-hero-intro">
              <p>{withLinks(heroText, "lede")}</p>
            </div>
          ) : null}
        </section>

        <div className="home-flow">
          {blocks}
          <AdSlot placement="inArticle" />
          {faq.length ? (
            <section className="ra-sec" id="faq" aria-labelledby="faq-title">
              <div className="ra-sec-inner">
                <h2 id="faq-title">{t.faqHeading}</h2>
                <div className="faq">
                  {faq.map((item) => (
                    <details className="faq-item" key={item.question}>
                      <summary>{item.question}</summary>
                      <p>{withLinks(item.answer, "faq")}</p>
                    </details>
                  ))}
                </div>
              </div>
            </section>
          ) : null}
          {/* Ends back at the deck: one action in the tool's own verb, one
              quiet way to the guide. */}
          <div className="ra-sec">
            <div className="ra-closing">
              {primaryCta ? (
                <a className="ra-btn" href={primaryCta.href === "/" ? "#reverse-audio" : primaryCta.href}>
                  {primaryCta.label}
                </a>
              ) : null}
              {secondaryCta ? (
                <a className="ra-btn-secondary" href={secondaryCta.href}>
                  {secondaryCta.label}
                </a>
              ) : null}
            </div>
          </div>
        </div>

        <AdSlot placement="preFooter" />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
