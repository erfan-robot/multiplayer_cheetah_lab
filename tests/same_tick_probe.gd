extends SceneTree

var _net: LabSession
var _role: String
var _path: String

func _initialize() -> void:
	change_scene_to_file("res://scenes/main.tscn")
	_run.call_deferred()

func _run() -> void:
	while current_scene == null:
		await process_frame
	await process_frame
	var args: PackedStringArray = OS.get_cmdline_user_args()
	_role = args[0]
	_path = args[1]
	_net = LabSession.new()
	root.add_child(_net)
	if _role == "host":
		_net.host(false)
	else:
		_net.bridge.mode = 1
		_net.join_room("",true)
	while Session.players.size() != 2 or Match.tick < 25:
		await process_frame
	Session.set_time_travel(10.0)
	var simulation: Object = root.get_node("Purr").get("simulation")
	if simulation == null:
		_fail("missing native simulation")
		return
	simulation.profile(true)
	simulation.profile_clear()
	# Join catch-up can consume several predicted ticks before input is sampled.
	# Require both peers to actually enter the switch's range, not a duration guess.
	await _ticks(25)
	var own: LabPawn = null
	for p: LabPawn in Simulated.find_all(LabPawn):
		if p.is_owner:
			own = p
	if own == null:
		_fail("missing owned pawn")
		return
	var direction: Key = KEY_RIGHT if _role == "host" else KEY_LEFT
	_key(direction,true)
	var deadline: int = Match.tick + 100
	while absf(own.position.x) > 0.9 and Match.tick < deadline:
		await process_frame
	_key(direction,false)
	await _ticks(30)
	if absf(own.position.x) > 1.5:
		_fail("did not enter switch range")
		return
	var target: int
	if _role == "host":
		target = Match.tick + 100
		var file := FileAccess.open(_path + ".target",FileAccess.WRITE)
		file.store_line(str(target))
		file.close()
	while not FileAccess.file_exists(_path + ".target") or FileAccess.get_file_as_string(_path + ".target").is_empty():
		await process_frame
	target = int(FileAccess.get_file_as_string(_path+".target"))
	while Match.tick < target:
		await process_frame
	if Match.tick != target:
		_fail("test driver missed synchronized local tick")
		return
	for p: LabPawn in Simulated.find_all(LabPawn):
		print("PRE ",p.seat," ",p.position," owner=",p.is_owner)
	_key(KEY_E,true)
	await _ticks(4)
	_key(KEY_E,false)
	await _ticks(90)
	var values: Array[int] = []
	for p: LabPawn in Simulated.find_all(LabPawn):
		print("POST ",p.seat," ",p.position," attempt=",p.attempt_tick," owner=",p.is_owner)
		values.append(p.attempt_tick)
	values.sort()
	var box: LabSwitch = current_scene.get_node("Switch") as LabSwitch
	print("ATTEMPTS ",values," target=",target," changes=",box.changes," actor=",box.actor)
	if values.size() != 2 or values[0] < target or values[0] != values[1] or box.changes != 1 or box.actor == 0:
		_fail("same-tick competing actions")
		return
	var profile: Dictionary = PurrProfile.read(simulation.profile_window(0.0))
	simulation.profile(false)
	if profile.get("state",2) != 0 or int(profile.get("ticks",0)) < 60:
		_fail("native network profiler")
		return
	var total: int = int(profile.ticks)
	var status: Dictionary = _net.snapshot()
	if _role == "client" and int(status.get("again_ticks",0)) == 0:
		_fail("latency did not exercise replay")
		return
	print("MATCH_PROFILE ",JSON.stringify({"role":_role,"ticks":total,"tick_ms":(float(profile.systems_ms)+float(profile.after_ms))/total,"replayed_ticks":int(status.get("again_ticks",0)),"sent_bytes":int(status.get("sent_bytes",0)),"received_bytes":int(status.get("received_bytes",0)),"sent_rate":int(status.get("sent_rate",0)),"received_rate":int(status.get("received_rate",0))}))
	# Same confirmed tick, not comparing predicted clocks or host and client wall time.
	if _role == "host":
		var file := FileAccess.open(_path+".hash",FileAccess.WRITE)
		file.store_line(str(int(status.verified_tick)-3))
		file.close()
	while not FileAccess.file_exists(_path+".hash") or FileAccess.get_file_as_string(_path+".hash").is_empty():
		await process_frame
	var agreed: int = int(FileAccess.get_file_as_string(_path+".hash"))
	while int(_net.snapshot().verified_tick) < agreed:
		await process_frame
	if not Session.pause():
		_fail("pause")
		return
	await process_frame
	if not Session.show_tick(agreed) or int(Session.travel().shown) != agreed:
		_fail("confirmed history")
		return
	print("SAME_TICK_HASH ",agreed," ",Session.travel().hash)
	Session.resume()
	print("PASS same_tick ",_role)
	# Keep host open long enough for the guest to read confirmed history.
	if _role == "host":
		await _ticks(30)
	quit()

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
