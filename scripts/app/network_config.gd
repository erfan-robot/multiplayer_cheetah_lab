class_name NetworkConfig
extends Resource

## Max players (network configuration).
@export var max_players: int = 2

## Port (network configuration).
@export var port: int = 7777

## Proxy port (network configuration).
@export var proxy_port: int = 7778

## Latency ms (network configuration).
@export var latency_ms: int = 90

## Jitter ms (network configuration).
@export var jitter_ms: int = 25

## Loss percent (network configuration).
@export var loss_percent: int = 5

## Late ms (network configuration).
@export var late_ms: int = 220
