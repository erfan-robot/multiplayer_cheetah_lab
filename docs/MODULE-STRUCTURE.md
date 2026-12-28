# CHT-13 · Fachliche Module und kopierbare Äste

Der ursprüngliche Feature-first-Refactor gruppierte dieselben Projektartefakte nach Verantwortlichkeiten statt Dateitypen. Die folgenden Strukturmessungen dokumentieren diesen historischen Refactor, noch ohne CHT-6. Die native Physik wird in einem darauf basierenden Kandidaten geprüft.

```text
modules/
  interaction/       LabSwitch + interaction_box.tscn
  networking/        LabSession, LabSessionStatus, LinkLab, NetworkConfig + .tres
  player/            LabPawn, LabAvatarView, PlayerConfig + .tres + player.tscn
  simulation/        LabArena, LabBeacon, SimulationConfig + .tres
lab/                 main.tscn, main.gd, world.gd
```

Die lokale Avatarprojektion bleibt lesend und getrennt von der
autoritativen Pawn-Simulation, auch wenn beide im Player-Feature wohnen.
Das ganze Lab verbindet die Features. Ein Feature sollte nicht die
Komposition importieren.

## Abhängigkeitsrichtung

Ein Pfeil bedeutet eine statisch erkannte Referenz der linken Gruppe auf
die rechte Gruppe. Die Pfeile sind keine Ereignis- oder Laufzeitreihenfolge.

```text
lab ──→ networking
 │
 ├────→ simulation ──→ player ──→ interaction
 ├───────────────────→ player
 └─────────────────────────────→ interaction
```

| Ast | Weitere Projektmodule, die beim statischen Kopieren benötigt werden |
|---|---|
| interaction | keine (Leaf) |
| networking | keine (Leaf) |
| player | interaction |
| simulation | player, interaction |
| lab | networking, simulation, player, interaction |

Das ist die transitive Hülle **innerhalb** der analysierten Projektdateien,
kein Beweis für JavaScript-Paket- oder alleinstehende Godot-Kompatibilität.
Godot, das gepinnte Cheetah-Add-on, Input Map, Projektsettings und dynamische
Verknüpfungen bleiben gegebenenfalls nötig. Das Kopieren der verknüpften Ordner an die gleichen kanonischen
`modules/…`-Pfade muss je Zielprojekt getestet werden.

## Automatische Prüfung

`deno task architecture:check` baut den Graphen aus getrackten GDScript-,
Szenen- und Resource-Dateien auf. `featurePolicy` in
`tools/architecture.ts` erlaubt genau die fachlichen Richtungen oben.
Unerlaubte statische Referenzen, zyklische Module, alte Asset-Typ-Ordner
und aufgelöste Projektpfade ohne tatsächliche Datei schlagen fehl.
Bei einer legitimen neuen Modulgrenze muss die Regel bewusst angepasst
und getestet werden. `deno task test:architecture` prüft auch einen
absichtlich eingebauten Rückwärtsverweis, einen fehlenden Pfad,
Transitivität und HTML-Escaping.

Die öffentliche Architekturansicht (nach Übernahme dieses Branches) zeigt
diese Abhängigkeiten, Leaf-Status, transitive Mitkopierliste und den
exakten Git-Stand. Sie speichert keine Kopie des Graphen als zweite Source
of Truth; beim Build wird er neu aus den echten Projektdateien ermittelt.
Die lexikalische Klassenerkennung und literalen res://-Pfade sind
deterministisch, aber kein vollständiger Callgraph. Dynamische Lookups,
Signale und externe APIs sind nicht erfasst.

## Gemessener Strukturvergleich

| Kennzahl | Vorher | Feature-first |
|---|---:|---:|
| Projektdateien | 19 | 19 |
| Alle statischen Quellreferenzen | 31 | 31 |
| Modulübergreifende Quellreferenzen | 26 | 19 |
| Eindeutige Modulrichtungen | 18 | 6 |
| Module in statischen Zyklen | 4 | 0 |

Die gleiche Quelldatei-Abhängigkeitsmenge ist erhalten; nur die Gruppierung
ändert sich. Eine lokale 4B-Modellanfrage erhielt denselben öffentlichen
Graphen und schlug sieben Gruppen vor, ließ aber zwei Dateien aus
(17/19) und erfüllte nur zwei der fünf vorab definierten fachlichen
Zusammengehörigkeitsmengen. Der Refactor verwendet stattdessen die
vorab definierte vollständige Feature-Zuordnung. Kein Modellcode und
keine automatische Modell-Dateiverschiebung. Diese Beobachtung belegt
einen Strukturvorteil für dieses Lab, keinen allgemeinen
Produktivitätsgewinn durch Plantool oder durch ein Sprachmodell.

## Migration

Die folgende Zuordnung wurde vollständig geprüft. Alle 13 GDScript-UID-Dateien
sind unverändert neben ihren Skripten mitgezogen. Die 19 Artefakte sind
bytegleich nach Anwendung der deklarierten Pfadersetzungen; die
testrelevanten Projektverweise wurden analog aktualisiert. Historische
Testbelege bleiben unverändert.

| Vorher | Jetzt |
|---|---|
| `resources/network_config.tres` | `modules/networking/network_config.tres` |
| `resources/player_config.tres` | `modules/player/player_config.tres` |
| `resources/simulation_config.tres` | `modules/simulation/simulation_config.tres` |
| `scenes/interaction_box.tscn` | `modules/interaction/interaction_box.tscn` |
| `scenes/main.tscn` | `lab/main.tscn` |
| `scenes/player.tscn` | `modules/player/player.tscn` |
| `scripts/app/main.gd` | `lab/main.gd` |
| `scripts/app/network_config.gd` | `modules/networking/network_config.gd` |
| `scripts/app/player_config.gd` | `modules/player/player_config.gd` |
| `scripts/app/simulation_config.gd` | `modules/simulation/simulation_config.gd` |
| `scripts/interaction/switch.gd` | `modules/interaction/switch.gd` |
| `scripts/networking/link_lab.gd` | `modules/networking/link_lab.gd` |
| `scripts/networking/session_adapter.gd` | `modules/networking/session_adapter.gd` |
| `scripts/networking/session_status.gd` | `modules/networking/session_status.gd` |
| `scripts/player/pawn.gd` | `modules/player/pawn.gd` |
| `scripts/presentation/avatar_view.gd` | `modules/player/avatar_view.gd` |
| `scripts/presentation/world.gd` | `lab/world.gd` |
| `scripts/simulation/arena.gd` | `modules/simulation/arena.gd` |
| `scripts/simulation/beacon.gd` | `modules/simulation/beacon.gd` |

Der unabhängige Physik-Draft referenzierte alte Pfade. CHT-6 wurde anhand dieser Zuordnung auf einen separaten Kandidaten übertragen, wobei die Ausgangsdateien vor jeder Änderung bytegenau nach Pfadersetzung geprüft wurden. Main bleibt bis zur Freigabe der Physik unverändert.

## Darstellungsvarianten (CHT-14)

Alle Ansichten werden aus dem gleichen, bei jedem Build neu erzeugten
statischen Graphen abgeleitet:

- **SVG-Moduldiagramm** mit gerichteten Referenzen und anklickbaren
  Modulknoten. Türkis sind die statischen Leaves. Als SVG herunterladbar.
- **Modulkarten und Datei-/Klassenliste** mit direkten und transitiven
  Projektabhängigkeiten und Git-Links.
- **PlantUML-Komponentendiagramm** (`modules.puml`) und
  **PlantUML-Datei-/Klassenansicht** (`files.puml`): Textdateien zum
  optionalen lokalen Rendern, nach der offiziellen
  [Komponenten-Syntax](https://plantuml.com/component-diagram) bzw.
  [Klassendiagramm-Syntax](https://plantuml.com/class-diagram).

Deno erzeugt die Diagramme deterministisch ohne weitere Laufzeitabhängigkeit
oder Remote-Dienst. Der PlantUML-Export wurde zusätzlich mit dem offiziellen
lokalen PlantUML 1.2026.10 in Sandbox-Konfiguration erfolgreich zu SVG
gerendert (keine Java-/PlantUML-Installation als Projektvoraussetzung).
Für dieselbe Revision waren alle vier Architektur-Artefakte bei zwei
Builds bytegenau identisch. GitHub Pages veröffentlicht nur die sechs
explizit erlaubten Ausgabedateien, keine Rohdaten oder privaten Logs.
Keine automatische Erzeugung von Sequenzdiagrammen oder Behauptung
verifizierter Runtime-Datenflüsse.
