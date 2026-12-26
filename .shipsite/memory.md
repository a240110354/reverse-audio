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
- 2026-12-18 · Cloudflare zone reverseaudio.xyz created 2026-12-18, status pending; nameservers for the owner to set at the registrar: alina.ns.cloudflare.com and seamus.ns.cloudflare.com. Nothing else done until the zone is active (no — why: Task asked to create the zone if missing and wait for activation; owner must set nameservers where the domain was bought (original registrar nameservers were launch1/launch2.spaceship.net). (from run_f7f83514-ebd)
- 2026-12-11 · This site's pages use their own chrome (site-header, no kit Header/Footer/ToolFrame), so the kit's SiteEvents watcher never mounts and window.__shipsiteKit stays false; measurement must go through the site's own helper ( — why: Run_588b54db-24a turns 1–7: live POST /api/_site/events answered 404 because the kit's watcher depends on kit chrome that these pages do not render; own route + helper was the fix and is proven end-to-end (browser events + D1 rows). (from run_18e31e54-555)

## Lessons
- 2026-12-25 · QA's paragraph-break finding measures the visible gap between adjacent paragraphs as margin-bottom + margin-top against 0.5em of font-size; Tailwind preflight zeroes p margins, so the shared fix is a p:has(+ p) / .prose: — why: Post-launch finding 1 (0px after p.prose at 1440px) came from the reset zeroing p margins and a .prose + .prose selector missing cross-wrapper pairs; the :has() rule passed the probe on all 28 pairs and the build check (run ver_d8a39ccb repair). (from run_377404e2-cbe)
- 2026-12-11 · Export events: reportExport in lib/site-measure is the primary reporter; SiteReporter adds a capture-phase DOM listener (a[download], [data-shipsite-export]) calling trackSeen("export") as a safety net because the kit's  — why: Run_efc429ff-8a6: QA found no export rows in shipsite_events despite downloads; the site's own chrome omits the kit's SiteEvents watcher, so the tool's React handler is the only reporter; the safety net covers presses that miss it, and the probe proved exactly (from run_808f9aac-b73)
- 2026-12-11 · Post-launch brief findings carry no A-ids: record_fix only accepts A1–A28, so such findings are fixed, verified by probe/measurement, and explained in the finish summary — do not spend turns retrying record_fix. — why: Run for ver_588b54db-24a findings 1–4: all four record_fix attempts were rejected ("item is one of A1…A28") even though the findings were fixed and verified. (from run_efc429ff-8a6)
- 2026-12-11 · The reversed-audio <audio> element must not carry loop: with loop, the playing label never returns to "Play reversed" and QA's second click (pause) finds nothing for 10 s. Playing state = label/aria swap + onEnded; one a — why: tool-sample:reverse-audio-tool/upload-reverse-hear-keep failed three build checks on the pause click before the loop removal (run ver_ec59d542-6b5 turns 3–6). (from run_588b54db-24a)
- 2026-12-11 · One accent-filled button per tool first screen: even a tool's Choose-file and Download controls must be secondary outline buttons so Play/Run stays the only primary; three solid accent buttons in one deck card broke one- — why: Design checklist one-path: only one accent-filled button, at most one other button-shaped action; QA measures it on the built page. (from run_df05d78f-73d)
