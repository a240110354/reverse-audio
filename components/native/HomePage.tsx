// Home: the rewind deck first, then the page answers the visitor's questions
// in the approved arc — how it works (steps beside a sticky aside), what it
// is for (prose beside the mirrored-waveform figure), the rights note,
// questions, and one action back to the deck.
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
import { MirrorWaveFigure } from "../site/MirrorWaveFigure";
import AdSlot from "../AdSlot";

// 2026-12-11 is read as UTC midnight, so the formatted date is the same in
// every timezone the static export is built in.
const updatedFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

type Section = {
  id: string;
  title: string;
  body: string;
  steps?: { title: string; body: string }[];
  items?: { title: string; body: string }[];
};

function ItemsList({ items, keyPrefix }: { items: { title: string; body: string }[]; keyPrefix: string }) {
  return (
    <ul className="items-list">
      {items.map((item) => (
        <li key={item.title}>
          <strong>{item.title}</strong>
          <span>{withLinks(item.body, keyPrefix)}</span>
        </li>
      ))}
    </ul>
  );
}

function StepsBlock({ section }: { section: Section }) {
  return (
    <section id={section.id} className="home-section">
      <h2>{section.title}</h2>
      <p className="prose">{withLinks(section.body, `s-${section.id}`)}</p>
      {section.steps && section.steps.length > 0 ? (
        <ol className="steps">
          {section.steps.map((step) => (
            <li key={step.title}>
              <strong>{step.title}</strong>
              <span>{withLinks(step.body, `st-${section.id}`)}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function ProseBlock({ section, aside = false, quiet = false }: { section: Section; aside?: boolean; quiet?: boolean }) {
  const className = ["home-section", aside ? "aside-card" : "", quiet ? "quiet-note" : ""].filter(Boolean).join(" ");
  return (
    <section id={section.id} className={className}>
      <h2>{section.title}</h2>
      <p className="prose">{withLinks(section.body, `s-${section.id}`)}</p>
      {section.items && section.items.length > 0 ? <ItemsList items={section.items} keyPrefix={`it-${section.id}`} /> : null}
    </section>
  );
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as unknown as Section[];
  const faq = (content.faq ?? []) as unknown as { question: string; answer: string }[];
  const updated = (content as { dateModified?: string }).dateModified;

  // The closing section is held back so the questions sit before the one
  // action back to the deck (the tool-page arc). Only when it is genuinely
  // last — otherwise array order wins.
  const last = sections.at(-1);
  const closing = last && last.id === "closing" ? last : null;
  const closingSteps = ((closing?.steps ?? []) as unknown as { title: string; body: string }[]).slice(0, 4);
  const flow = closing ? sections.slice(0, -1) : sections;

  const nodes: ReactNode[] = [];
  let skipIndex = -1;
  flow.forEach((section, index) => {
    if (index === skipIndex) return;
    const next = flow[index + 1];
    if (section.id === "how-it-works" && next && next.id === "why-browser") {
      nodes.push(
        <div key={`row-${section.id}`} className="row-2col">
          <div className="col-main">
            <StepsBlock section={section} />
          </div>
          <aside className="col-side">
            <ProseBlock section={next} aside />
          </aside>
        </div>,
      );
      skipIndex = index + 1;
      return;
    }
    if (section.id === "what-for") {
      nodes.push(
        <div key={`row-${section.id}`} className="row-2col">
          <div className="col-main">
            <ProseBlock section={section} />
          </div>
          <div className="col-side">
            <MirrorWaveFigure language={config.language} />
            <figure className="listening-figure">
              <img
                src="/images/reversed-listening.png"
                alt="The deck after a file is reversed: the mirrored waveform, the play control, the speed chip and the Save WAV button."
                width={1000}
                height={620}
                loading="lazy"
              />
              <figcaption>
                What you end up with: the reversed waveform ready to play, and the full audio one click away as a WAV.
              </figcaption>
            </figure>
          </div>
        </div>,
      );
      return;
    }
    nodes.push(<ProseBlock key={section.id} section={section} quiet={section.id === "rights-note"} />);
  });

  return (
    <>
      <SiteHeader config={config} currentPath="/" />
      <main id="main" className="home">
        <div>
          <h1 className="home-h1">{content.h1}</h1>
          <ReverseAudioTool strings={t} />
          <AdSlot placement="belowTool" />
          {content.heroText ? <p className="home-lede">{withLinks(content.heroText, "lede")}</p> : null}
          <div className="home-flow">
            {nodes}
            <AdSlot placement="inArticle" />
            {faq.length > 0 ? (
              <section id="faq" className="home-section faq">
                <h2>{t.faqHeading}</h2>
                {faq.map((entry) => (
                  <details key={entry.question} className="faq-item">
                    <summary>{entry.question}</summary>
                    <p>{withLinks(entry.answer, "faq")}</p>
                  </details>
                ))}
              </section>
            ) : null}
            <p className="quiet-note">
              Curious why reversed songs hide words? Read our guide to{" "}
              <a href="/backmasking/">backmasking and songs played backwards</a>: the history, the famous examples
              and how to hear reversed messages yourself.
            </p>
            {updated ? <p className="quiet-note">Last updated: {updatedFormat.format(new Date(updated))}.</p> : null}
            {closing ? (
              <section id={closing.id} className="closing">
                <h2>{closing.title}</h2>
                <p className="prose">{withLinks(closing.body, "closing")}</p>
                {closingSteps.length > 0 ? (
                  <ol className="closing-loop" aria-label="From file to saved WAV in four steps">
                    {closingSteps.map((step) => (
                      <li key={step.title}>
                        <strong>{step.title}</strong>
                        <span>{step.body}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
                <a className="ss-primary closing-cta" href="#reverse-audio">
                  {t.closingCta}
                </a>
              </section>
            ) : null}
          </div>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
