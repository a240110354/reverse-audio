// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  brandHomeAria: "{brand} — home",
  siteNavLabel: "Site",
  skipToContent: "Skip to content",
  toolRegionLabel: "Reverse audio tool",
  deckLabel: "The rewind deck",
  dropTitle: "Drop an audio file here",
  dropHint: "or",
  chooseFile: "Choose audio file",
  record: "Record from microphone",
  formatsLine: "Supports MP3, WAV, FLAC, OGG and more — upload or record, then play it backwards.",
  recordStop: "Stop recording",
  recordingLabel: "Recording from the microphone",
  privacyLine: "Nothing is uploaded — your file never leaves this tab.",
  stageDecode: "Decoding {name}",
  stageReverse: "Reversing the audio",
  stageEncode: "Building the WAV file",
  progressLabel: "Reversing your audio",
  primaryIdle: "Choose a file to reverse",
  primaryWorking: "Reversing…",
  resultLabel: "Reversed audio",
  playReversed: "Play reversed",
  pauseReversed: "Pause playback",
  playToggleTitle: "Play reversed — press again to pause",
  seekLabel: "Playback position",
  timeAria: "{position} of {duration}",
  downloadWav: "Download WAV",
  downloadMp3: "Download MP3",
  preparingMp3: "Preparing MP3…",
  mp3Error: "Could not prepare the MP3. Try again or download the WAV.",
  downloadAria: "Download the reversed audio as a WAV file",
  fileNameLabel: "File",
  durationLabel: "Length",
  formatLabel: "Format",
  formatValue: "{source} → WAV / MP3",
  resetLabel: "Choose a different file",
  errorDecodeTitle: "Could not decode this file",
  errorDecodeFix: "Browsers read MP3, WAV, M4A, FLAC and OGG. Try another export of this track, or pick a WAV file.",
  errorTooLarge: "This file is over {limit}. Trim it or pick a smaller one.",
  errorGenericTitle: "Reversal failed",
  errorGenericFix: "Something went wrong while reversing this file. Try again, or use a shorter excerpt.",
  errorMicTitle: "Microphone unavailable",
  errorMicDenied: "Microphone access was refused. Allow it in the browser's address bar, or drop a file instead.",
  errorMicUnsupported: "This browser cannot record from the microphone. Drop an audio file instead.",
  legalBackToTool: "Open the Reverse Audio tool",
  closingCta: "Reverse another file",
  faqHeading: "Questions people ask",
  figureAlt: "Mirrored waveform of a reversed audio swell with a playback sweep line",
  figureCaption: "The deck's mirrored waveform: a reversed file plays right to left as the sweep line moves.",
  contactFormTitle: "Send a message",
  contactName: "Your name",
  contactEmail: "Your email",
  contactMessage: "Your message",
  contactMessagePlaceholder: "What you did, what you saw, what you expected",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactStatusOk: "Message stored. The site's owner reads every message and replies where they can.",
  contactStatusError: "The message could not be stored. Try again in a moment.",
  contactStatusInvalid: "Fill in your email and a message before sending.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
