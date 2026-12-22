// The /how-to-reverse-audio/ guide: the approved copy rendered in the same
// document shape as the other guide page (the same header, footer, type and
// section components as /backmasking/). Every word comes from
// content/how-to-reverse-audio.json; the related-pages line below the CTAs
// hands the reader to /backmasking/.

import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { withLinks } from "../site/md";

type SectionLike = { id: string; title: string; body: string; items?: { title: string; body: string }[] };

// Deep links into the guide (e.g. from search results) use the planned section
// names; each alias sits at the top of the rendered section that covers the
// same topic, so a click lands on the right part of the page.
const sectionAliases: Record<string, string> = {
  "fastest-way": "challenge-how-to",
  "what-is-challenge": "challenge-how-to",
  "what-people-reverse": "challenge-how-to",
  "where-to-post": "challenge-how-to",
  "file-types": "common-issues",
  "on-phone": "iphone-voice-memos",
  "capcut-audacity": "capcut-reverse",
};

const aliasBySection: Record<string, string[]> = {};
for (const [alias, sectionId] of Object.entries(sectionAliases)) {
  (aliasBySection[sectionId] ??= []).push(alias);
}

export default function HowToReverseAudioPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const allSections = (content.sections ?? []) as unknown as SectionLike[];
  // The path-back section is the page's ending, after the questions — the
  // tool-page arc. Only when it is genuinely last, otherwise array order wins.
  const last = allSections.at(-1);
  const closing = last && last.id === "back-to-the-tool" ? last : null;
  const sections = closing ? allSections.slice(0, -1) : allSections;
  const faq = (content.faq ?? []) as unknown as { question: string; answer: string }[];
  return (
    <>
      <SiteHeader config={config} currentPath="/how-to-reverse-audio/" />
      <main id="main" className="legal">
        <h1 className="legal-h1">{content.h1}</h1>
        {content.heroText ? <p className="legal-lede">{withLinks(content.heroText, "lede")}</p> : null}
        {sections.map((section) => (
          <section key={section.id} id={section.id} className="legal-section">
            {(aliasBySection[section.id] ?? []).map((alias) => (
              <span key={alias} id={alias} aria-hidden="true" />
            ))}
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
        {faq.length > 0 ? (
          <section id="faq" className="legal-section faq">
            <h2>{t.faqHeading}</h2>
            {faq.map((entry) => (
              <details key={entry.question} className="faq-item">
                <summary>{entry.question}</summary>
                <p>{withLinks(entry.answer, "faq")}</p>
              </details>
            ))}
          </section>
        ) : null}
        {closing ? (
          <section id={closing.id} className="legal-section">
            <h2>{closing.title}</h2>
            <p>{withLinks(closing.body, `s-${closing.id}`)}</p>
          </section>
        ) : null}
        {(content.ctas ?? []).map((cta) => (
          <p key={cta.href} className="legal-back">
            <a href={cta.href}>{cta.label}</a>
          </p>
        ))}
        <p className="legal-back">
          Related guide: <a href="/backmasking/">Backmasking: hidden messages in songs played backwards</a>
        </p>
        <p className="legal-back">
          Related guide: <a href="/reverse-audio-challenge/">Reverse Audio Challenge: how to do it in CapCut and online</a>
        </p>
        <p className="legal-back">
          Related tool: <a href="/audio-invert-online/">Audio Invert Online</a> — the same reverser under its other name, with the invert-vs-phase-vs-stereo-flip differences spelled out.
        </p>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
