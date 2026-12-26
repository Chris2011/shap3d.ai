# Vorgaben für Agenten

## Commit-Größe

- Pro Commit etwa 10 Dateien oder 400 geänderte Zeilen (hinzugefügt + gelöscht). Was zuerst erreicht ist, zählt.
- Richtwert, nicht exakt: Was zusammengehört, darf bis 12 Dateien haben. Nie mehr.
- Größere Arbeit in mehrere Commits teilen, jeder für sich lauffähig. Gilt auch, wenn nur `git add`-Zeilen und Commit-Texte vorgeschlagen werden.
- Gilt auch für Pull Requests: höchstens 10 Dateien und 400 geänderte Zeilen im ganzen PR, ohne Ausnahme. Größere nicht öffnen, sondern vorher in mehrere PRs teilen. `.github/workflows/pr-size.yml` schließt zu große automatisch, auch die aus Forks.
- Vorher prüfen: `git diff --stat` (neue Dateien mitzählen).
