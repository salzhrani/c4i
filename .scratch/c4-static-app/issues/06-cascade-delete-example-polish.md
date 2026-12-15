# 06: Cascade delete, example Model, C4 polish

**What to build:** Confirm + cascade delete; “Load example”; type-distinct C4 chrome and clear relationship labels so a full landscape→component path is demoable.

**Blocked by:** 05: Container and Component levels

**Status:** ready-for-agent

- [ ] Deleting an **Element** asks for confirm and removes descendants, related layouts, and incident **Relationships**
- [ ] User can load an example **Model** from the UI
- [ ] **Person**, **Software System**, **Container**, and **Component** are visually distinct; **Relationship** labels are readable
- [ ] **Person** uses C4-style outline head + arch torso (see c4model.com static diagram)
- [ ] **Datastore** / **Queue** **Container shapes** are clearly distinct from box containers

## Comments

- Person glyph + datastore/queue shapes locked in UI prototype (Variant C). See `ui-prototype-verdict.md`.
