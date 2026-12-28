class_name LabPawn
extends SimulatedIdentity

## Assigned seat, independent of reconnect ID.
var seat: int = 0
## Vertical speed in metres per second.
var vertical: float = 0.0
## Last simulated direction, including prediction.
var direction: Vector2 = Vector2.ZERO
## Jump edge memory.
var jumping: bool = false
## Use edge memory.
var using_box: bool = false
## Horizontal speed in metres per second.
@export var speed: float = 5.0
## Upward impulse in metres per second.
@export var jump_speed: float = 7.5
## Downward acceleration.
@export var gravity: float = 20.0
## Horizontal half extent.
@export var radius: float = 0.4
## Inside edge of east wall.
@export var half_width: float = 8.0
## Inside edge of south wall.
@export var half_depth: float = 5.0
## Raised deck height.
@export var step_height: float = 0.65
## Interaction distance from origin.
@export var reach: float = 2.0

func _ready() -> void:
	Simulated.on(tick, _advance)
	Simulated.on(Simulated.player_left, _leave)

func _leave(player: int) -> void:
	if owner_id == player:
		queue_free()

func _advance(delta: float) -> void:
	direction = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	var jump: bool = Input.is_key_pressed(KEY_SPACE)
	var use: bool = Input.is_key_pressed(KEY_E)
	var p: Vector3 = position
	var deck: float = 0.0
	if absf(p.x) < 2.0 + radius and p.z < -2.0 + radius:
		deck = step_height
	if jump and not jumping and p.y <= deck and vertical <= 0.0:
		vertical = jump_speed
	jumping = jump
	vertical -= gravity * delta
	p.y += vertical * delta
	var x: float = clampf(p.x + direction.x * speed * delta, radius - half_width, half_width - radius)
	var z: float = clampf(p.z + direction.y * speed * delta, radius - half_depth, half_depth - radius)
	if p.y < step_height and position.y < step_height:
		if absf(x) < 2.0 + radius and p.z < -2.0 + radius:
			x = p.x
		if absf(x) < 2.0 + radius and z < -2.0 + radius:
			z = p.z
	p.x = x
	p.z = z
	deck = 0.0
	if absf(x) < 2.0 + radius and z < -2.0 + radius:
		deck = step_height
	if p.y <= deck:
		p.y = deck
		vertical = 0.0
	position = p
	if use and not using_box and p.length_squared() <= reach * reach:
		for box: LabSwitch in Simulated.find_all(LabSwitch):
			box.activate(owner_id)
	using_box = use
