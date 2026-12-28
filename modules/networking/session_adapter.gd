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
	Session.start()

## Read-only presentation values. The simulation owns the actual state.
func room_name() -> String:
	return Session.room

func match_tick() -> int:
	return Match.tick

## Open a loopback host or a managed room.
func host(relay: bool) -> void:
	routed = false
	_runner.godot_network = not relay
	_runner.bind_address = "127.0.0.1"
	if not Session.open(0 if relay else config.port):
		notice.emit("Host abgelehnt")

## Empty address selects local test. Otherwise use the relay code.
func join_room(code: String, proxy: bool = false) -> void:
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

## Cheetah starts a fresh solo match after leaving.
func leave() -> void:
	Session.leave()

## Read-only snapshot for the GameManager.
func snapshot() -> Dictionary:
	return _runner.status


## Typed projection for local presentation; keep snapshot() for existing callers.
func status_view() -> LabSessionStatus:
	return LabSessionStatus.from_raw(snapshot(), room_name(), match_tick(), Engine.physics_ticks_per_second)
