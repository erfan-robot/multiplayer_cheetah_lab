class_name LabSession
extends Node
@onready var _runner: PurrRunner = get_node("/root/Purr") as PurrRunner

## Signal Bus boundary for local session messages.
signal notice(message: String)
## Mutable configuration shared with the Inspector.
@export var config: NetworkConfig = preload("res://modules/networking/network_config.tres")
## Transport impairment control for local tests.
var bridge: LinkLab = LinkLab.new()
## Last address requested by this client.
var destination: String = ""
## True when the local bridge was requested.
var routed: bool = false
## A closed local Web room is still a match, not Solo.
var _local_web_host: bool = false

## Only the explicitly started loopback preview supplies this marker.
## The normal Pages artifact never sets it and cannot open a browser room.
static func local_web_rooms_enabled() -> bool:
	if not OS.has_feature("web") or not OS.has_feature("local_ci"):
		return false
	# Use a numeric JavaScript result: the bridge represents numbers consistently
	# across Godot's Web builds. The explicit local marker is set before runtime load.
	return JavaScriptBridge.eval("window.location.protocol === 'http:' && window.location.hostname === '127.0.0.1' && Number.isInteger(window.__mimicoLocalRoomPort) && window.__mimicoLocalRoomPort >= 1024 && window.__mimicoLocalRoomPort <= 65535 && window.Purr && window.Purr.relay === 'ws://127.0.0.1:' + window.__mimicoLocalRoomPort + '/signal' ? 1 : 0", true) == 1

## The pinned local signaling path accepts a six-character room code only.
## Never treat Web join text as a URL, IP address or port.
static func normalize_local_room_code(value: String) -> String:
	var code := value.strip_edges().to_upper()
	if code.length() != 6:
		return ""
	for character: String in code:
		if not "23456789ABCDEFGHJKLMNPQRSTUVWXYZ".contains(character):
			return ""
	return code

func _ready() -> void:
	add_child(bridge)
	Session.disconnected.connect(_disconnected)
	Session.connected.connect(_connected)

func _connected() -> void:
	notice.emit("Verbunden")

func _disconnected(reason: Session.Reason, message: String) -> void:
	notice.emit("Getrennt %d %s" % [reason, message])

## Start a local solo match without exposing Cheetah Session to the menu.
func start_solo() -> void:
	_local_web_host = false
	Session.start()

## Read-only presentation values. The simulation owns the actual state.
func room_name() -> String:
	return Session.room

func match_tick() -> int:
	return Match.tick

## Open a loopback host or a managed room.
func host(relay: bool) -> void:
	if OS.has_feature("web") and (not relay or not local_web_rooms_enabled()):
		notice.emit("Web-Raum nur im lokalen Testprofil")
		return
	routed = false
	if OS.has_feature("web"):
		destination = ""
		_local_web_host = true
	_runner.godot_network = not relay
	_runner.bind_address = "127.0.0.1"
	if not Session.open(0 if relay else config.port):
		_local_web_host = false
		notice.emit("Host abgelehnt")

## Empty address selects local test. Otherwise use the relay code.
func join_room(code: String, proxy: bool = false) -> void:
	if OS.has_feature("web"):
		if proxy or not local_web_rooms_enabled():
			notice.emit("Web-Raum nur im lokalen Testprofil")
			return
		var normalized := normalize_local_room_code(code)
		if normalized.is_empty():
			notice.emit("Ungültiger Raumcode")
			return
		destination = normalized
		_local_web_host = false
	else:
		destination = code.strip_edges()
	routed = proxy and destination.is_empty()
	_runner.godot_network = destination.is_empty()
	_runner.bind_address = "127.0.0.1"
	if routed and bridge.listen(config) != OK:
		notice.emit("Proxy-Port belegt")
		return
	var target: String = destination
	if target.is_empty():
		target = "127.0.0.1:%d" % (config.proxy_port if routed else config.port)
	if not Session.join(target):
		notice.emit("Join abgelehnt")

## Request the previous destination again.
func reconnect() -> void:
	join_room(destination, routed)

## Stop admitting new players without ending the active match.
func lock_room() -> void:
	if not local_web_rooms_enabled():
		return
	var current := status_view()
	if not _local_web_host or current.state != 2 or not current.server or not current.open:
		return
	if not Session.close():
		notice.emit("Raumsperre abgelehnt")

## Cheetah starts a fresh solo match after leaving.
func leave() -> void:
	_local_web_host = false
	Session.leave()

## Read-only snapshot for the GameManager.
func snapshot() -> Dictionary:
	return _runner.status


## Typed projection for local presentation; keep snapshot() for existing callers.
func status_view() -> LabSessionStatus:
	var result := LabSessionStatus.from_raw(snapshot(), room_name(), match_tick(), Engine.physics_ticks_per_second)
	result.local_web_host = _local_web_host
	return result
