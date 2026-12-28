# macOS window buttons

Close, minimise and zoom sit on the side where the app reserves room for them: top-left in English,
top-right in Arabic, with Close at the outer edge. They never cover the app's own buttons.

## What went wrong

- The macOS package contained only `ar.lproj`. electron-builder matches macOS language folders by exact
  name, and `electronLanguages` had `en-US`, which only exists on Windows and Linux; macOS calls it `en`.
  macOS therefore treated the app as Arabic-only and laid out every window right to left, whatever
  language was chosen in the app.
- Electron measures `setWindowButtonPosition` from the window's leading edge. The app measured from the
  left. In a right-to-left window the buttons landed on the opposite side, over the app's own buttons.

## Rules

- The package includes both `ar` and `en`.
- `--force-ui-direction` is set before Electron is ready from the language saved in the app (the system
  language on first run). It decides the window direction for the whole run and also replaces any
  direction an older version stored in the macOS preferences.
- When window and interface have the same direction, one margin works for both languages and the
  buttons follow a resize by themselves.
- Changing the language while running cannot change the window direction. Until the next start the
  position is converted to the other side and follows the window width.
- In full screen macOS places the buttons in its own strip; the app does not move them and applies its
  position again on leaving full screen.
