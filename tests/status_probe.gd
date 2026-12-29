extends SceneTree

func _initialize() -> void:
	var empty := LabSessionStatus.from_raw({}, "", 0, 60)
	if not _check(empty.state == 0 and not empty.server and not empty.open and empty.player == 0 and empty.room == "" and empty.tick == 0 and empty.tick_rate == 60 and empty.verified_tick == 0 and empty.again_ticks == 0 and empty.ping_ms == 0 and empty.resyncs == 0, "default fields"):
		return
	if not _check(empty.role_label() == "Client" and empty.connection_label() == "Offline", "default labels"):
		return
	var raw := {"state": 2, "server": true, "open": true, "player": 5, "verified_tick": 80, "again_ticks": 7, "ping_ms": 14, "resyncs": 2}
	var host := LabSessionStatus.from_raw(raw, "room", 84, 60)
	if not _check(host.role_label() == "Host" and host.connection_label() == "Online" and host.player == 5 and host.room == "room" and host.tick == 84 and host.verified_tick == 80 and host.again_ticks == 7 and host.ping_ms == 14 and host.resyncs == 2, "host projection"):
		return
	raw["player"] = 99
	if not _check(host.player == 5, "no live mutable dictionary reference"):
		return
	var solo := LabSessionStatus.from_raw({"server": true}, "", 3, 60)
	var joining := LabSessionStatus.from_raw({"state": 1}, "", 0, 60)
	var unknown := LabSessionStatus.from_raw({"state": 99}, "", 0, 60)
	if not _check(solo.role_label() == "Solo" and joining.connection_label() == "Verbinde" and unknown.connection_label() == "Offline", "other role and state labels"):
		return
	if not _check(not LabSession.local_web_rooms_enabled(), "native never enables browser room profile"):
		return
	if not _check(LabSession.normalize_local_room_code(" abcd23 ") == "ABCD23", "room-code normalization"):
		return
	for invalid: String in ["", "127.0.0.1:7777", "ws://127.0.0.1", "ABCDEF7", "ABC01O", "ABCD 2"]:
		if not _check(LabSession.normalize_local_room_code(invalid).is_empty(), "invalid room code"):
			return
	solo.local_web_host = true
	if not _check(solo.role_label() == "Host gesperrt", "closed local room remains a host"):
		return
	print("PASS status")
	quit(0)

func _check(condition: bool, label: String) -> bool:
	if not condition:
		printerr("FAIL status ", label)
		quit(1)
	return condition
