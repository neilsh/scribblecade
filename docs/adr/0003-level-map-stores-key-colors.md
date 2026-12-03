# The level map stores key colors, not roles

Each cell of a level map records which key color the kid drew (black, green,
blue, red, purple), not what it means. Each game mode maps colors to roles
when it compiles the level. The same drawing can then be played in another
mode, and the color key can change without rewriting saved levels.
