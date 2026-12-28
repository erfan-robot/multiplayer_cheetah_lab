extends SceneTree

# Bake primitive values only. Keeps the authored scene graph and external references intact.
func _initialize() -> void:
	var sim: SimulationConfig = load("res://modules/simulation/simulation_config.tres") as SimulationConfig
	var player: PlayerConfig = load("res://modules/player/player_config.tres") as PlayerConfig
	var net: NetworkConfig = load("res://modules/networking/network_config.tres") as NetworkConfig
	if sim.tick_rate < 1 or sim.period < 2 or sim.half_depth <= 2 or sim.half_width < sim.spawn_x + player.radius or net.max_players not in [1,2] or net.port == net.proxy_port:
		printerr("Invalid dimensions, timing, seat count or ports")
		quit(1)
		return
	# Authored native collision geometry is fixed for this bounded experiment.
	if not is_equal_approx(sim.half_width,8.0) or not is_equal_approx(sim.half_depth,5.0) or not is_equal_approx(sim.step_height,0.65) or not is_equal_approx(player.radius,0.4):
		printerr("Native fixture geometry uses fixed arena size, step height and capsule radius")
		quit(1)
		return
	_update("modules/player/player.tscn","Pawn",player,["speed","gravity","jump_speed"])
	_update("modules/player/player.tscn","Pawn",sim,["reach"])
	_update("modules/interaction/interaction_box.tscn","Switch",sim,["cooldown"])
	_update("lab/main.tscn","Arena",sim,["spawn_x"])
	_update("lab/main.tscn","Beacon",sim,["period","amplitude"])
	var settings: ConfigFile = ConfigFile.new()
	if settings.load("res://project.godot") != OK:
		quit(1)
		return
	settings.set_value("physics","common/physics_ticks_per_second",sim.tick_rate)
	settings.set_value("cheetah","max_players",net.max_players)
	if settings.save("res://project.godot") != OK:
		quit(1)
		return
	ProjectSettings.set_setting("physics/common/physics_ticks_per_second",sim.tick_rate)
	ProjectSettings.set_setting("cheetah/max_players",net.max_players)
	var builder: PurrBuild = PurrBuild.new()
	var success: bool = builder.run(true)
	for issue: Dictionary in builder.diagnostics:
		printerr(PurrDock.line_of(issue))
	if not success:
		printerr(builder.output)
	quit(0 if success and builder.diagnostics.is_empty() else 1)


func _update(path: String, node: String, source: Resource, keys: Array[String]) -> void:
	var lines: PackedStringArray = FileAccess.get_file_as_string(path).split("\n")
	var start: int = -1
	for i: int in lines.size():
		if lines[i].begins_with('[node name="' + node + '"'):
			start = i + 1
			break
	assert(start > 0)
	var end: int = start
	while end < lines.size() and not lines[end].is_empty() and not lines[end].begins_with("["):
		end += 1
	for key: String in keys:
		var value: String = key + " = " + var_to_str(source.get(key))
		var found: bool = false
		for i: int in range(start,end):
			if lines[i].begins_with(key + " = "):
				lines[i] = value
				found = true
		if not found:
			lines.insert(end,value)
			end += 1
	var output: FileAccess = FileAccess.open(path,FileAccess.WRITE)
	output.store_string("\n".join(lines))
	output.close()
