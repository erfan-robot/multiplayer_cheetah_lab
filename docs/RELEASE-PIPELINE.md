# CHT-16 / CHT-17: Release-Pipeline Pilot

## Ziel und Grenzen

Erster Zielbuild: Linux x86_64, Godot Standard 4.7.2, Purr 0.56.0. Nur lokale
Solo- und Loopback-Verbindungen. Ein separates Release-Profil setzt vor dem
Build Player Hosted statt Consensus; die Quellprojektkonfiguration bleibt
unverändert. Kein Backend-Code, keine Serverzugänge, keine Projekt-Schlüssel und
keine Veröffentlichung auf Pages. Eine Web-Vorlage ist vorbereitet, wird aber
erst separat überprüft (CHT-18).

Die offizielle
[Godot-CLI](https://docs.godotengine.org/en/latest/tutorials/editor/command_line_tutorial.html)
und das gepinnte Cheetah-Export-Plugin erzeugen den Player einschließlich
Cheetah-Spielbibliothek. Die
[Godot-Build-Assets](https://github.com/godotengine/godot-builds/releases/tag/4.7.2-stable)
und Cheetah-Archive (Addon-Manifest `addons/purr/purr.json`) werden anhand
festgelegter SHA-256-Werte und Größen geprüft. Die
Godot-Lizenz-/Copyrightdateien stammen aus derselben offiziellen Source-Version.
Die mitgelieferten Cheetah-Lizenzhinweise werden zusammen mit den
Compiler-Drittanbieterhinweisen in das Artefakt aufgenommen.

## Ablauf

1. `deno task release:setup` lädt exakt gepinnte Archive in den ignorierten
   lokalen Cache `.release/downloads`, prüft Bytes/Hash vor dem Auspacken und
   installiert die benötigten Linux- (und zukünftigen Web-)Vorlagen lokal.
2. `deno task release:build` liest den exakten Git-Commit. Zwei isolierte
   Snapshots enthalten nur das Spiel bzw. zusätzlich die benötigten Tests (keine
   .plan, lokalen Cachedateien, Credentials oder Git-Konfiguration). Der lokale
   Hosting-Modus wird nur im temporären Snapshot gesetzt.
3. Der Deno-native Regressionstest mit den fünf Netzwerkprofilen und den nativen
   Physiktests muss bestehen. Die vier erlaubten gebackenen
   Konfigurationsdateien werden bytegenau aus der getesteten Arbeitskopie in den
   Export übernommen; unerwartete Änderungen in den übrigen Spielquellen brechen
   ab. Dann erfolgt der Headless-Releaseexport.
4. Die erzeugte Linux-Datei wird außerhalb des Editor-Projekts gestartet. Der
   opt-in Smoke-Test erfordert einen tatsächlichen lokalen Match-Start, den
   autoritativen Tick und einen eigenen geerdeten Pawn.
5. Nur nach Erfolg wird ein tar.gz mit SHA256SUMS und Manifest nach
   `dist/release/<commit>` geschrieben. Das Manifest enthält Ziel, Commit,
   Buildzeit, Toolchain-Pins, Verifikationsstatus und Hashes aller gelieferten
   Dateien. Das gepackte Archiv wird erneut entpackt, alle enthaltenen
   Dateihashes werden verglichen und die ausführbare Dateiberechtigung geprüft.
   Die CI lädt genau diesen Ordner als Workflow-Artefakt hoch. Die
   Veröffentlichung eines GitHub Releases ist eine separate Aktion.

Linux mit Deno 2.9.10, curl, unzip, sha256sum, tar und GNU timeout; ein
einmaliger Download der offiziellen Exportvorlagen (ca. 1,28 GB) wird benötigt.
Reproduzierbar gepinnte Eingaben und prüfbare Outputs sind nicht automatisch
byteidentische Compiler-Reproduzierbarkeit. Der Build verweigert ungecommitete
Änderungen am Release-Quellbereich, vorhandene Ausgaben und fehlerhafte Archive.
Zum Wiederholen eine frische Arbeitskopie verwenden oder die bekannte generierte
Ausgabe explizit entfernen.

## Spätere Schritte

- CHT-20: Webexport ohne Threads für statische HTTPS-Seite (z. B. GitHub Pages
  `/play/`) testen. Erst nach tatsächlichem Browser-Smoke-Test und Freigabe
  veröffentlichen. CHT-18: Multiplayer/Relay oder Dedicated-Server getrennt
  prüfen. Offizielle Referenzen:
  [Godot Web](https://docs.godotengine.org/en/latest/tutorials/export/exporting_for_web.html),
  [Cheetah Consensus](https://purrnet.dev/docs/cheetah/multiplayer/consensus).
- CHT-19: Infrastruktur und ggf. je Spiel eigener Dienst/Container in separatem
  Infrastruktur-Repo. Backend-Code bleibt ebenfalls in separaten, bei Bedarf
  spielbezogenen Repositories, niemals im Spiel-Repo. Ein selbst gehosteter
  Dedicated Server ist nicht einfach das verwaltete Consensus-Angebot. Vor dem
  Deployment Ziel-VM und unterstützte Schnittstelle klären; scoped
  Deploy-Rechte, Healthchecks und atomare Rücknahme vorsehen.
