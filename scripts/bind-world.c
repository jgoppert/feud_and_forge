// SPDX-License-Identifier: Apache-2.0
#include "model.h"
#include "bindings.h"

static fmi3Instance world;
static double current[WORLD_SIZE];
static double commands[COMMAND_SIZE];
static double next[WORLD_SIZE];

int world_init(void) {
    if (world != NULL) return 0;
    world = fmi3InstantiateCoSimulation("Feud & Forge", MODEL_TOKEN, NULL,
        false, false, false, false, NULL, 0, NULL, NULL, NULL);
    if (world == NULL) return 1;
    if (fmi3EnterInitializationMode(world, false, 0, 0, false, 0) != fmi3OK) return 2;
    if (fmi3ExitInitializationMode(world) != fmi3OK) return 3;
    return 0;
}

double *world_state(void) { return current; }
double *world_commands(void) { return commands; }
double *world_next(void) { return next; }
int world_size(void) { return WORLD_SIZE; }
int command_size(void) { return COMMAND_SIZE; }

int world_step(void) {
    const fmi3ValueReference state = STATE_REFERENCE;
    const fmi3ValueReference orders = COMMAND_REFERENCE;
    const fmi3ValueReference output = NEXT_REFERENCE;
    if (fmi3SetFloat64(world, &state, 1, current, WORLD_SIZE) != fmi3OK) return 1;
    if (fmi3SetFloat64(world, &orders, 1, commands, COMMAND_SIZE) != fmi3OK) return 2;
    if (fmi3GetFloat64(world, &output, 1, next, WORLD_SIZE) != fmi3OK) return 3;
    return 0;
}
