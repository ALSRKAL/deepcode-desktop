# Effort slider

The model menu (Ctrl+M) shows how hard the model thinks as one slider.

- The track is a 28 px pill. The part up to the thumb is filled with a green → cyan → blue
  gradient; the rest is the neutral surface. Each level has a small dot.
- Stars drift inside the filled part. A higher level shows more stars and moves them faster; at the
  top level they leave short trails. Changing the level gives a 0.65 s push.
- The stars are decoration on a canvas and only run while the menu is open. With "reduce motion" on,
  they are drawn once and do not move.
- The control is a real range input: click, drag, arrow keys, Home/End and screen readers work.
  Arrow keys on the slider change the level and do not move the menu selection.
- Low is always on the left, in every language.
- The slider is the only effort control in the prompt box. The current level is shown in grey next
  to the model name, so Ctrl+T (next level) has a visible result.
- Changing the level re-reads the model list from the host. The menu keeps showing the last list of
  the same host during that read, so a drag crosses all levels in one movement. Sending still waits
  for the new list.
- A model with one level shows the level and a short note, not a slider that cannot move.
