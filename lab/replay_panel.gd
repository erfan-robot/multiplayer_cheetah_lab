class_name LabReplayPanel
extends PanelContainer

## Local files only. The Purr runner is the sole recording/replay implementation.
const MAX_BYTES := 8 * 1024 * 1024
const MAX_TICKS := 36000

@export var download_button: Button
@export var import_button: Button
@export var pause_button: Button
@export var first_button: Button
@export var last_button: Button
@export var exit_button: Button
@export var info: Label
@export var file_dialog: FileDialog

var network: LabSession
var _loaded: PackedByteArray
var _last_recording: PackedByteArray
var _pending_save: PackedByteArray
var _callback: JavaScriptObject
var _busy := false
var _notice := "Dateien bleiben auf diesem Gerät."
var _saved: Dictionary = {}
var _proof := false
var _proof_at := 0

func _ready() -> void:
	if not OS.has_feature("web"):
		get_window().files_dropped.connect(_native_drop)
		return
	_callback = JavaScriptBridge.create_callback(_web_received)
	JavaScriptBridge.get_interface("window").__mimicoReplayReceive = _callback
	# The chooser and drop use a browser File object; the bytes never leave the page.
	# Check size before allocating an ArrayBuffer and do not accept directory/network URLs.
	JavaScriptBridge.eval("""(() => {
		const limit=8*1024*1024;
		const abort=new AbortController();window.__mimicoReplayAbort=abort;
		const receive=async file=>{
			if(!file)return;
			if(!file.name.toLowerCase().endsWith('.purrrec')||file.size<1||file.size>limit){window.__mimicoReplayReceive('Datei abgelehnt: .purrrec, maximal 8 MiB');return;}
			try{window.__mimicoReplayReceive(await file.arrayBuffer());}catch{window.__mimicoReplayReceive('Datei konnte nicht gelesen werden');}
		};
		const input=document.createElement('input'); input.type='file'; input.accept='.purrrec'; input.id='mimico-replay-file'; input.hidden=true;
		input.addEventListener('change',()=>{const file=input.files[0];input.value='';void receive(file);});document.body.appendChild(input);
		window.addEventListener('dragover',event=>{if(Array.from(event.dataTransfer.types).includes('Files'))event.preventDefault();},{signal:abort.signal});
		window.addEventListener('drop',event=>{if(!event.dataTransfer.files.length)return;event.preventDefault();if(event.dataTransfer.files.length===1)void receive(event.dataTransfer.files[0]);},{signal:abort.signal});
	})()""", true)
	_proof = OS.has_feature("local_ci") and JavaScriptBridge.eval("location.hostname === '127.0.0.1' && new URLSearchParams(location.search).get('replay-proof') === '1' ? 1 : 0", true) == 1

func _exit_tree() -> void:
	if OS.has_feature("web") and _callback != null:
		JavaScriptBridge.eval("window.__mimicoReplayAbort?.abort(); delete window.__mimicoReplayAbort; document.getElementById('mimico-replay-file')?.remove(); delete window.__mimicoReplayReceive; delete window.__mimicoReplayView;", true)

func _solo() -> bool:
	if network == null:
		return false
	var s := network.status_view()
	return s.state == 2 and s.server and not s.open and not s.local_web_host and Session.players.size() == 1

func _allowed() -> bool:
	if network == null or LabSession.local_web_rooms_enabled():
		return false
	return network.status_view().state == 0 or _solo() or bool(Session.travel().get("replaying", false))

func _process(_delta: float) -> void:
	var t := Session.travel()
	var replaying := bool(t.get("replaying", false))
	visible = _allowed()
	download_button.disabled = _busy or (not _solo() and _last_recording.is_empty() and _loaded.is_empty())
	import_button.disabled = _busy
	pause_button.disabled = _busy or not replaying
	first_button.disabled = _busy or not replaying
	last_button.disabled = _busy or not replaying
	exit_button.disabled = _busy or not replaying
	pause_button.text = "Pause" if bool(t.get("playing", false)) else "Play"
	info.text = ("Replay %d / %d · Hash %s" % [int(t.get("shown", 0)), int(t.get("last", 0)), String(t.get("hash", ""))] if replaying else "Lokale Replay-Datei (Solo)") + " · " + _notice
	if _proof and Time.get_ticks_msec() >= _proof_at:
		_proof_at = Time.get_ticks_msec() + 100
		_observe(t)

## Save the just-finished match before leaving or starting another one.
func before_session_change() -> bool:
	if _busy:
		return false
	if bool(Session.travel().get("replaying", false)):
		Session.end_replay()
		Session.resume()
	elif _solo():
		_capture()
	_loaded = PackedByteArray()
	return true

func download() -> void:
	if _busy or not _allowed():
		return
	var bytes := _loaded if not _loaded.is_empty() else _last_recording
	if _loaded.is_empty() and _solo():
		bytes = _capture()
	if bytes.is_empty() or bytes.size() > MAX_BYTES:
		_notice = "Keine Aufnahme oder Datei zu groß."
		return
	_last_recording = bytes
	if OS.has_feature("web"):
		JavaScriptBridge.download_buffer(bytes, "cheetah-match.purrrec", "application/octet-stream")
		_notice = "Aufnahme heruntergeladen."
	else:
		_pending_save = bytes
		file_dialog.file_mode = FileDialog.FILE_MODE_SAVE_FILE
		file_dialog.current_file = "cheetah-match.purrrec"
		file_dialog.popup_centered_ratio(0.7)

func _capture() -> PackedByteArray:
	var t := Session.travel()
	var last := int(t.get("last", 0))
	if last - int(t.get("first", 0)) > MAX_TICKS:
		_notice = "Aufnahme zu lang (maximal 10 Minuten)."
		return PackedByteArray()
	var paused := bool(t.get("paused", false))
	if not Session.pause():
		_notice = "Aufnahme noch nicht verfügbar."
		return PackedByteArray()
	last = int(Session.travel().get("last", 0))
	var bytes := PackedByteArray()
	if Session.show_tick(last):
		bytes = Session.recording()
		if not bytes.is_empty() and bytes.size() <= MAX_BYTES:
			_saved = {"tick": last, "hash": String(Session.travel().get("hash", ""))}
			_last_recording = bytes
	if not paused:
		Session.resume()
	return bytes

func choose_file() -> void:
	if _busy or not _allowed():
		return
	if OS.has_feature("web"):
		JavaScriptBridge.eval("document.getElementById('mimico-replay-file').click()", true)
	else:
		file_dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
		file_dialog.popup_centered_ratio(0.7)

func _native_selected(path: String) -> void:
	if file_dialog.file_mode == FileDialog.FILE_MODE_SAVE_FILE:
		var f := FileAccess.open(path, FileAccess.WRITE)
		if f == null:
			_notice = "Speichern fehlgeschlagen."
			return
		f.store_buffer(_pending_save)
		f.close()
		_pending_save = PackedByteArray()
		_notice = "Aufnahme gespeichert."
	else:
		_read_native(path)

func _native_drop(paths: PackedStringArray) -> void:
	if paths.size() == 1 and visible:
		_read_native(paths[0])

func _read_native(path: String) -> void:
	if _busy or not _allowed():
		return
	var f := FileAccess.open(path, FileAccess.READ)
	if not path.to_lower().ends_with(".purrrec") or f == null or f.get_length() > MAX_BYTES:
		_notice = "Datei abgelehnt: .purrrec, maximal 8 MiB."
		return
	_load_file(f.get_buffer(f.get_length()))

func _web_received(args: Array) -> void:
	if args.size() != 1 or not _allowed() or _busy:
		return
	if args[0] is String:
		_notice = args[0]
		return
	_load_file(JavaScriptBridge.js_buffer_to_packed_byte_array(args[0]))

func _load_file(bytes: PackedByteArray) -> void:
	if _busy or not _allowed():
		return
	if bytes.is_empty() or bytes.size() > MAX_BYTES:
		_notice = "Datei abgelehnt: leer oder zu groß."
		return
	_busy = true
	# The runner needs an initialized local match in a fresh browser session.
	if not _solo() and _loaded.is_empty():
		network.start_solo()
		var deadline := Time.get_ticks_msec() + 10000
		while not _solo() and Time.get_ticks_msec() < deadline:
			await get_tree().process_frame
		if not _solo():
			_notice = "Lokale Simulation konnte nicht gestartet werden."
			_busy = false
			return
	var old := Session.travel()
	var previous := _loaded
	var was_paused := bool(old.get("paused", false))
	Session.pause()
	var accepted := Session.replay(bytes)
	if accepted:
		var t := Session.travel()
		var first := int(t.get("first", 0))
		var last := int(t.get("last", 0))
		# Native and Web can have different build fingerprints even when their
		# layout and all simulated tick hashes agree. Layout conversion is
		# never accepted: it cannot prove the original world.
		accepted = int(t.get("other_build", -1)) in [0, 1] and last >= first and last - first <= MAX_TICKS
		if accepted:
			accepted = Session.show_tick(last)
			t = Session.travel()
			accepted = accepted and int(t.get("checked", -1)) == last and int(t.get("differs", -1)) == 0 and int(t.get("unreadable", -1)) == 0 and int(t.get("fields_reset", -1)) == 0 and int(t.get("entities_dropped", -1)) == 0 and int(t.get("tasks_dropped", -1)) == 0 and String(t.get("hash", "0000000000000000")) != "0000000000000000"
		if accepted:
			accepted = Session.show_tick(first)
	if accepted:
		_loaded = bytes
		_notice = "Aufnahme geprüft und geladen."
	else:
		# Purr intentionally permits some changed-build recordings. They are
		# not accepted in this UI. Restore the prior replay and selection.
		if not previous.is_empty():
			if not Session.replay(previous) or not Session.show_tick(int(old.get("shown", 0))):
				_notice = "Datei abgelehnt; vorherige Aufnahme konnte nicht wiederhergestellt werden."
				_busy = false
				return
			if bool(old.get("playing", false)):
				Session.resume()
		elif bool(Session.travel().get("replaying", false)):
			Session.end_replay()
		if previous.is_empty() and not was_paused:
			Session.resume()
		_notice = "Datei abgelehnt: ungültig, inkompatibel oder zu lang."
	_busy = false

func toggle_play() -> void:
	if bool(Session.travel().get("replaying", false)):
		if bool(Session.travel().get("playing", false)):
			Session.pause()
		else:
			Session.resume()

func show_first() -> void:
	if bool(Session.travel().get("replaying", false)):
		Session.pause()
		Session.show_tick(int(Session.travel().get("first", 0)))

func show_last() -> void:
	if bool(Session.travel().get("replaying", false)):
		Session.pause()
		Session.show_tick(int(Session.travel().get("last", 0)))

func exit_replay() -> void:
	if bool(Session.travel().get("replaying", false)):
		Session.end_replay()
		Session.resume()
	_loaded = PackedByteArray()
	_notice = "Zurück zum lokalen Spiel."

# Read-only witness only in an explicit loopback CI test. No command entrypoints.
func _observe(t: Dictionary) -> void:
	var controls := {}
	for b: Button in [download_button, import_button, pause_button, first_button, last_button, exit_button]:
		var r := b.get_global_rect()
		controls[b.name] = [r.position.x, r.position.y, r.size.x, r.size.y]
	var pos := []
	for pawn: LabPawn in Simulated.find_all(LabPawn):
		if pawn.seat == 1:
			pos = [pawn.position.x, pawn.position.y, pawn.position.z]
	var box := get_tree().current_scene.get_node("Switch") as LabSwitch
	var v := {"travel": t, "notice": _notice, "saved": _saved, "controls": controls, "position": pos, "box": box.changes, "viewport": [get_viewport_rect().size.x, get_viewport_rect().size.y]}
	JavaScriptBridge.eval("window.__mimicoReplayView = %s" % JSON.stringify(v), true)
