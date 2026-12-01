// SPDX-License-Identifier: Apache-2.0
#include "model.h"
#include "bindings.h"

static fmi3Instance world;
static double clock_time;
static double seed[WORLD_SIZE];
static double orders[2 * ORDER_SIZE];
static double board[WORLD_SIZE];
static double terrain[TERRAIN_SIZE];

static int set_values(fmi3ValueReference ref, const double *values, size_t size) {
    return fmi3SetFloat64(world, &ref, 1, values, size) > fmi3Warning;
}

static int get_values(fmi3ValueReference ref, double *values, size_t size) {
    return fmi3GetFloat64(world, &ref, 1, values, size) > fmi3Warning;
}

double *world_seed(void) { return seed; }
double *world_commands(void) { return orders; }
double *world_state(void) { return board; }
double *world_terrain(void) { return terrain; }
int world_size(void) { return WORLD_SIZE; }
int command_size(void) { return 2 * ORDER_SIZE; }
int terrain_size(void) { return TERRAIN_SIZE; }

int world_step(void) {
    if (!world) return 1;
    if (set_values(WEST_REFERENCE, orders, ORDER_SIZE) ||
        set_values(EAST_REFERENCE, orders + ORDER_SIZE, ORDER_SIZE)) return 2;
    bool event = false, terminated = false, early = false;
    double last = clock_time;
    if (fmi3DoStep(world, clock_time, 0.125, true, &event, &terminated, &early, &last) > fmi3Warning ||
        terminated || early) return 3;
    clock_time = last;
    return get_values(STATE_REFERENCE, board, WORLD_SIZE) ? 4 : 0;
}

int world_reset(double solo) {
    if (world) fmi3FreeInstance(world);
    world = fmi3InstantiateCoSimulation("Feud & Forge", MODEL_TOKEN, NULL,
        false, false, false, false, NULL, 0, NULL, NULL, NULL);
    if (!world) return 1;
    if (fmi3EnterInitializationMode(world, false, 0, 0, false, 0) > fmi3Warning) return 2;
    if (set_values(SEED_REFERENCE, seed, WORLD_SIZE) || set_values(SOLO_REFERENCE, &solo, 1)) return 3;
    if (fmi3ExitInitializationMode(world) > fmi3Warning) return 4;
    clock_time = 0;
    memset(orders, 0, sizeof(orders));
    if (world_step()) return 5;
    return get_values(TERRAIN_REFERENCE, terrain, TERRAIN_SIZE) ? 6 : 0;
}
