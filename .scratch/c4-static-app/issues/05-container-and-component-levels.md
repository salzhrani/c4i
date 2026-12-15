# 05: Container and Component levels

**What to build:** Add **Containers** under a system and **Components** under a container; drill Context → Container → Component; show cross-boundary neighbors when **Relationships** require them.

**Blocked by:** 04: External flag and Context drill-down

**Status:** ready-for-agent

- [x] User can add **Containers** under an in-scope **Software System** and open a Container **Diagram**
- [x] User can add **Components** under a **Container** and open a Component **Diagram**
- [x] Cross-boundary neighbors appear when **Relationships** require them
- [x] Breadcrumb supports Landscape → Context → Container → Component
- [x] **Containers** support **Container shapes** `box`, `datastore` (cylinder), and `queue` (pipe)

## Comments

- Datastore / Queue approved as **Container shapes** (not separate element types). See glossary + `ui-prototype-verdict.md`.
- Closed: implemented and merged to `integration/c4-static-app` (5076db1 (merge 3c059ab)).
