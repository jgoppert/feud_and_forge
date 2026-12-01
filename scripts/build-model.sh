#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
cd "$(dirname "$0")/.."
workspace=${MODEL_BUILD_DIR:-.build}
output=${WASM_OUTPUT:-public/world.wasm}
archive=${FMI_OUTPUT-public/FeudForge.fmu}
mkdir -p "$workspace" "$(dirname "$output")"
"${RUMOCA:-rumoca}" compile "${MODEL_SOURCE:-models/FeudForge.mo}" -m FeudForge.World --target fmi3 -o "$workspace/fmi"
fmu="$workspace/fmi/FeudForge_World"
node scripts/fmi-bindings.js "$fmu/modelDescription.xml" "$workspace/bindings.h"
node scripts/coalesce-fmi-state.js "$fmu/sources/model.c" "$workspace/bindings.h"
"${WASI_CC:-wasm32-unknown-wasi-clang}" -O2 -mexec-model=reactor -Wl,-z,stack-size=8388608 \
  -Wl,--export=world_reset -Wl,--export=world_seed -Wl,--export=world_state -Wl,--export=world_commands \
  -Wl,--export=world_terrain -Wl,--export=world_size -Wl,--export=command_size \
  -Wl,--export=terrain_size -Wl,--export=world_step -I scripts/fmi3 -I "$fmu/sources" -I "$workspace" \
  "$fmu"/sources/*.c scripts/bind-world.c -o "$workspace/world.wasm"
install -m 0644 "$workspace/world.wasm" "$output"
if [ -n "$archive" ]; then
  mkdir -p "$(dirname "$archive")"
  node scripts/archive-fmu.js "$fmu" "$archive" "$workspace/bindings.h"
fi
