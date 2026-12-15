# 01: Bootable empty Model with file + draft persistence

**What to build:** Open the SPA, see an empty **Landscape**, survive refresh via browser draft, and download/import native JSON for a **Model**.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] App boots as a static SPA and shows an empty **Landscape**
- [x] Refresh restores the in-progress **Model** from the browser draft
- [x] Download and import round-trip the same native JSON **Model**

## Comments

- **UI chrome (approved):** Use Variant **C — Navigator** (tree + preview canvas + properties under tree). See `.scratch/c4-static-app/ui-prototype-verdict.md`. Full A/B/C prototype on branch `prototype/ui-editor-chrome`.
- Closed: implemented and merged to `integration/c4-static-app` (9814e71 (merge 75a164f)).
