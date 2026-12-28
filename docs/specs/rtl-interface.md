# Right-to-left interface

In Arabic the whole window is mirrored: what is first sits on the right.

- **One source of direction.** `ZCodeIntlProvider` sets the direction for the page and for the component
  library (Radix `DirectionProvider`). Without the second, tabs, menus and lists stay left-to-right.
- **Window buttons (Windows, Linux)** sit in the outer corner opposite the sidebar, with close in the
  corner itself. macOS is described in `macos-window-buttons.md`.
- **Direction icons.** Back points right and forward points left; closed rows point left and open rows
  point down. Panel, sign-in/out, reply, send, undo and redo icons are mirrored. This is one rule in
  `styles.css`; a component never adds its own `rtl:` flip to those icons.
- **Always left-to-right:** code, diffs, terminals, addresses, web pages, documents and the workflow
  timeline. Icons inside them are not mirrored.
