# Architektur und Integrationsentscheidung

[Automatisch erzeugte Architekturübersicht mit aktuellen Quellreferenzen](https://erfan-robot.github.io/multiplayer_cheetah_lab/architecture.html). Dieses Dokument beschreibt die native Cheetah-3D-Kollisionsvariante, die auf dem übernommenen Feature-first-Refactor aufsetzt. Sie bleibt bis zur Abnahme in einem separaten Kandidaten-Branch. [Modulstruktur und überprüfte Abhängigkeiten](docs/MODULE-STRUCTURE.md).

## Datenfluss

Die Hauptszene besitzt Arena, Schalter und den violetten Würfel. LabArena erzeugt bei player_joined einen LabPawn, wählt den freien Platz und übergibt Ownership. Beim Austritt entfernt sich der Pawn im simulierten Ereignis. Eine Spieler-ID gilt für eine Sitzung. Die Farbe bezeichnet den Platz. Eine erneute Anmeldung stellt kein Profil wieder her.

Der einzige Simulationsschritt ist Cheetahs Tick. LabPawn ist ein `SimulatedCharacterBody3D` mit Kapsel; der Controller liest den Input seines Owners, setzt die horizontale Geschwindigkeit, integriert Sprung und Gravitation und ruft Cheetahs dokumentiertes `move_and_slide()` auf. Die statischen Collider für Boden, Außenwände, Deck, Stufe, Türpfosten und Rampe sind in der Hauptszene definiert. Spieler kollidieren weiterhin nicht miteinander. Box und bewegter Würfel sind logische Interaktionsobjekte. Grounded, Wall-Kontakt und vertikale Geschwindigkeit werden innerhalb des simulierten Ticks erfasst. Der lokale Avatar liest diese Werte ausschließlich. Keine parallele Godot-Bewegungsroutine. Dieser Abschnitt beschreibt die festgelegte kleine Testgeometrie, nicht jedes mögliche Level.

E löst bei steigender Flanke innerhalb der Reichweite zur autoritativen Start-of-Tick-Position eine Zustandsänderung am Schalter aus. Der Cooldown verhindert doppelte Betätigung während der Sperre. Zwei Eingaben im gleichen Tick werden nach der Simulationsreihenfolge behandelt. Die Anzeige leitet Farbe aus dem Zähler ab. Die Würfelphase ist ganzzahlig und umlaufend. Keine lokalen Effekte, Wanduhren, zufälligen Werte oder unabhängige Godot-Physikroutinen im Match. Cheetah führt Prediction, Wiederholung und Korrektur aus. Das Lab verändert nur Datagramme außerhalb der Simulation.

LabView liest pro Frame die sichtbaren Zustände und hält ein Mesh pro Sitzplatz. Die statische Kamera und der HUD gehören zum lokalen Client. Für einmalige Effekte bei der späteren Integration bestätigte Ereignisse nutzen. Den sichtbaren Transform nicht in den simulierten Zustand zurückschreiben.

## Vertrag mit Mimico

| System | Anschluss | Verantwortung |
|---|---|---|
| GameManager | LabSession.host, join_room, leave, reconnect, snapshot | Menü, Szenenwechsel, Verbindungsfehler und Retry-Strategie |
| Signal Bus | LabSession.notice und Session-Ereignisse lokal abonnieren | UI und Dienste entkoppeln. Niemals einen globalen Bus aus einem Replay auslösen |
| InputManager | LabPawn._advance, dokumentierte Aktionen aus input.md | Belegung über Input Map, ggf. typisiertes SimulatedInput für ein bereits vorhandenes Mapping |
| ControlledScript | LabView.draw_state, LabPawn.is_owner | lokale Kamera und Animation. Netzwerkspieler erhalten keine zweite Bewegungsroutine |
| FSM | LabPawn.tick-Anbindung und typisierte Match-Felder | Zustände, Wechsel und Timer im Match. Animations-FSM bleibt lokal |
| PlayerBlackboard | seat, direction, vertical, jumping, using_box, grounded, wall_contact, attempt_tick, owner_id | Gameplay-Felder als Match-Zustand, lokales Blackboard als lesende Projektion |
| Resources | tests/build.gd, modules/*/*_config.tres | Balance im Inspector, skalare Werte vor dem Build übertragen, identische Builds verteilen |

Dies sind Integrationsstellen, keine vollständigen Implementierungen der vorhandenen Core-Systeme. Session.start und der Raumzugriff sind inzwischen hinter LabSession gekapselt (CHT-8). LabSessionStatus ist das typisierte lokale Status-DTO (CHT-9); das rohe Snapshot-Dictionary bleibt kompatibel. LabAvatarView hält ausschließlich die lesende lokale Avatarprojektion (CHT-5).

## Empfehlung

Cheetah für einen zweiten isolierten Versuch übernehmen. Es kann einen eigenen Tick-Dispatcher, Transport der Spielereingaben, Vorhersage, Zustandshistorie, Rollback, Korrekturen und Spawn-Replikation für die simulierten Typen ersetzen. Die lokale Abnahme zeigt noch keine Eignung für eine beliebig große Welt oder den produktiven Relay-Betrieb.

Eigene Aufgaben bleiben Spielregeln, Ressourcen-Pipeline, Avatar und Animation, Kameraführung, Persistenz, Login, Rechte, Matchmaking-Regeln, Wiederherstellung von Inventar, Telemetrie und Betrieb. Player Hosted vertraut dem Host. Über einen dedizierten Server bei kompetitiven oder persistenten Spielen gesondert entscheiden.

1. Den echten Player als rein visuelles Kind eines lokalen View-Knotens einsetzen. Lokalen Sitz über is_owner identifizieren. Alle eigenen _physics_process-Bewegungen für diese Figur deaktivieren.
2. Eine Aktion und einen FSM-Wechsel pro Schritt übertragen. Nur typisierte, rückspielbare Werte übernehmen. Nach jedem Schritt tests/run.py ausführen.
3. Die native Testgeometrie aus CHT-6 auf einen tatsächlichen Levelabschnitt übertragen. Spawn, Randkontakt, Landung und gleichzeitiges E erneut prüfen; keine parallele Physikauflösung einbauen. Siehe [Kollisionsversuch](docs/NATIVE-PHYSICS-EXPERIMENT.md).
4. Auf Apple Silicon und einem zweiten Gerät denselben Build, Rejoin, Relay und Web prüfen. Kosten pro Tick, CPU-Spitzen bei Replays, Bandbreite und sichtbare Korrekturen mit dem realen Spieler messen. Vor einer Migration des Core Frameworks Zielwerte festlegen und einen längeren Test mit wechselnden Netzbedingungen durchführen.

[Plattform- und Transportabnahme](docs/PLATFORM-ACCEPTANCE.md) trennt lokale, externe und Browser-Nachweise.
