# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
_(none yet)_

## Open issues
_(none yet)_

## Lessons
- 2026-12-11 · The reversed-audio <audio> element must not carry loop: with loop, the playing label never returns to "Play reversed" and QA's second click (pause) finds nothing for 10 s. Playing state = label/aria swap + onEnded; one a — why: tool-sample:reverse-audio-tool/upload-reverse-hear-keep failed three build checks on the pause click before the loop removal (run ver_ec59d542-6b5 turns 3–6). (from run_588b54db-24a)
- 2026-12-11 · One accent-filled button per tool first screen: even a tool's Choose-file and Download controls must be secondary outline buttons so Play/Run stays the only primary; three solid accent buttons in one deck card broke one- — why: Design checklist one-path: only one accent-filled button, at most one other button-shaped action; QA measures it on the built page. (from run_df05d78f-73d)
