# Voice typing

A microphone button next to Send turns speech into text in the prompt box. Arabic, English and a mix
of both work in one recording; there is no language to choose.

- **Start**: click the microphone or press Ctrl/⌘+Shift+D (Settings → Keyboard shortcuts). The
  button becomes a small bar: cancel, live sound level, elapsed time, done.
- **Finish**: click done or press the shortcut again. The text goes in at the cursor and is never sent
  by itself. Escape cancels the recording and does not stop a running task.
- **Limits**: a recording ends by itself after two minutes. A recording with no sound is not sent; the
  app says it heard nothing (speech models invent words for silence).
- **Where the sound goes**: the main process posts it to the DeepCode gateway
  (`POST /v1/audio/transcriptions`) with the device key, which never reaches the window. Neither the
  app nor the gateway stores the sound or logs the text.
- **Availability**: the button exists only in the desktop app (the phone page has no account bridge).
  Signed out, it asks to sign in before recording.
- **Permissions**: macOS asks once for the microphone. A refusal shows how to allow it.
- Changing to another conversation cancels the recording, so text never lands in the wrong one.
