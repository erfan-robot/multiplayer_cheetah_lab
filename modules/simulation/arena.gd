class_name LabArena
extends SimulatedIdentity

## Player scene compiled into this match.
@export var pawn: PackedScene
## Absolute X spawn offset.
@export var spawn_x: float = 2.5
## Occupant of the left spawn, zero when vacant.
var first: int = 0

func _ready() -> void:
	Simulated.on(Simulated.player_joined, _join)
	Simulated.on(Simulated.player_left, _leave)

func _join(player: int) -> void:
	var body: LabPawn = pawn.instantiate() as LabPawn
	body.position = Vector3(spawn_x, 0.0, 0.0)
	body.seat = 2
	if first == 0:
		first = player
		body.seat = 1
		body.position = Vector3(-spawn_x, 0.0, 0.0)
	body.give_ownership(player)
	add_sibling(body)

func _leave(player: int) -> void:
	if first == player:
		first = 0
