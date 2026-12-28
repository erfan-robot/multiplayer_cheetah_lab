extends SceneTree

func _initialize() -> void:
	var avatar := LabAvatarView.new()
	root.add_child(avatar)
	var source := Vector3(1, 2, 3)
	avatar.project_pose(source, 0.0, Vector2.ZERO)
	if not _check(avatar.position == source and avatar.motion_state == LabAvatarView.MotionState.IDLE):
		return
	avatar.project_pose(source, 0.0, Vector2.RIGHT)
	if not _check(avatar.motion_state == LabAvatarView.MotionState.MOVE):
		return
	avatar.project_pose(source, 4.0, Vector2.RIGHT)
	if not _check(avatar.motion_state == LabAvatarView.MotionState.AIRBORNE):
		return
	for i: int in range(4):
		avatar.project_pose(source, 4.0, Vector2.RIGHT)
	if not _check(avatar.position == source and avatar.motion_state == LabAvatarView.MotionState.AIRBORNE and source == Vector3(1,2,3)):
		return
	avatar.project_pose(Vector3.ZERO, 0.0, Vector2.ZERO)
	if not _check(avatar.position == Vector3.ZERO and avatar.motion_state == LabAvatarView.MotionState.IDLE):
		return
	print("PASS visual_projection")
	quit(0)

func _check(condition: bool) -> bool:
	if not condition:
		printerr("FAIL visual_projection")
		quit(1)
	return condition
