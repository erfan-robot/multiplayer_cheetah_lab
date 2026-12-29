# Mimico · Cheetah Lab 0.1

**[▶ Im Browser spielen (Solo)](https://erfan-robot.github.io/multiplayer_cheetah_lab/play/)** · [Roadmap](https://erfan-robot.github.io/multiplayer_cheetah_lab/) · [Architektur](https://erfan-robot.github.io/multiplayer_cheetah_lab/architecture.html) · [Codequalität](https://erfan-robot.github.io/multiplayer_cheetah_lab/quality.html)

Die Browser-Version ist der zuletzt erfolgreich geprüfte Pages-Build aus main. **Solo** auswählen und per Pfeiltasten, Leertaste und E testen. Die genaue Revision und Prüfergebnisse stehen im [Build-Manifest](https://erfan-robot.github.io/multiplayer_cheetah_lab/play/manifest.json). Multiplayer im Browser ist noch nicht freigegeben.

Isoliertes Zwei-Spieler-Projekt. Zum Test bitte einen eigenen Ordner verwenden. Kein Hauptprojekt und keine Kontodaten nötig.

## Start

1. ZIP entpacken und in **Godot 4.7.2 Standard** die Datei project.godot importieren. Getestet unter Linux x86_64. Die offizielle Anleitung nennt 4.4+, aber der Import dieses Pins scheiterte hier mit 4.4.1. Auf dem Mac ist das Toolchain-Paket für Apple Silicon im Manifest aufgeführt. macOS wurde hier nicht ausgeführt.
2. Cheetah ist unter Projekt → Projekteinstellungen → Plugins aktiviert. Den ersten Download des passenden nativen Compilers im Cheetah-Panel abwarten. Internet und Schreibzugriff auf den lokalen Cache werden dafür benötigt. Bei vorhandenem Compiler kann PURR auf dessen ausführbare Datei zeigen.
3. F5 oder lab/main.tscn öffnen und F6. Bei Bedarf Project → Tools → Cheetah → Build. **Solo** startet einen eigenen Test. Die einzelnen Objekt-Szenen benötigen die Hauptszene.
4. Über das Debug-Menü zwei Instanzen starten oder im Projektverzeichnis nach dem ersten Build in zwei Terminals jeweils `godot --path .` ausführen. macOS mit Standardinstallation verwendet z. B. `/Applications/Godot.app/Contents/MacOS/Godot --path .`. Fenster nebeneinander anordnen.
5. A klickt **Host lokal**, B lässt das Codefeld leer und klickt **Join**. Die feste lokale Raumadresse ist 127.0.0.1:7777. Nur ein Host pro Port. **Join Lab** führt B stattdessen über den Störpfad. Die Auswahl rechts daneben gilt nur für diesen Pfad.
6. Im fokussierten Fenster mit Pfeilen gehen, mit Leertaste springen. Von der Startposition zwei Meter zur Mitte gehen, E einmal drücken. Die Box wechselt zwischen Gelb und Grün. Erneut drücken nach 24 Ticks. B verlässt mit **Leave**, wartet auf Solo und klickt **Rejoin**. Der Spieler spawnt neu. Der Boxzustand bleibt beim Host.

## Windows: Bad Image / DLL mit `~` (CHT-11)

Der [Godot-4.8-Windows-Loader](https://github.com/godotengine/godot/blob/4.8-stable/platform/windows/os_windows.cpp#L475-L525) erzeugt im Editor eine temporäre DLL-Kopie mit Präfix `~`, damit die Originaldatei nicht durch den Editor gesperrt bleibt. Das ist normal. Der Fehler `0xC0E90002` wurde durch ein CodeIntegrity-Ereignis 3077 bestätigt: Die temporäre DLL wurde von der Windows-11-Smart-App-Control-Richtlinie `VerifiedAndReputableDesktop` blockiert (Policy-ID `0283ac0f-fff1-49ae-ada1-8a933130cad6`, siehe [Microsoft-Richtlinien](https://learn.microsoft.com/de-de/windows/security/application-security/application-control/app-control-for-business/operations/inbox-appcontrol-policies)). Der PE-Zertifikatstabelleneintrag der unveränderten Vendor-DLL ist leer; sie enthält keine eingebettete Authenticode-Signatur. Eine öffentlich dokumentierte Freigabe für einzelne Apps gibt es bei dieser Richtlinie nicht. Eine offiziell vertrauenswürdig signierte Version vom Hersteller wäre die nachhaltige Lösung; ein erneuter Windows-Start steht aus.

1. Alle Godot-Instanzen schließen. Falls vorhanden, nur die temporäre Datei `addons/purr/bin/~purr_godot.windows.x86_64.dll` entfernen, niemals das Original. Anschließend den festgelegten Godot-4.7.2-Standard-Editor versuchen.
2. Im Projektordner die Originaldatei mit dem folgenden PowerShell-Befehl prüfen:

   ```powershell
   Get-FileHash -Algorithm SHA256 .\addons\purr\bin\purr_godot.windows.x86_64.dll
   ```

   Erwarteter SHA-256 des mitgelieferten, bytegenau mit Purr 0.56.0 abgeglichenen Originals:
   `b3c97c1a0cb85dfeb228d26a757bc5e39e8004ad6c609e372e891f0195b239b3`.
   Wenn die temporäre Datei noch existiert, ihren Hash ebenfalls vergleichen. Bei einem abweichenden Original-Hash die Datei aus dem unveränderten Projekt wiederherstellen; bei abweichender temporärer Kopie den Editor schließen und nur die Kopie neu erzeugen lassen.
3. Bei erneuter Meldung in der Windows-Ereignisanzeige unter **Anwendungs- und Dienstprotokolle → Microsoft → Windows → CodeIntegrity → Operational** die zeitlich passenden Ereignisse 3077 (Blockierung) und 3089 (Signaturinformationen) prüfen. Siehe [Microsoft-Diagnoseanleitung](https://learn.microsoft.com/windows/security/application-security/application-control/app-control-for-business/operations/appcontrol-debugging-and-troubleshooting).

Keine Sicherheitsrichtlinie deaktivieren oder DLL aus unbekannter Quelle installieren. Ein bestätigter Windows-Start steht noch aus.

## Online und Browser

**Relay host** verwendet die Standard-Räume von Cheetah. Den angezeigten Code auf B eintragen und **Join** wählen. Zum Kopieren den Code aus dem HUD ablesen. Ohne Verknüpfung gilt der geteilte Testdienst, für Produktion ein Projekt im Cheetah-Panel verknüpfen. Kein Schlüssel im Archiv. Dieser Pfad wurde nicht live getestet.

Für einen **lokalen PurrRelay-Server** konnte ich im gepinnten Godot-Paket keine dokumentierte Start- und Endpoint-Konfiguration verifizieren. Deshalb gibt es keinen spekulativen Serverbefehl. Host lokal ist direkter Godot-UDP-Transport von Cheetah. Auch der Lab-Proxy ist kein PurrRelay. Eine eigene Serverinstanz und Relay sind getrennte Entscheidungen.

Browser-Smoke-Test nach [offizieller Anleitung](addons/purr/docs/share-link.md) mit Web-Exportvorlagen derselben Godot-Version. Web-Preset hinzufügen, in einen separaten Ordner als index.html exportieren und per lokalem Webserver ausliefern, z. B. im Ausgabeordner `python3 -m http.server 8080 --bind 127.0.0.1`. Zwei sichtbare Fenster auf http://127.0.0.1:8080 öffnen. Relay host und Code-Join testen, Box betätigen, Rejoin prüfen. Der Web-Runner nennt WebRTC/PurrLay. Keine lokalen UDP-Buttons im Browser verwenden. Der öffentliche Solo-Build ist separat durch die Web-Pipeline geprüft. Ein isolierter lokaler Versuch mit dem unveränderten Webexport bestätigte inzwischen direkte WebRTC-DataChannels, nativen CLOSED-Lock und weiterlaufenden Datenverkehr nach Abschalten der WebSocket-Signalisierung. Das ist kein öffentlicher Server, keine verifizierte Anbieter-Schnittstelle und kein WAN-/Rejoin-Nachweis. Das Browser-Menü bleibt öffentlich Solo-only. Ein explizites lokales Testprofil ist davon getrennt (siehe unten).

### Lokaler WebRTC-Menütest (CHT-18, kein Deployment)

Das unveränderte, überprüfte Web-Artefakt bleibt im öffentlichen Build **Solo-only**.
Für den isolierten Test mit einem bereits laufenden, ausdrücklich autorisierten
kompatiblen Signalisierungsdienst auf Loopback:

1. `deno task release:setup`, dann den aktuellen Commit mit `deno task release:web` exportieren.
2. Den bereits geprüften Signalisierungsdienst separat auf `127.0.0.1` starten. Kein Standard- oder externer Endpoint wird ausgewählt.
3. `deno task preview:local-room dist/web-release/<revision-12>/play <signal-port>`.
   Der Preview-Prozess prüft das Manifest und die SHA-256-Hashes der Web-Assets,
   bindet ausschließlich an Loopback, und ergänzt nur die ausgelieferte HTML-Antwort
   vor dem Purr-Runtime-Script. Das Original-Artefakt bleibt unverändert.
4. Die ausgegebene lokale URL in zwei Browserfenstern öffnen. A wählt **Host lokal Web**,
   B tippt den sechsstelligen Raumcode aus dem HUD ein und wählt **Join**.
   Pfeiltasten, Space, E wie im nativen Test. **Raum sperren** verwendet Cheetahs
   `Session.close()`: die laufende Partie darf dabei nicht beendet werden.
   **Leave** und **Rejoin** sind gesondert zu prüfen; nach dem Sperren darf kein
   neuer Gast hinein. Kein TURN/WAN-, Wiederverbindungs- oder Produktionsnachweis.

Das Testprofil erwartet Loopback-HTTP, expliziten Signal-Port 1024–65535 und den
dazu passenden lokalen Runtime-Endpoint. Keine URL-Eingabe im Spielmenü und kein
Fallback auf den externen Testdienst. Der lokale Browser-View enthält ausschließlich
temporäre, lesbare HUD-/Spielzustände für UI-Prüfungen; er exponiert keine Methoden
zum Auslösen von Spielbefehlen und erscheint nicht auf Pages.

## Konfiguration und Debug

Die native Cheetah-Physik in diesem Kandidaten verwendet feste Maße für Arena, Deck und Kapselradius; der Build weist abweichende Geometriewerte zurück. Siehe [nativer Kollisionsversuch](docs/NATIVE-PHYSICS-EXPERIMENT.md). Die drei .tres liegen bei ihren fachlichen Modulen: `modules/networking`, `modules/player` und `modules/simulation`. Direkt im Inspector bearbeiten und speichern. Für geänderte Simulationswerte Editor schließen und aus dem Projektordner ausführen

```sh
godot --headless --import
godot --headless --script tests/build.gd
```

Danach Projekt neu öffnen. Beide Seiten müssen denselben Build haben. Der Build überträgt skalare Werte in die vorhandenen Szenen und Projekteinstellungen. Keine Resource wird ersetzt. Das Skript erwartet die mitgelieferten Szenen- und Knotennamen. Standardwerte für die automatischen Tests beibehalten.

Das HUD zeigt Rolle, lokale ID, Raum, Match-Tick, bestätigten Tick, Hz, RTT, Resyncs, Positionen, letzten simulierten Input und Boxstatus. Remote-Input kann vorhergesagt sein. Der Rohinhalt des letzten Pakets ist nicht verfügbar. Replay-Ticks sind der kumulative Wert again_ticks. Rollbacks ≥ zählt Frames mit Zuwachs, mehrere Korrekturen pro Frame sind möglich. Für Detailmessungen den Cheetah-Profiler im Debugger aufnehmen. Bei fehlendem Spawn Verbindungsstatus, Ports und Build-Diagnosen prüfen.

[Tests und Grenzen](tests/TESTS.md) · [Architektur und Entscheidung](ARCHITECTURE.md) · [Änderungen](CHANGELOG.md)

## Herkunft

[PurrNet/Cheetah-Godot v0.56.0](https://github.com/PurrNet/Cheetah-Godot/tree/91376faa0c2df786d8020eccca7c919d9f7c644c), Commit 91376faa0c2df786d8020eccca7c919d9f7c644c. Beide Add-on-Ordner sind enthalten. Siehe addons/purr/LICENSE, plugin.cfg und purr.json für Version und Compiler-Prüfsummen. Kein automatischer Wechsel auf main. Die offizielle [GDScript-Dokumentation](https://purrnet.dev/docs/cheetah/godot) und die zum Commit gehörenden [Anleitungen](addons/purr/docs/index.md) sind die API-Grundlage. Einstieg über getting-started.md, network.md, spawning.md, input.md, settings.md, testing.md und share-link.md im selben Ordner.

## Fachliche Modulstruktur

Die Projektdateien sind feature-first gruppiert: vier Module unter `modules/`
und die Komposition unter `lab/`. Szenen, Skripte und Konfiguration liegen
beim jeweiligen Feature. [Modulgrenzen, Abhängigkeiten und Migration](docs/MODULE-STRUCTURE.md).
Die Architektur-Seite zeigt außerdem den transitiven Satz weiterer
Projektmodule, die zum Kopieren eines Astes nötig sind.

```sh
deno task test:architecture
deno task architecture:check
```


## Plantool (Entwicklung und Messung)

[Roadmap und Architekturansicht](https://erfan-robot.github.io/multiplayer_cheetah_lab/) · [Architektur direkt](https://erfan-robot.github.io/multiplayer_cheetah_lab/architecture.html) · [Codequalität](https://erfan-robot.github.io/multiplayer_cheetah_lab/quality.html). Die Architekturansicht wird deterministisch aus getrackten GDScript-, Szenen- und Resource-Dateien erzeugt. Sie zeigt statische Referenzen und Modulgrenzen, keinen vollständigen Laufzeit-Callgraph.

Das Projekt pinnt Plantool als Git-Submodule auf den CI-geprüften
experimentellen Next-Batch-Stand (PR 82), nicht auf bewegliches main.

```sh
deno task plan:setup
deno task plan next batch --limit 10 --budget 24000 --format json
deno task plan context CHT-2
deno task plan validate
deno task test
```

`deno task test` startet die typisierten Deno-Runner-Tests und die
Godot-Baseline einschließlich nativer Geometrie und simultaner Netzwerkaktion (keine Node- oder Python-Installation nötig).
Godot 4.7.2 und der passende Cheetah-Compiler bleiben Voraussetzung.
Der ursprüngliche Python-Runner ist als `deno task test:reference`
weiter verfügbar. `plan validate` prüft nur Planung, nicht den Godot-Build.
Keine Veröffentlichung oder externen Relay-Tests im automatischen
Baseline-Lauf. Siehe [Messprotokoll](docs/MEASUREMENT.md).

### Optional pinned standalone architecture generator

```sh
deno task architecture:setup
deno task architecture:generate
deno task architecture:external-check
deno task architecture:quality
```

Open `dist/architecture/architecture.html`. This independently pinned
Godot analyzer uses the feature layout and explicit boundary policy. The
existing diagram and checks remain available; both analyze committed source.
Open `dist/quality/quality.html` for the advisory report, graph and physical
GDScript file spans. GDScript lint and function complexity are not supported.
The findings are not a quality score or PR gate. Neither tool changes game code.

## Release-Testbuild (Linux x86_64)

Der erste CI-Pilot baut eine gezielt lokale Version des Spiels. Er verwendet
exakt gepinnte Godot- und Cheetah-Archive, testet einen isolierten Git-Snapshot,
exportiert und startet den tatsächlichen Release-Build im Headless-Smoke-Test.
Ein erfolgreiches [CI-Artefakt](https://github.com/erfan-robot/multiplayer_cheetah_lab/actions/workflows/release-build.yml)
enthält ein tar.gz, eine Prüfsumme, ein versionsbezogenes Manifest und
Lizenzhinweise. Keine automatische GitHub-Release- oder
VM-Veröffentlichung dieses Linux-Artefakts.

```sh
deno task release:setup
deno task release:build
```

[Release-Pipeline und Grenzen](docs/RELEASE-PIPELINE.md).

## Release-Testbuild (statisches Web)

```sh
deno task release:setup
deno task release:web
```

Der Web-Build verwendet die gleiche native Testbasis und prüft das tatsächliche
exportierte Spiel zusätzlich in Chromium. Das geprüfte `/play/`-Verzeichnis,
Archiv und Manifest werden als temporäres [Actions-Artefakt](https://github.com/erfan-robot/multiplayer_cheetah_lab/actions/workflows/release-build.yml)
bereitgestellt. Pages baut und prüft unabhängig denselben Commit und veröffentlicht ausschließlich
das verifizierte Browser-Payload einschließlich Manifest unter [`/play/`](https://erfan-robot.github.io/multiplayer_cheetah_lab/play/).
Die Web-Version ist Solo-only; kein Server oder Relay wird bereitgestellt.

### Recording und Replay (CHT-24)

[Technischer Nachweis: natives Replay und Native → Web](docs/REPLAY-VERIFICATION.md).
CHT-24 prüfte zunächst die vorhandene Session-API nur über CLI-/CI-Tests. Die
separate Benutzeroberfläche aus CHT-25 ist unten beschrieben; der normale
Solo-Modus bleibt der öffentliche Standard.

## Lokale Replay-Dateien (Solo)

In einem lokalen Solo-Spiel werden die nativen Purr-Ticks aufgenommen. **Replay speichern** lädt die tatsächliche `.purrrec`-Datei im Browser herunter; nach **Leave** bleibt die letzte Aufnahme zum Speichern verfügbar. Auf dem Desktop öffnet sich ein lokaler Speicherdialog. **Replay öffnen** wählt später eine Datei aus; alternativ eine einzelne `.purrrec`-Datei auf das Browserfenster ziehen. Die Datei wird nur lokal gelesen, nie an einen Server geschickt.

Der Player startet pausiert am Anfang, **Play/Pause** steuert die Wiedergabe, **Anfang/Ende** sucht den jeweiligen Tick, und **Zurück zum Spiel** beendet die Replay-Ansicht. Der Player akzeptiert nur ein passendes Datenlayout mit vollständig übereinstimmenden nativen Tick-Hashes (auch zwischen Native und Web). Ungültige, inkompatible oder zu große Dateien bleiben abgelehnt. Begrenzung für gespeicherte/importierte Dateien: 8 MiB und 36.000 Ticks (10 Minuten bei 60 Hz). Purr hält die jüngsten 10 Sekunden als schnellen Zeitreise-Cache; die Aufnahme enthält trotzdem den Matchbeginn (im Browser-Test über 660 Ticks geprüft, keine 10-Minuten-Lastprüfung). Native Dateidialoge sind implementiert; die tatsächliche Dateiauswahl unter Windows/macOS ist noch nicht manuell geprüft. Die öffentliche Seite bleibt weiterhin Solo-only; der separate lokale WebRTC-Raumtest wird nicht verändert.
