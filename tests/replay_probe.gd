extends SceneTree

var _net: LabSession
var _box: LabSwitch
var _beacon: LabBeacon

func _initialize() -> void:
	ProjectSettings.set_setting("cheetah/debug/time_travel_seconds", 10.0)
	change_scene_to_file("res://lab/main.tscn")
	_run.call_deferred()

func _run() -> void:
	while current_scene == null:
		await process_frame
	await process_frame
	var args: PackedStringArray = OS.get_cmdline_user_args()
	if args.size() != 3 or args[0] not in ["record", "verify"]:
		_fail("usage")
		return
	_net = LabSession.new()
	root.add_child(_net)
	_box = current_scene.get_node("Switch") as LabSwitch
	_beacon = current_scene.get_node("Beacon") as LabBeacon
	_net.start_solo()
	while Session.players.size() != 1 or Match.tick < 1:
		await process_frame
	Session.set_time_travel(10.0)
	if not Session.pause():
		_fail("pause failed")
		return
	await _settle()
	if args[0] == "record":
		await _record(args[1], args[2])
	else:
		await _verify(args[1], args[2])

func _settle() -> void:
	await process_frame
	await process_frame

func _record(path: String, witness: String) -> void:
	var start: int = int(Session.travel().shown)
	print("RECORD_START ", Session.travel())
	var samples: Array[Dictionary] = []
	var saw_jump := false
	var initial := _snapshot()
	if initial.position.size() != 3 or initial.hash == "0000000000000000":
		_fail("missing initial pawn/hash")
		return
	samples.append(initial)
	var actions: Dictionary = {
		25: [KEY_RIGHT, true], 51: [KEY_RIGHT, false],
		69: [KEY_E, true], 72: [KEY_E, false],
		88: [KEY_SPACE, true], 101: [KEY_SPACE, false],
		130: [KEY_LEFT, true], 142: [KEY_LEFT, false],
	}
	for i: int in range(220):
		if actions.has(i):
			var action: Array = actions[i]
			_key(action[0], action[1])
			await _settle()
		if not Session.step():
			_fail("failed step %d" % i)
			return
		await _settle()
		var s := _snapshot()
		if int(s.tick) != start+i+1:
			_fail("not exact one-tick step: %s" % str(s))
			return
		saw_jump = saw_jump or float(s.position[1]) > 0.1
		samples.append(s)
	var final := _snapshot()
	print("RECORD_FINAL ", final, " jumped=", saw_jump)
	if _box.changes != 1 or not saw_jump or final.position == initial.position:
		_fail("missing movement/jump/switch: %s" % str(final))
		return
	var bytes := Session.recording()
	if bytes.is_empty() or not Session.save_recording(path) or FileAccess.get_file_as_bytes(path) != bytes:
		_fail("recording save")
		return
	var f := FileAccess.open(witness, FileAccess.WRITE)
	if f == null:
		_fail("witness write")
		return
	f.store_string(JSON.stringify({"start":start,"samples":samples,"final":final,"bytes":bytes.size()}))
	f.close()
	print("PASS replay_record")
	quit()

func _verify(path: String, witness: String) -> void:
	var expected: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(witness))
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.size() != int(expected.bytes):
		_fail("recording bytes missing")
		return
	var original := _snapshot()
	if Session.replay(PackedByteArray([1, 2, 3, 4])):
		_fail("invalid recording accepted")
		return
	await _settle()
	if not _same(_snapshot(), original):
		_fail("invalid recording changed match state")
		return
	if not Session.replay(bytes):
		_fail("valid recording refused: %s" % str(Session.travel()))
		return
	await _settle()
	if not bool(Session.travel().replaying):
		_fail("not in replay mode")
		return
	for s: Dictionary in expected.samples:
		if not Session.show_tick(int(s.tick)):
			_fail("seek refused")
			return
		await _settle()
		var actual := _snapshot()
		if not _same(actual, s):
			_fail("seek differs expected=%s actual=%s" % [str(s),str(actual)])
			return
	var final := _snapshot()
	var travel: Dictionary = Session.travel()
	print("REPLAY_FINAL ", final, " ", travel)
	if not _same(final, expected.final) or int(travel.get("checked",0)) != int(expected.final.tick) or int(travel.get("differs",-1)) != 0:
		_fail("replay check did not validate all ticks")
		return
	if not Session.show_tick(int(expected.start)):
		_fail("backward seek refused")
		return
	await _settle()
	if not _same(_snapshot(), expected.samples[0]):
		_fail("backward seek differed")
		return
	if not Session.show_tick(int(expected.final.tick)):
		_fail("forward seek refused")
		return
	await _settle()
	if not _same(_snapshot(), expected.final):
		_fail("repeated forward seek differed")
		return
	Session.end_replay()
	await _settle()
	if bool(Session.travel().replaying) or not _same(_snapshot(), original):
		_fail("end replay did not restore original match")
		return
	print("PASS replay_verify")
	quit()

# JSON parses numeric fields as floats; compare the exact hash and integer
# states separately from float readback (serialization precision only).
func _same(a: Dictionary, b: Dictionary) -> bool:
	if a.hash != b.hash:
		return false
	for k: String in ["tick", "changes", "actor", "remaining", "beacon_phase"]:
		if a[k] != b[k]:
			return false
	for k: String in ["position", "direction"]:
		if a[k].size() != b[k].size():
			return false
		for i: int in a[k].size():
			if absf(float(a[k][i]) - float(b[k][i])) > 0.000000001:
				return false
	return absf(float(a.vertical) - float(b.vertical)) <= 0.000000001

func _snapshot() -> Dictionary:
	var pawn: LabPawn = null
	for p: LabPawn in Simulated.find_all(LabPawn):
		if p.seat == 1:
			pawn = p
	var pos: Array = []
	var direction: Array = []
	var vertical: float = 0.0
	if pawn != null:
		pos = [pawn.position.x,pawn.position.y,pawn.position.z]
		direction = [pawn.direction.x,pawn.direction.y]
		vertical = pawn.vertical
	var t: Dictionary = Session.travel()
	return {"tick":int(t.shown),"hash":String(t.hash),"position":pos,"direction":direction,"vertical":vertical,"changes":_box.changes,"actor":_box.actor,"remaining":_box.remaining,"beacon_phase":_beacon.phase}

func _key(key: Key, down: bool) -> void:
	var event := InputEventKey.new()
	event.physical_keycode = key
	event.keycode = key
	event.pressed = down
	Input.parse_input_event(event)

func _fail(reason: String) -> void:
	printerr("FAIL ",reason)
	quit(1)
