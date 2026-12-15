# Flat element graph with layout positions per Diagram

The **Model** stores **Elements** and **Relationships** as one flat graph (parent links for nesting). Each **Diagram** stores its own `{x,y}` positions for the **Elements** it shows, because the same **Element** appears on multiple views at different coordinates. Nesting diagrams inside elements, or a single global layout, would fight C4’s multi-view reality and make drill-down layouts brittle.
