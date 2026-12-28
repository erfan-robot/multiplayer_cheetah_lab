# Abnahmeprotokoll

Im Projektordner mit Python 3.10+ und installiertem passendem purr nach dem ersten Editor-Build ausführen. Editor vorher schließen.

```sh
GODOT=/Applications/Godot.app/Contents/MacOS/Godot python3 tests/run.py
# Linux mit godot im PATH
python3 tests/run.py
```

Der Runner importiert, übernimmt die Resource-Werte, baut das Match, startet Solo und anschließend je ein frisches Host-/Client-Paar. Er erwartet die ausgelieferten Standardwerte, freie UDP-Ports 7777 und 7778 sowie eine freie lokale Loopback-Verbindung. Timeout, Diagnosen, fehlendes PASS und ungleiche Snapshots brechen den Lauf ab. Bei gestörtem Systemstart kann eine Wiederholung nach dem ersten Import erforderlich sein. Der Test verändert die eingetragenen Werte in den Szenen und project.godot entsprechend den Resources.

## Historische analytische Baseline unter Linux x86_64 mit Godot 4.7.2

| Pfad | RTT beim Ablesen | erneut simulierte Client-Ticks | bestätigter Tick | Welthash beider Prozesse |
|---|---:|---:|---:|---|
| direkt, danach Leave/Rejoin | 7 ms | 6 | 224 | 75b750b313470dcb |
| 90 ms zusätzlich je Richtung | 200 ms | 132 | 276 | fd63de9934be4d6b |
| 5 % Verlustwahrscheinlichkeit | 14 ms | 11 | 206 | a7108e1aa1a602cf |
| Jitter 0–50 ms | 76 ms | 30 | 223 | a8be320407fd9cf3 |
| verspätete Client-Pakete | 14 ms | 143 | 236 | dea504e550496b2c |

Solo bestand Bewegung, E und die rechte Wand bei x=7,6. Im Paar springt der Host, der Gast bewegt sich zur Box und aktiviert sie. Die lokale Positionsänderung wird nach sechs Ticks geprüft. Beim Latenzlauf müssen erneut simulierte Ticks auftreten. Beide Seiten vergleichen zusätzlich zum sichtbaren Ruhezustand die nichtleeren Hashes über Session.pause, show_tick und travel. Nur die Ticknummer wird über eine temporäre Datei ausgetauscht. Im Direktlauf prüft der Host den Wechsel von zwei Spielern auf einen und zurück. Der Gast prüft Pawn und erhaltene Box nach dem Rejoin.

Messwerte sind Stichproben, keine garantierten Grenzwerte. Zufall, Scheduling und Eingabedauer ändern sich pro Lauf. Je Paar wird ein gemeinsamer Tick nach der Interaktion geprüft. Es gibt keinen Beweis für identische Zustände zu allen Zeiten. Der Modus Late input hält in jedem Block von 60 Client-Datagrammen ungefähr 15 für 220 ms zurück. Redundante Eingaben können früher eintreffen. Der Proxy manipuliert keine Nutzlast. Das vollständige Konsolenprotokoll liegt in results.log.

## Manuell noch prüfen

1. Zwei sichtbare Fenster wie im README starten. P1 und P2 jeweils in alle vier Außenwände laufen lassen. Diagonal weitertasten, dann loslassen. Erwartet werden gleiche Endpositionen und kein Durchtritt. Am Podest frontal laufen, springen und landen. Fußhöhe 0,65 auf dem Deck, sonst 0. Den violetten Würfel auf beiden Seiten beobachten.
2. Mit beiden Figuren zur Mitte gehen. E gleichzeitig drücken und gedrückt halten. Ein Farbwechsel, gleiche letzte ID und nach 24 Ticks keine weitere Änderung ohne erneuten Druck. Danach mit der anderen Figur umschalten.
3. B per Join Lab verbinden, Latency wählen, mehrmals Richtung wechseln. Die lokale Figur reagiert vor Ablauf der RTT. A zwischendurch springen lassen. Bei B Replay-Ticks und danach den Stillstand vergleichen. Loss, Jitter und Late input einzeln prüfen. Das Farbfeedback darf nach Korrektur nicht mehrfach als dauerhafte Aktivierung zählen.
4. B auf Blackout setzen, bis der Host den Spieler entfernt. Auf Clean zurückstellen, eventuell Leave und dann Rejoin. Erwartet werden zwei Figuren, kein verwaister Avatar und der alte Boxzähler. Bei regulärem Leave wird eine neue Solositzung erzeugt.
5. Online und Web nach README separat testen. Die lokale Testreihe deckt weder die visuelle Qualität noch die Erreichbarkeit externer Dienste ab.

## Unabhängige Reproduktion der analytischen Baseline am 28.12.2026

Alle 317 mitgelieferten Add-on-Dateien entsprechen bytegenau dem offiziellen
Cheetah-Godot-Commit `91376faa0c2df786d8020eccca7c919d9f7c644c`.
Godot Standard 4.7.2 (`ed1daf0bf`) und die Compiler-Version 0.56.0 wurden
aus den offiziellen Archiven bezogen, mit den veröffentlichten SHA512-
bzw. SHA256-Werten geprüft und in einem isolierten lokalen Verzeichnis
verwendet.

Der erste Import scheiterte ausschließlich daran, dass Godot sein
ObjectDB-Snapshot-Verzeichnis unter dem Projekt-Userdata-Verzeichnis
nicht rekursiv anlegte. Das erwartete Verzeichnis wurde im isolierten
Userdata-Ordner vorab erstellt. Am Projektquellcode und Test-Runner wurde
nichts verändert. Der erneute vollständige Lauf bestand in 45,749 s:
Solo, direktes Paar inklusive Rejoin, Latenz, Verlust, Jitter und
verspätete Pakete. Alle fünf Paare hatten identischen bestätigten Tick,
Welthash und geprüften Settled-State. Keine Relay-, Web- oder visuelle
Abnahme. Einzelwertmessungen, auch für Rollback und RTT, sind noch keine
Garantien.

Ausführliches [Maschinenprotokoll](evidence/baseline-2026-12-28.json)
und [Konsolenlog](evidence/baseline-2026-12-28.log) inklusive des
ersten fehlgeschlagenen Imports. Diese Laufzeiten sind technische
Wartezeit, kein Nachweis eingesparter KI-Arbeitszeit.

## Deno-Test-Runner (CHT-3)

```sh
deno task test
```

Das führt zuerst die typisierten Runner-Tests aus, dann exakt die lokale
Godot-Testfolge einschließlich des Status-Probes. Der alte Python-Runner
bleibt als `deno task test:reference` zum Vergleich erhalten.

`GODOT` kann auf die vorhandene native Godot-Datei zeigen. Damit die enge
Deno-Prozessberechtigung auf den korrekten Pfad aufgelöst wird, muss dessen
Verzeichnis auch in PATH stehen. Beispiel macOS:

```sh
export PATH="/Applications/Godot.app/Contents/MacOS:$PATH"
export GODOT="/Applications/Godot.app/Contents/MacOS/Godot"
deno task test
```

Bei einer abweichend benannten Installation die konkrete ausführbare Datei
statt einer pauschalen Prozessfreigabe zulassen:

```sh
deno run --no-lock --no-npm --no-remote --allow-read=.godot --allow-write=.godot --allow-env=GODOT --allow-run="$GODOT" tests/run.ts
```

Der Runner selbst schreibt nur in den ignorierten .godot-Ordner. Wie beim
Python-Runner führen die Godot-Kindprozesse den vorhandenen Projekt-Build
aus und können die vorhandenen skalaren Resource-Werte in die Szenen
übertragen. Zum Test deshalb eine isolierte Arbeitskopie nutzen. Kein
externer Relay-Test oder Accountzugriff.


## Native Physik auf der übernommenen Modulstruktur (CHT-6)

Die unveränderten fünf Netzwerkprofile, Status-/Avatar-Witnesses und Solo werden
zusätzlich zum nativen Geometrie-Probe und konkurrierenden Same-Tick-Test
ausgeführt. Der Geometrie-Probe beobachtet Aufsteigen auf die Stufe, offene
Tür, Anstieg auf der Rampe, Sprung/Landung und Kontakt am geschlossenen
Türpfosten. Zwei Spieler dürfen sich noch nicht gegenseitig blockieren.
Der Same-Tick-Test prüft beide echten Eingabeversuche, genau eine akzeptierte
Betätigung, Client-Replay und einen gleich bestätigten Hash. Der native
Kandidat und seine Grenzen sind unter [Physikversuch](../docs/NATIVE-PHYSICS-EXPERIMENT.md)
und im separaten [Integrationsbeleg](evidence/cht6-feature-layout-integration-2026-12-28.json) dokumentiert.
