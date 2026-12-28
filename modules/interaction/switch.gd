class_name LabSwitch
extends SimulatedIdentity

## Duration of lock in ticks.
@export var cooldown: int = 24
## Ticks remaining until next activation.
var remaining: int = 0
## Total accepted activations. Odd means on.
var changes: int = 0
## Player who last flipped the switch.
var actor: int = 0

func _ready() -> void:
	Simulated.on(tick, _advance)

func _advance(_delta: float) -> void:
	if remaining > 0:
		remaining -= 1

## Toggle once per lock interval.
func activate(player: int) -> void:
	if remaining == 0:
		changes += 1
		actor = player
		remaining = cooldown
