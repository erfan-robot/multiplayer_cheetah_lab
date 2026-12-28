class_name LabBeacon
extends SimulatedIdentity

## Full travel cycle in ticks.
@export var period: int = 180
## Maximum horizontal offset.
@export var amplitude: float = 3.0
## Tick within current cycle.
var phase: int = 0

func _ready() -> void:
	Simulated.on(tick, _advance)

func _advance(_delta: float) -> void:
	phase = (phase + 1) % period
	position = Vector3(amplitude * (1.0 - absf(4.0 * float(phase) / float(period) - 2.0)), 1.6, -3.4)
