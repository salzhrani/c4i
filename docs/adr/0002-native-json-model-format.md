# App-native JSON as the Model file format

The on-disk **Model** format is JSON shaped for this app’s element/relationship/diagram graph. Structurizr DSL (and other interop formats) were deferred so v1 can load/save without a DSL parser and without coupling the editor to another tool’s schema. Export/import bridges can be added later without changing the runtime model.
