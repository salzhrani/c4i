# C4 Diagramming

A browser-only app for editing a linked C4 architecture **Model** across **Landscape**, Context, Container, and Component views — no backend.

## Language

**Model**:
The single linked C4 architecture document a user opens, edits, and saves as a file. It is a landscape: it may contain many **Software Systems**, with **Elements** and **Relationships** across all **Levels**.
_Avoid_: Project, workspace, diagram (a **Diagram** is a view, not the document)

**Diagram**:
A visual view of one **Level** of a **Model**. Which **Elements** appear is derived from scope and **Relationships**; positions are stored on the **Diagram**.
_Avoid_: Canvas, board, page

**Landscape**:
The root **Diagram** of a **Model**, showing every **Person** and **Software System**. Drill into an in-scope **Software System** to reach its Context view.
_Avoid_: Overview, home map

**Level**:
One of Landscape, Context (C1), Container (C2), or Component (C3). Code (C4) is out of scope.
_Avoid_: Layer, zoom

**Element**:
A typed node in the **Model**: a **Person**, **Software System**, **Container**, or **Component**.
_Avoid_: Node, box, shape, block

**Person**:
A human role that uses or interacts with a **Software System**.
_Avoid_: User, actor (unless quoting C4 prose)

**Software System**:
The highest-level software product or service boundary in the **Model**. A Context **Diagram** centers on one of these. A system is either in-scope (has Container/Component **Diagrams**) or **External**.
_Avoid_: App, service, product (as synonyms for this type)

**External**:
A flag on an **Element** (typically a **Software System**) outside the team's ownership boundary: shown on **Diagrams** for context, but not drilled into.
_Avoid_: Third-party, dependency (as the flag name)

**Container**:
A separately deployable / runnable unit inside a **Software System** (application, database, file store, message broker, etc.). Drawn with a **Container shape**.
_Avoid_: Service, process (as the element type name)

**Container shape**:
How a **Container** is drawn on a **Diagram**: `box` (default), `datastore` (cylinder), or `queue` (pipe). Does not change the element type.
_Avoid_: Container kind, stereotype (unless quoting UML)

**Datastore**:
A **Container** shown with the cylinder **Container shape** (database, file store, and similar).
_Avoid_: Database (as a separate element type)

**Queue**:
A **Container** shown with the pipe **Container shape** (message queue, broker, and similar).
_Avoid_: Topic, bus (as the element type name)

**Component**:
A grouping of related functionality inside a **Container**.
_Avoid_: Module, package, class

**Relationship**:
A directed connection between two **Elements**, describing how they interact.
_Avoid_: Edge, arrow, link, line
