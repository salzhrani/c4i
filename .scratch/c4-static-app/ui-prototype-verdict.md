# UI prototype verdict

**Question:** What should the c4i editor chrome look like (nav / canvas / properties)?

**Winner:** Variant **C — Navigator**

**Why:** Hierarchy tree owns selection; canvas is a preview; properties sit under the tree. Better fit for a linked multi-level **Model** than Workbench (A) or canvas-stage (B).

## Locked visual decisions

- **Person:** Official C4-style outline glyph (circle head + arch torso, gap between, above a label box) inspired by https://c4model.com/images/c4-static.png
- **Container shapes:** `box` (default app), `datastore` (cylinder), `queue` (horizontal pipe). Still **Container** elements — shape is presentation, not a separate type.

## Rejected for v1 chrome

- A Workbench (palette + right inspector)
- B Canvas stage (floating toolbar + bottom sheet)

## Prototype primary source

Full A/B/C switcher lives on git branch `prototype/ui-editor-chrome` (throwaway). Implement the real shell from **C** only; do not ship the switcher.
