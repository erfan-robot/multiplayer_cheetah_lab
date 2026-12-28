class_name LabAvatarView
extends Node3D

## Local, disposable avatar presentation state. No SimulatedIdentity reference.
enum MotionState { IDLE, MOVE, AIRBORNE }
var motion_state: MotionState = MotionState.IDLE

## Inputs are copies of values owned by the simulation. No writes back to it.
func project_pose(at: Vector3, vertical: float, direction: Vector2) -> void:
	position = at
	if not is_zero_approx(vertical):
		motion_state = MotionState.AIRBORNE
	elif not direction.is_zero_approx():
		motion_state = MotionState.MOVE
	else:
		motion_state = MotionState.IDLE
