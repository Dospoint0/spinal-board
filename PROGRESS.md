# Asset workspace handoff
2026-12-17 · branch test · starting revision 49d4d07. Owner approved audit items 1–30 only. Keep both pixel themes. No new runtime dependency.

## Status
- [x] Baseline built. Existing asset-configurer and viewer-layout specs passed 13/13.
- [x] Separate [performance audit](PERFORMANCE_AUDIT.md) with synthetic probes. No runtime optimizations applied.
- [x] 1–10. Editor JS for contextual top bar, panel resizing, compact tools, collapse, maximize, breadcrumb, session state, focus, contextual drawing and independent scrolling. HTML/CSS integrated. Checked focus and drawing in Chromium, fixed switch focus loss on top-bar refit. Save, undo and existing asset tests passed.
- [x] 11–20. Search, fuzzy and unordered terms, highlighting, counts, clear, history, slash shortcut, parent search, no-results recovery. Verified 299 atkl → attack_left_299 (1 of 305). Search filters and scroll restored on reopen.
- [x] 21–30. Paths, prefix groups, numbered families, natural ordering, flat mode, fold all, counts, automatic search expansion and restoration, aliases and collections. Owner chose localStorage per asset. Browser reload and quota failure fallback verified. Folder rows now show the distinguishing leaf with full ID on hover.
- [x] Manual checks at 1280×800 and 1920×1080, Crimson and Pastel. 305-animation stress test restored scroll offset 6736 and both filters. Both side handles, backtick maximization, focus and contextual draw checked.
- [x] First full pass finished with 358 passed, four opt-in desktop cases skipped and one failure (viewer B-083). Opening Draw widened the shelf and shifted the canvas after a head pick. Drawing settings now float beside the tools. Added an exact canvas bounding-box regression.
- [x] All 45 focused checks passed, including B-083, canvas stability and localStorage reload.
- [x] Final build, 360 Playwright checks passed. All four opt-in Electron cases passed separately under Xvfb. Matching HTML entry points and whitespace checks passed.

## Resume
Implementation and verification of 1–30 are complete. Read MAP.md, then src/editor/SUMMARY.md and src/viewer/SUMMARY.md. README.md covers the controls. Browser organization is scoped by origin, library ID, variant and relative source path. Different libraries with identical identifiers and paths on the same origin can share preferences. Selector layout and splitter affordances are still marked as design placeholders for owner review.

No additional implementation is scheduled. See LONG_TERM_GOALS.md for deferred features. The performance audit is independent and its proposed runtime changes have not been applied. If scheduled, start with the folder scanner probe and verify manifest equality before changing production code.

## Recheck
Build before Playwright. Use pnpm --config.verify-deps-before-run=false in the sandbox. Browser tests require localhost. The large-rig probe added 300 names to the bundled Slasher Skeleton in a temporary library, copying attack as battle/sword_heavy/attack_left_000 through 299 and adding 300 extra bones and slots. Never change the bundled asset for this check.
