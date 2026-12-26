// The Reverse Audio Challenge: the deck in its record-first flow — record a
// clip, hear it backwards, try to say it — and below, how to play beside the
// steps, what you will notice, the variants as cards, the honest limits, and
// one action back to the recorder.
//
// The section order is content.sections' order: the page walks the array and
// applies the drawn pairings only where the two drawn sections are adjacent,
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

export default function ReverseAudioChallengePage({ content, config }: NativeRouteProps) {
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

    // Drawn pair: "How to play" beside the recorded round's four steps.
    if (section.id === "how-to-play" && next && next.id === "section-2") {
      blocks.push(
        <section className="ra-sec" key="how-to-play">
          <div className="flow-row">
            <div id={section.id} aria-labelledby={`${section.id}-title`}>
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              <p className="prose">{withLinks(section.body, `s-${section.id}`)}</p>
            </div>
            <div id={next.id} aria-labelledby={`${next.id}-title`}>
              <h2 id={`${next.id}-title`}>{next.title}</h2>
              {next.steps ? <StepsList steps={next.steps} /> : null}
            </div>
          </div>
        </section>,
      );
      i += 1;
      continue;
    }

    // Drawn pair: the variants intro leading straight into its three cards.
    if (section.id === "variants" && next && next.id === "section-5") {
      blocks.push(
        <section className="ra-sec" key="variants">
          <div className="ra-sec-inner">
            <div id={section.id} aria-labelledby={`${section.id}-title`}>
              <h2 id={`${section.id}-title`}>{section.title}</h2>
              <p className="prose">{withLinks(section.body, `s-${section.id}`)}</p>
            </div>
            <div id={next.id} aria-labelledby={`${next.id}-title`}>
              <h2 id={`${next.id}-title`}>{next.title}</h2>
              {next.items ? <UseCards items={next.items} /> : null}
            </div>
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
            <ul className="ra-quiet-items">
              {section.items.map((item) => (
                <li key={item.title}>
                  <strong>{item.title}</strong>
                  <p>{withLinks(item.body, `i-${section.id}`)}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>,
    );
  }

  return (
    <>
      <SiteHeader config={config} currentPath="/reverse-audio-challenge/" />
      <main id="main" className="home">
        {/* First screen: one headline line, the deck with the microphone in
            the main position, one short answer under it. */}
        <section className="ss-hero ss-lines" id="tool" aria-labelledby="challenge-title">
          <div className="ss-hero-head">
            <h1 id="challenge-title">{content.h1}</h1>
            <p className="ra-display" aria-hidden="true">
              {t.displayLine}
            </p>
          </div>
          <div className="ss-hero-tool">
            <ReverseAudioTool strings={t} recordFirst />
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
          {/* Ends back at the recorder: one action in the challenge's own
              verb, one quiet way to the guide. */}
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
