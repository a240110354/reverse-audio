// The /backmasking/ guide: the approved copy in the legal pages' document
// shape (the same header, footer, type and section components as /cookies/),
// with the page's own questions folded in and one action into the tool at
// the end. Every word comes from content/backmasking.json.

import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { withLinks } from "../site/md";
import ReversedSongDemo from "./ReversedSongDemo";

type SongLike = {
  song: string;
  artist: string;
  year: number;
  claim: string;
  listen: string;
  demoNotes?: number[];
};

type SectionLike = {
  id: string;
  aliases?: string[];
  title: string;
  body: string;
  items?: { title: string; body: string }[];
  songs?: SongLike[];
};

export default function BackmaskingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as unknown as SectionLike[];
  const faq = (content.faq ?? []) as unknown as { question: string; answer: string }[];
  return (
    <>
      <SiteHeader config={config} currentPath="/backmasking/" />
      <main id="main" className="legal">
        <h1 className="legal-h1">{content.h1}</h1>
        {content.heroText ? <p className="legal-lede">{withLinks(content.heroText, "lede")}</p> : null}
        {sections.map((section) => (
          <section key={section.id} id={section.id} className="legal-section">
            {(section.aliases ?? []).map((alias) => (
              <a key={alias} id={alias} className="anchor-alias" aria-hidden="true" />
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
            {section.songs && section.songs.length > 0 ? (
              <ol className="songs-list">
                {section.songs.map((entry) => (
                  <li key={entry.song} className="song-item">
                    <h3 className="song-heading">
                      {entry.artist} — {entry.song} ({entry.year})
                    </h3>
                    <p>
                      <strong>What the claim says:</strong> {entry.claim}
                    </p>
                    <p>
                      <strong>What to listen for in reverse:</strong> {entry.listen}
                    </p>
                    <ReversedSongDemo song={entry.song} notes={entry.demoNotes} />
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        ))}
        {faq.length > 0 ? (
          <section id="faq" className="legal-section faq">
            <h2>Backmasking FAQ</h2>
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
      </main>
      <SiteFooter config={config} />
    </>
  );
}
