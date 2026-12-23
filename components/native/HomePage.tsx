// Home: the rewind deck first, then the page answers the visitor's questions
// in the approved arc — how it works (three step cards across the line, then
// the browser note as its own card), what it is for (prose beside the
// mirrored-waveform figure), the rights note (with its rights table),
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

// The rights note's landing point: the two-column table the body copy sums up
// ("use recordings you have the rights to"), so the eye has somewhere to rest.
function RightsTable() {
  return (
    <table className="rights-table">
      <thead>
        <tr>
          <th scope="col">Fine to reverse</th>
          <th scope="col">Needs permission</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Your own recordings and voice memos</td>
          <td>Commercial tracks from artists or labels</td>
        </tr>
        <tr>
          <td>Clips a licence lets you edit — check its terms</td>
          <td>Film, TV and radio excerpts</td>
        </tr>
        <tr>
          <td>Sounds you generated in the deck itself</td>
          <td>Anything you plan to publish or monetise</td>
        </tr>
      </tbody>
    </table>
  );
}

function ProseBlock({ section, aside = false, quiet = false }: { section: Section; aside?: boolean; quiet?: boolean }) {
  const className = ["home-section", aside ? "aside-card" : "", quiet ? "quiet-note" : ""].filter(Boolean).join(" ");
  return (
    <section id={section.id} className={className}>
      <h2>{section.title}</h2>
      {section.body.split("\n\n").map((paragraph, index) => (
        <p key={index} className="prose">{withLinks(paragraph, `s-${section.id}-${index}`)}</p>
      ))}
      {section.id === "rights-note" ? <RightsTable /> : null}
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
  const flow = closing ? sections.slice(0, -1) : sections;

  const nodes: ReactNode[] = [];
  let skipIndex = -1;
  flow.forEach((section, index) => {
    if (index === skipIndex) return;
    const next = flow[index + 1];
    if (section.id === "how-it-works" && next && next.id === "why-browser") {
      // The three steps span the full line — one glance, three cards, no wall
      // of text — and the browser note follows as its own card.
      nodes.push(<StepsBlock key={section.id} section={section} />);
      nodes.push(<ProseBlock key={next.id} section={next} aside />);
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
