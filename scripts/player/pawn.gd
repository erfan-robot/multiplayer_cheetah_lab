class_name LabPawn
extends SimulatedCharacterBody3D

## Assigned seat, independent of reconnect ID.
var seat: int = 0
## Vertical speed in metres per second.
var vertical: float = 0.0
## Captured in simulated tick; never query Godot contacts from presentation.
var grounded: bool = false
var wall_contact: bool = false
## Last simulated direction, including prediction.
var direction: Vector2 = Vector2.ZERO
## Jump edge memory.
var jumping: bool = false
## Use edge memory.
var using_box: bool = false
## Tick of a valid in-range attempt, even if the cooldown rejects it.
var attempt_tick: int = -1
## Horizontal speed in metres per second.
@export var speed: float = 5.0
## Upward impulse in metres per second.
@export var jump_speed: float = 7.5
## Downward acceleration.
@export var gravity: float = 20.0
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
	velocity.x = direction.x * speed
	velocity.z = direction.y * speed
	if jump and not jumping and is_on_floor():
		velocity.y = jump_speed
	jumping = jump
	velocity.y -= gravity * delta
	move_and_slide()
	grounded = is_on_floor()
	# Once grounded, downward velocity is no longer an airborne state.
	if grounded and velocity.y < 0.0:
		velocity.y = 0.0
	wall_contact = is_on_wall()
	vertical = velocity.y
	# Physics applies displacement after the tick callback. Use the
	# authoritative start-of-tick position for the interaction range.
	if use and not using_box and position.length_squared() <= reach * reach:
		attempt_tick = Match.tick
		for box: LabSwitch in Simulated.find_all(LabSwitch):
			box.activate(owner_id)
	using_box = use
