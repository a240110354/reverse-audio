// The /reverse-audio-challenge/ guide: the approved copy rendered in the same
// document shape as the other guide pages (the same header, footer, type and
// section components as /backmasking/ and /how-to-reverse-audio/). Every word
// comes from content/reverse-audio-challenge.json; the related-pages line
// below the CTAs hands the reader back to /how-to-reverse-audio/, which the
// body's own links already point at as well.

import type { NativeRouteProps } from "./registry";
import ReverseAudioChallenge from "./ReverseAudioChallenge";
import ReverseAudioTool from "./ReverseAudioTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { withLinks } from "../site/md";

type SectionLike = { id: string; title: string; body: string; items?: { title: string; body: string }[] };

export default function ReverseAudioChallengePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as unknown as SectionLike[];
  const faq = (content.faq ?? []) as unknown as { question: string; answer: string }[];
  return (
    <>
      <SiteHeader config={config} currentPath="/reverse-audio-challenge/" />
      <main id="main" className="legal">
        <h1 className="legal-h1">{content.h1}</h1>
        <p className="tool-hint">Record a phrase, imitate it backwards, and hear the reveal. The ordinary file reverser is also available below.</p>
        <ReverseAudioChallenge />
        <section id="ordinary-reverser" tabIndex={-1}>
          <h2>Reverse an audio file or single recording</h2>
          <ReverseAudioTool strings={t} />
        </section>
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
        {(content.ctas ?? []).map((cta) => (
          <p key={cta.href} className="legal-back">
            <a href={cta.href}>{cta.label}</a>
          </p>
        ))}
        <p className="legal-back">
          Related guide: <a href="/how-to-reverse-audio/">How to Reverse Audio</a>
        </p>
        <p className="legal-back">
          Related tool: <a href="/audio-invert-online/">Audio Invert Online</a> — the same reverser under its other name, with the invert-vs-phase-vs-stereo-flip differences spelled out.
        </p>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
