extends SceneTree

var _net: LabSession
var _pawn: LabPawn

func _initialize() -> void:
	change_scene_to_file("res://scenes/main.tscn")
	_run.call_deferred()

func _run() -> void:
	while current_scene == null:
		await process_frame
	await process_frame
	_net = LabSession.new()
	root.add_child(_net)
	_net.start_solo()
	while Session.players.size() != 1 or Match.tick < 25:
		await process_frame
	for pawn: LabPawn in Simulated.find_all(LabPawn):
		if pawn.is_owner:
			_pawn = pawn
	if _pawn == null or not _pawn.grounded:
		_fail("spawn / floor")
		return
	var simulation: Object = root.get_node("Purr").get("simulation")
	if simulation == null:
		_fail("missing native simulation")
		return
	# Same profiling API used by the pinned vendor's PurrProfile debugger.
	simulation.profile(true)
	simulation.profile_clear()
	await _walk(KEY_DOWN, 27)
	print("FIXTURE step ",_pawn.position," grounded=",_pawn.grounded)
	if _pawn.position.z < 1.8 or _pawn.position.y < 0.12 or not _pawn.grounded:
		_fail("low step traversal")
		return
	# Walk toward the narrow opening at z~2.25; the platform is behind us.
	await _walk(KEY_RIGHT, 40)
	print("FIXTURE doorway ",_pawn.position," grounded=",_pawn.grounded)
	if _pawn.position.x < 0.5 or _pawn.position.z < 1.95 or _pawn.position.z > 3.05:
		_fail("doorway traversal")
		return
	await _walk(KEY_RIGHT, 22)
	print("FIXTURE slope ",_pawn.position," grounded=",_pawn.grounded)
	if _pawn.position.y < 0.35 or _pawn.position.x < 2.0 or not _pawn.grounded:
		_fail("slope ascent")
		return
	# Jump from the ramp then settle on it without a second physics system.
	_key(KEY_SPACE,true)
	await _ticks(12)
	_key(KEY_SPACE,false)
	if _pawn.grounded or _pawn.vertical < 0.5:
		_fail("jump from slope")
		return
	await _ticks(80)
	if not _pawn.grounded or absf(_pawn.vertical) > 0.02 or _pawn.position.y < 0.3:
		_fail("landing on slope")
		return
	# Approach the solid lower doorpost from the east, rather than the gap.
	await _walk(KEY_LEFT,22)
	await _walk(KEY_UP,10)
	_key(KEY_LEFT,true)
	await _ticks(30)
	var blocked: bool = _pawn.wall_contact
	_key(KEY_LEFT,false)
	print("FIXTURE blocked doorpost ",_pawn.position," wall=",blocked)
	if not blocked or _pawn.position.x < 0.45 or _pawn.position.x > 0.8:
		_fail("solid doorpost collision")
		return
	await _ticks(12)
	var profile: Dictionary = PurrProfile.read(simulation.profile_window(0.0))
	simulation.profile(false)
	if profile.get("state",2) != 0 or int(profile.get("ticks",0)) < 60:
		_fail("native profiler sample")
		return
	var ticks: int = int(profile.ticks)
	var measured: float = (float(profile.systems_ms)+float(profile.after_ms))/ticks
	print("NATIVE_PROFILE ",JSON.stringify({"ticks":ticks,"tick_ms":measured,"systems_ms":float(profile.systems_ms)/ticks}))
	print("PASS native_geometry")
	quit()

func _walk(key: Key, ticks: int) -> void:
	_key(key,true)
	await _ticks(ticks)
	_key(key,false)
	await _ticks(12)

func _ticks(amount: int) -> void:
	var goal: int = Match.tick + amount
	while Match.tick < goal:
		await process_frame

func _key(key: Key, down: bool) -> void:
	var event := InputEventKey.new()
	event.physical_keycode = key
	event.keycode = key
	event.pressed = down
	Input.parse_input_event(event)

func _fail(reason: String) -> void:
	printerr("FAIL ",reason)
	quit(1)
