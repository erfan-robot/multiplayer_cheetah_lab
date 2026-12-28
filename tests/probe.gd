extends SceneTree

var _net: LabSession
var _role: String
var _mode: int
var _box: LabSwitch

func _initialize() -> void:
	change_scene_to_file("res://scenes/main.tscn")
	_run.call_deferred()

func _run() -> void:
	while current_scene == null:
		await process_frame
	await process_frame
	var args: PackedStringArray = OS.get_cmdline_user_args()
	_role = args[0]
	_mode = int(args[1])
	_net = LabSession.new()
	root.add_child(_net)
	_box = current_scene.get_node("Switch") as LabSwitch
	if _role == "solo":
		_net.start_solo()
	elif _role == "host":
		_net.host(false)
	else:
		_net.bridge.mode = _mode
		_net.join_room("", _mode != 0)
	await _wait_size(1 if _role == "solo" else 2)
	Session.set_time_travel(10.0)
	await _ticks(25)
	var pawn: LabPawn = _local()
	if pawn == null:
		_fail("missing pawn")
		return
	print("START ", pawn.position, " ", _net.snapshot())
	if _role == "host":
		_key(KEY_SPACE,true)
		await _ticks(12)
		_key(KEY_SPACE,false)
		if pawn.position.y < 0.1:
			_fail("jump")
			return
		while _box.changes == 0:
			await process_frame
		await _ticks(34)
		_report()
		await _hash()
		if _mode == 0:
			await _wait_size(1)
			await _wait_size(2)
			await _ticks(70)
		else:
			await _ticks(80)
	else:
		var key: Key = KEY_RIGHT if _role == "solo" else KEY_LEFT
		_key(key,true)
		await _ticks(6)
		print("EARLY ", pawn.position)
		if absf(pawn.position.x) >= 2.49:
			_fail("local response")
			return
		await _ticks(20)
		_key(key,false)
		await _ticks(18)
		_key(KEY_E,true)
		await _ticks(5)
		_key(KEY_E,false)
		await _ticks(70)
		_report()
		if _box.changes != 1:
			_fail("interaction")
			return
		if _role == "client":
			await _hash()
		if _role == "solo":
			_key(KEY_RIGHT,true)
			await _ticks(140)
			_key(KEY_RIGHT,false)
			if absf(pawn.position.x - 7.6) > 0.01:
				_fail("wall")
				return
		elif _mode == 0:
			_net.leave()
			await create_timer(0.45).timeout
			_net.reconnect()
			await _wait_size(2)
			await _ticks(20)
			if _box.changes != 1 or _local() == null:
				_fail("rejoin")
				return
		elif _mode == 1 and int(_net.snapshot().get("again_ticks",0)) == 0:
			_fail("no rollback")
			return
	print("PASS ",_role)
	quit()

func _report() -> void:
	if _net.room_name() != Session.room or _net.match_tick() != Match.tick:
		_fail("adapter status boundary")
		return
	var raw: Dictionary = _net.snapshot()
	var status: LabSessionStatus = _net.status_view()
	if status.state != int(raw.get("state", 0)) or status.server != bool(raw.get("server", false)) or status.open != bool(raw.get("open", false)) or status.player != int(raw.get("player", 0)) or status.verified_tick != int(raw.get("verified_tick", 0)) or status.again_ticks != int(raw.get("again_ticks", 0)) or status.ping_ms != int(raw.get("ping_ms", 0)) or status.resyncs != int(raw.get("resyncs", 0)) or status.room != Session.room or status.tick != Match.tick:
		_fail("typed status projection")
		return
	var seats: Array[String] = []
	for p: LabPawn in Simulated.find_all(LabPawn):
		seats.append("%d %s %.3f %s" % [p.seat,p.position,p.vertical,p.direction])
	seats.sort()
	print("STATE ",seats," ",_box.changes," ",_box.actor," ",_box.remaining)
	print("NET ",_net.snapshot())

func _local() -> LabPawn:
	for p: LabPawn in Simulated.find_all(LabPawn):
		if p.is_owner:
			return p
	return null

func _wait_size(expected: int) -> void:
	while Session.players.size() != expected or Match.tick < 1:
		await process_frame

func _ticks(amount: int) -> void:
	var goal: int = Match.tick + amount
	while Match.tick < goal:
		await process_frame

func _key(key: Key, down: bool) -> void:
	var event: InputEventKey = InputEventKey.new()
	event.physical_keycode = key
	event.keycode = key
	event.pressed = down
	Input.parse_input_event(event)

func _fail(reason: String) -> void:
	printerr("FAIL ",reason)
	quit(1)

func _hash() -> void:
	var path: String = OS.get_cmdline_user_args()[2]
	if _role == "host":
		var file: FileAccess = FileAccess.open(path,FileAccess.WRITE)
		file.store_line(str(int(_net.snapshot().verified_tick) - 3))
		file.close()
	while not FileAccess.file_exists(path) or FileAccess.get_file_as_string(path).is_empty():
		await process_frame
	var agreed: int = int(FileAccess.get_file_as_string(path))
	while int(_net.snapshot().verified_tick) < agreed:
		await process_frame
	if not Session.pause():
		_fail("pause")
		return
	await process_frame
	if not Session.show_tick(agreed) or int(Session.travel().shown) != agreed:
		_fail("history")
		return
	print("HASH ",agreed," ",Session.travel().hash)
	Session.resume()
