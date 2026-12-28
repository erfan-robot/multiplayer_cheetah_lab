class_name LinkLab
extends Node

## Loopback-only UDP bridge. Both directions use one socket with distinct source ports.
var mode: int = 0
## Available impairment presets.
const MODES: Array[String] = ["Clean", "Latency", "Loss", "Jitter", "Late input", "Blackout"]
var _socket: PacketPeerUDP = PacketPeerUDP.new()
var _client: int = 0
var _config: NetworkConfig
var _queue: Array[Datagram] = []
var _count: int = 0

class Datagram:
	var _due: int
	var _port: int
	var _bytes: PackedByteArray

## Bind only on the joining instance.
func listen(config: NetworkConfig) -> Error:
	_config = config
	if _socket.is_bound():
		_queue.clear()
		_client = 0
		return OK
	return _socket.bind(config.proxy_port, "127.0.0.1")

func _process(_delta: float) -> void:
	if not _socket.is_bound():
		return
	var now: int = Time.get_ticks_msec()
	while _socket.get_available_packet_count() > 0:
		var data: PackedByteArray = _socket.get_packet()
		var port: int = _socket.get_packet_port()
		var upstream: bool = port != _config.port
		if upstream:
			_client = port
			_count += 1
		if mode == 5 or _client == 0 or (mode == 2 and randi_range(1, 100) <= _config.loss_percent):
			continue
		var packet: Datagram = Datagram.new()
		packet._bytes = data
		packet._port = _config.port if upstream else _client
		packet._due = now
		if mode == 1:
			packet._due += _config.latency_ms
		if mode == 3:
			packet._due += randi_range(0, 2 * _config.jitter_ms)
		if mode == 4 and upstream and _count % 60 < 15:
			packet._due += _config.late_ms
		_queue.append(packet)
	var waiting: Array[Datagram] = []
	for packet: Datagram in _queue:
		if packet._due > now:
			waiting.append(packet)
		elif mode != 5:
			_socket.set_dest_address("127.0.0.1", packet._port)
			_socket.put_packet(packet._bytes)
	_queue = waiting
