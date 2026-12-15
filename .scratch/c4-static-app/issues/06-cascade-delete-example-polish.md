# 06: Cascade delete, example Model, C4 polish

**What to build:** Confirm + cascade delete; “Load example”; type-distinct C4 chrome and clear relationship labels so a full landscape→component path is demoable.

**Blocked by:** 05: Container and Component levels

**Status:** ready-for-agent

- [x] Deleting an **Element** asks for confirm and removes descendants, related layouts, and incident **Relationships**
- [x] User can load an example **Model** from the UI
- [x] **Person**, **Software System**, **Container**, and **Component** are visually distinct; **Relationship** labels are readable
- [x] **Person** uses C4-style outline head + arch torso (see c4model.com static diagram)
- [x] **Datastore** / **Queue** **Container shapes** are clearly distinct from box containers

## Comments

- Person glyph + datastore/queue shapes locked in UI prototype (Variant C). See `ui-prototype-verdict.md`.
- Closed: implemented and merged to `integration/c4-static-app` (5a65c90 (merge f281501; review fixes 55ff681, merge 46eca51)).
