# Saved levels are never reprocessed automatically

A saved level keeps its photo, corners, teach taps, derived map, and the
kid's edits as sparse cell overrides. When the vision pipeline improves, old
levels keep their derived map. Rerunning the pipeline could silently move or
drop what the kid fixed by hand, and the edit layer is anchored to the old
map's cells. Changing a level's corners restarts its check step and warns
that paint edits will be lost.
