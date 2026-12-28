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
	if not OS.has_feature("web") or not OS.has_feature("local_ci"):
		_button("Host lokal", _network.host.bind(false))
	if not OS.has_feature("local_ci"):
		_button("Relay host", _network.host.bind(true))
	_code.placeholder_text = "Lokal" if OS.has_feature("local_ci") else "Code / leer lokal"
	_code.editable = not OS.has_feature("local_ci")
	_code.custom_minimum_size.x = 165
	_bar.add_child(_code)
	if not OS.has_feature("web") or not OS.has_feature("local_ci"):
		_button("Join", _join)
		_button("Join Lab", _network.join_room.bind("", true))
	var preset: OptionButton = OptionButton.new()
	for title: String in LinkLab.MODES:
		preset.add_item(title)
	preset.item_selected.connect(_preset)
	preset.focus_mode = Control.FOCUS_NONE
	_bar.add_child(preset)
	_button("Leave", _network.leave)
	if not OS.has_feature("web") or not OS.has_feature("local_ci"):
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
	if OS.has_feature("local_ci") and OS.get_cmdline_user_args().has("--release-smoke"):
		_release_smoke.call_deferred()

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
	var state: LabSessionStatus = _network.status_view()
	var count: int = state.again_ticks
	if count > _reruns:
		_bursts += 1
		_reruns = count
	_hud.text = "%s   %s #%d   Raum %s   %s" % [state.connection_label(),state.role_label(),state.player,state.room,_message]
	_hud.text += "\nTick %d / bestätigt %d   %d Hz   RTT %d ms   Rollbacks ≥%d   Replay-Ticks %d   Resync %d" % [state.tick,state.verified_tick,state.tick_rate,state.ping_ms,_bursts,count,state.resyncs]
	_hud.text += "\n" + _view.draw_state($Switch as LabSwitch, $Beacon as LabBeacon)

# Only an explicitly requested local test artifact self-check. No external room.
func _release_smoke() -> void:
	_network.start_solo()
	var deadline: int = Time.get_ticks_msec() + 10000
	while Time.get_ticks_msec() < deadline:
		await get_tree().process_frame
		if _network.status_view().state != 2 or Match.tick < 25 or Session.players.size() != 1:
			continue
		for pawn: LabPawn in Simulated.find_all(LabPawn):
			if pawn.is_owner and pawn.grounded:
				print("PASS exported_solo")
				# Keep Web running until the browser harness closes the page.
				if not OS.has_feature("web"):
					get_tree().quit(0)
				return
	printerr("FAIL exported_solo: no grounded owned pawn")
	get_tree().quit(1)
