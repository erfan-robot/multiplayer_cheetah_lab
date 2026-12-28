class_name LabView
extends Node3D

var _cyan: Color = Color("38e7e2")
var _orange: Color = Color("ff8357")
var _switch: MeshInstance3D
var _marker: MeshInstance3D
var _avatars: Dictionary[int, LabAvatarView] = {}

func _ready() -> void:
	RenderingServer.set_default_clear_color(Color("0a1324"))
	var camera: Camera3D = Camera3D.new()
	add_child(camera)
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = 14.6
	camera.position = Vector3(0, 17, 15)
	camera.look_at(Vector3(0, 0, -0.5))
	var sun: DirectionalLight3D = DirectionalLight3D.new()
	add_child(sun)
	sun.rotation_degrees = Vector3(-55, -28, 0)
	sun.shadow_enabled = true
	var cfg: SimulationConfig = preload("res://modules/simulation/simulation_config.tres")
	var w: float = cfg.half_width
	var d: float = cfg.half_depth
	var h: float = cfg.step_height
	_block(self, Vector3(0,-0.25,0), Vector3(w*2,0.5,d*2), Color("294361"))
	for i: int in range(-int(w)+1, int(w)):
		_block(self, Vector3(i,0,0), Vector3(0.018,0.01,d*2), Color("45617b"))
	for i: int in range(-int(d)+1, int(d)):
		_block(self, Vector3(0,0,i), Vector3(w*2,0.01,0.018), Color("45617b"))
	for side: int in [-1,1]:
		_block(self, Vector3(side*(w+0.12),0.4,0), Vector3(0.24,0.8,d*2), Color("6689ab"))
		_block(self, Vector3(0,0.21,side*(d+0.12)), Vector3(w*2,0.42,0.24), Color("6689ab"))
	_block(self, Vector3(0,h/2,-(d+2)/2), Vector3(4,h,d-2), Color("59769a"))
	_marker = _block(self, Vector3.ZERO, Vector3.ONE*0.55, Color("b798ff"))
	_switch = _block(self, Vector3(0,0.46,0), Vector3.ONE*0.92, Color.WHITE)

func _block(parent: Node3D, at: Vector3, size: Vector3, tint: Color) -> MeshInstance3D:
	var node: MeshInstance3D = MeshInstance3D.new()
	var shape: BoxMesh = BoxMesh.new()
	shape.size = size
	node.mesh = shape
	var paint: StandardMaterial3D = StandardMaterial3D.new()
	paint.albedo_color = tint
	node.material_override = paint
	node.position = at
	parent.add_child(node)
	return node

## Render a local copy. Never add visual children to a rollback entity.
func draw_state(box: LabSwitch, beacon: LabBeacon) -> String:
	_marker.position = beacon.position
	(_switch.material_override as StandardMaterial3D).albedo_color = Color("a9ff70") if box.changes % 2 else Color("ffc44f")
	var report: String = "Box ×%d   ID %d   Sperre %d" % [box.changes,box.actor,box.remaining]
	for avatar: LabAvatarView in _avatars.values():
		avatar.visible = false
	for pawn: LabPawn in Simulated.find_all(LabPawn):
		var slot: int = pawn.seat
		if not _avatars.has(slot):
			var avatar: LabAvatarView = LabAvatarView.new()
			add_child(avatar)
			_avatars[slot] = avatar
			var width: float = (preload("res://modules/player/player_config.tres") as PlayerConfig).radius * 2
			_block(avatar, Vector3(0,0.7,0), Vector3(width,1.4,width), _cyan if slot == 1 else _orange)
			_block(avatar, Vector3(0,1.1,width/2), Vector3(width*0.8,0.23,0.08), Color("102038"))
		_avatars[slot].visible = true
		_avatars[slot].project_pose(pawn.position, pawn.vertical, pawn.direction)
		report += "\nP%d  #%d   %s   Input %s  Space %s  E %s" % [slot,pawn.owner_id,pawn.position,pawn.direction,pawn.jumping,pawn.using_box]
	return report


## Detached local display values for verification; never returns a source node.
func projected_avatars() -> Dictionary:
	var result: Dictionary = {}
	for slot: int in _avatars:
		var avatar: LabAvatarView = _avatars[slot]
		result[slot] = {"position": avatar.position, "visible": avatar.visible, "motion": avatar.motion_state}
	return result
