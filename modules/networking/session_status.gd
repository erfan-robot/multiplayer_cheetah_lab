class_name LabSessionStatus
extends RefCounted

## Disposable presentation value. No reference to the runner or simulated state.
var state: int = 0
var server: bool = false
var local_web_host: bool = false
var open: bool = false
var player: int = 0
var room: String = ""
var tick: int = 0
var tick_rate: int = 60
var verified_tick: int = 0
var again_ticks: int = 0
var ping_ms: int = 0
var resyncs: int = 0

static func from_raw(raw: Dictionary, room_value: String, tick_value: int, rate: int) -> LabSessionStatus:
	var value := LabSessionStatus.new()
	value.state = int(raw.get("state", 0))
	value.server = bool(raw.get("server", false))
	value.open = bool(raw.get("open", false))
	value.player = int(raw.get("player", 0))
	value.room = room_value
	value.tick = tick_value
	value.tick_rate = rate
	value.verified_tick = int(raw.get("verified_tick", 0))
	value.again_ticks = int(raw.get("again_ticks", 0))
	value.ping_ms = int(raw.get("ping_ms", 0))
	value.resyncs = int(raw.get("resyncs", 0))
	return value

func role_label() -> String:
	if not server:
		return "Client"
	return "Host" if open else ("Host gesperrt" if local_web_host else "Solo")

func connection_label() -> String:
	match state:
		1: return "Verbinde"
		2: return "Online"
		_: return "Offline"
