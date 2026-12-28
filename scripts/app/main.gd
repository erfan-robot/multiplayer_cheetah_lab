extends Node3D

var _network: LabSession = LabSession.new()
var _view: LabView = LabView.new()
var _hud: Label = Label.new()
var _code: LineEdit = LineEdit.new()
var _message: String = ""
var _bar: HBoxContainer = HBoxContainer.new()
var _reruns: int = 0
var _bursts: int = 0

func _ready() -> void:
	add_child(_network)
	add_child(_view)
	_network.notice.connect(_show)
	var layer: CanvasLayer = CanvasLayer.new()
	add_child(layer)
	layer.add_child(_bar)
	_bar.position = Vector2(16, 12)
	_button("Solo", _network.start_solo)
	_button("Host lokal", _network.host.bind(false))
	_button("Relay host", _network.host.bind(true))
	_code.placeholder_text = "Code / leer lokal"
	_code.custom_minimum_size.x = 165
	_bar.add_child(_code)
	_button("Join", _join)
	_button("Join Lab", _network.join_room.bind("", true))
	var preset: OptionButton = OptionButton.new()
	for title: String in LinkLab.MODES:
		preset.add_item(title)
	preset.item_selected.connect(_preset)
	preset.focus_mode = Control.FOCUS_NONE
	_bar.add_child(preset)
	_button("Leave", _network.leave)
	_button("Rejoin", _network.reconnect)
	layer.add_child(_hud)
	_hud.position = Vector2(18, 54)
	_hud.add_theme_color_override("font_color", Color("bbf6fc"))
	_hud.add_theme_constant_override("outline_size", 5)
	var help: Label = Label.new()
	layer.add_child(help)
	help.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	help.position = Vector2(18,-36)
	help.text = "MIMICO    /    01         Pfeile  Bewegen       Space  Springen       E  Box schalten       Türkis P1  ·  Orange P2"

func _show(message: String) -> void:
	_message = message
	_bursts = 0
	_reruns = 0

func _preset(index: int) -> void:
	_network.bridge.mode = index

func _join() -> void:
	_network.join_room(_code.text)

func _button(title: String, action: Callable) -> void:
	var button: Button = Button.new()
	button.text = title
	button.focus_mode = Control.FOCUS_NONE
	button.pressed.connect(_code.release_focus)
	button.pressed.connect(action)
	_bar.add_child(button)

func _process(_delta: float) -> void:
	var state: Dictionary = _network.snapshot()
	var count: int = int(state.get("again_ticks",0))
	if count > _reruns:
		_bursts += 1
	_reruns = count
	var role: String = "Host" if state.get("open", false) else "Solo"
	if not state.get("server",false):
		role = "Client"
	var status: int = int(state.get("state",0))
	_hud.text = "%s   %s #%d   Raum %s   %s" % [["Offline","Verbinde","Online"][status],role,state.get("player",0),_network.room_name(),_message]
	_hud.text += "\nTick %d / bestätigt %d   %d Hz   RTT %d ms   Rollbacks ≥%d   Replay-Ticks %d   Resync %d" % [_network.match_tick(),state.get("verified_tick",0),Engine.physics_ticks_per_second,state.get("ping_ms",0),_bursts,count,state.get("resyncs",0)]
	_hud.text += "\n" + _view.draw_state($Switch as LabSwitch, $Beacon as LabBeacon)
