# Client-only app with file JSON and browser draft

c4i is a static SPA with no backend. The source of truth for sharing and git is a downloaded/imported JSON file; a browser draft (localStorage) exists only so refresh does not wipe in-progress work. We rejected accounts, sync APIs, and server-stored models to keep hosting trivial and the threat model local-only.
