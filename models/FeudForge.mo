// SPDX-License-Identifier: Apache-2.0
package FeudForge
  // World array layout. Header: clock, victory, resources, muster, order
  // result, node stocks and positions, map, upgrades, tolls and unit stats.
  // Per-company record: kind, faction, health, x/z, destination x/z, order,
  // target, cooldown, construction, production item/timer, cargo, visibility
  // to the opposing faction, morale, formation, and facing x/z.
  constant Integer slots = 48;
  constant Integer perSide = 24;
  constant Integer header = 106;
  constant Integer stride = 19;
  constant Integer words = header + slots * stride;
  constant Integer commandStride = 30;
  constant Real width = 120;
  constant Real depth = 80;
  constant Real riverLeft = 55;
  constant Real riverRight = 65;
  constant Real bridgeHalf = 3.2;
  constant Real manorSetback = 8.75;
  constant Real crossings[3] = {20,40,60};
  constant Real nodeX[10] = {23,97,43,77,43,77,23,97,40,80};
  constant Real nodeZ[10] = {26,54,13,67,57,23,59,21,71,9};
  // Keep, laborer, spearman, crossbowman, muster yard, manor, watchtower,
  // siege yard, battering ram, stable, mounted retinue. Queue items 12–13 are upgrades.
  constant Real health[11] = {520,56,115,72,240,175,220,245,165,230,150};
  constant Real price[13] = {0,35,55,75,70,45,65,115,85,105,125,65,90};
  constant Real timberPrice[13] = {0,0,8,20,55,50,65,110,85,85,15,35,45};
  constant Real duration[13] = {0,24,31,42,49,35,40,57,52,54,48,40,45};
  constant Real vision[11] = {19,13,15,17,13,16,21,14,13,14,19};
  constant Real speed[11] = {0,5.8,6.2,5.5,0,0,0,0,3.55,0,9};
  constant Real reach[11] = {0,0,2.8,11,0,0,9.5,0,3.9,0,3.3};
  constant Real power[11] = {0,0,13,16,0,0,15,0,38,0,22};
  constant Real recharge[11] = {0,0,8,10,0,0,11,0,12,0,11};

  function row
    input Integer id;
    output Integer b;
  algorithm
    b := header + (id - 1) * stride;
  end row;

  function faction
    input Integer id;
    output Integer p;
  algorithm
    p := if id <= perSide then 1 else 2;
  end faction;

  function distance2
    input Real x;
    input Real z;
    input Real tx;
    input Real tz;
    output Real d;
  algorithm
    d := (x - tx)^2 + (z - tz)^2;
  end distance2;

  function rise
    input Real x;
    input Real z;
    input Real cx;
    input Real cz;
    input Real sx;
    input Real sz;
    input Real height;
    output Real y;
  algorithm
    y := height * max(0, 1 - ((x - cx) / sx)^2 - ((z - cz) / sz)^2)^2;
  end rise;

  function groundHeight
    input Real x;
    input Real z;
    output Real y;
  algorithm
    y := rise(x,z,30,41,19,17,6.6) + rise(width-x,depth-z,30,41,19,17,6.6)
      + rise(x,z,45,13,12,12,8.5) + rise(width-x,depth-z,45,13,12,12,8.5)
      + rise(x,z,43,64,12,15,5.5) + rise(width-x,depth-z,43,64,12,15,5.5)
      + 0.52 * min(1, max(0, max(riverLeft-x,x-riverRight)) / 7);
  end groundHeight;

  function ridge
    input Real x;
    input Real z;
    input Real y;
    input Real tx;
    input Real tz;
    input Real ty;
    output Boolean clear;
  protected
    Real t;
  algorithm
    clear := true;
    for sampleIndex in 1:7 loop
      t := sampleIndex / 8;
      if groundHeight(x + (tx-x)*t, z + (tz-z)*t) > y + (ty-y)*t + 0.2 then
        clear := false;
      end if;
    end for;
  end ridge;

  function eyeLevel
    input Integer k;
    output Real eye;
  algorithm
    eye := if k == 7 then 5.2 else if k == 1 then 4.2 else if k == 11 then 2.25 else 1.65;
  end eyeLevel;

  function terrainSamples
    output Real samples[651];
  algorithm
    for i in 1:651 loop
      samples[i] := groundHeight(4*mod(i-1,31),4*div(i-1,31));
    end for;
  end terrainSamples;

  function onBridge
    input Real z;
    output Boolean yes;
  algorithm
    yes := abs(z - crossings[1]) <= bridgeHalf or
      abs(z - crossings[2]) <= bridgeHalf or abs(z - crossings[3]) <= bridgeHalf;
  end onBridge;

  function walkable
    input Real x;
    input Real z;
    output Boolean yes;
  algorithm
    yes := x >= 1 and x <= width - 1 and z >= 1 and z <= depth - 1
      and (x <= riverLeft or x >= riverRight or onBridge(z));
  end walkable;

  function visibleTo
    input Real w[words];
    input Integer p;
    input Real x;
    input Real z;
    output Boolean yes;
  protected
    Integer b;
    Integer kind;
  algorithm
    yes := false;
    for i in 1:perSide loop
      if not yes then
        b := row((p - 1) * perSide + i);
        kind := integer(w[b + 1]);
        if kind > 0 and w[b + 3] > 0 and w[b + 11] == 0 then
          if distance2(w[b + 4], w[b + 5], x, z) <= vision[kind]^2 then
            yes := ridge(w[b + 4], w[b + 5], groundHeight(w[b + 4],w[b + 5]) + eyeLevel(kind),
              x, z, groundHeight(x,z) + 1.4);
          end if;
        end if;
      end if;
    end for;
  end visibleTo;

  function spawn
    input Integer k;
    input Integer p;
    input Real x;
    input Real z;
    input Real construction = 0;
    output Real u[stride];
  algorithm
    u := {k, p, if construction > 0 then health[k] * 0.32 else health[k],
      x, z, x, z, 0, 0, 0, construction, 0, 0, 0, 0, 100, 0, if p == 1 then 1 else -1, 0};
  end spawn;

  function getUnit
    input Real w[words];
    input Integer id;
    output Real u[stride];
  protected
    Integer b;
  algorithm
    b := row(id);
    for j in 1:stride loop
      u[j] := w[b + j];
    end for;
  end getUnit;

  function putUnit
    input Real old[words];
    input Integer id;
    input Real u[stride];
    output Real w[words];
  protected
    Integer b;
  algorithm
    w := old;
    b := row(id);
    for j in 1:stride loop
      w[b + j] := u[j];
    end for;
  end putUnit;

  function initialWorld
    output Real w[words];
  protected
    Integer first;
    Real x;
    Real z;
    Real signX;
    Real signZ;
    Real u[stride];
  algorithm
    w := fill(0.0, words);
    w[1] := 1;
    w[3] := 155;
    w[4] := 155;
    w[5] := 8;
    w[6] := 8;
    w[7] := 4;
    w[8] := 4;
    for i in 1:10 loop
      w[10 + i] := if i <= 2 or i == 7 or i == 8 then 1400 else 900;
      w[20 + i] := nodeX[i];
      w[30 + i] := nodeZ[i];
    end for;
    w[41] := width;
    w[42] := depth;
    w[43] := riverLeft;
    w[44] := riverRight;
    for i in 1:3 loop
      w[44 + i] := crossings[i];
    end for;
    w[48] := bridgeHalf;
    w[49] := 0.125;
    w[50] := 130;
    w[51] := 130;
    for i in 1:11 loop
      w[57 + i] := price[i];
      w[68 + i] := timberPrice[i];
      w[83 + i] := health[i];
      w[94 + i] := vision[i];
    end for;
    w[80] := price[12];
    w[81] := price[13];
    w[82] := timberPrice[12];
    w[83] := timberPrice[13];
    w[106] := manorSetback;
    for p in 1:2 loop
      first := (p - 1) * perSide;
      x := if p == 1 then 16 else 104;
      z := if p == 1 then 43 else 37;
      signX := if p == 1 then 1 else -1;
      signZ := if p == 1 then 1 else -1;
      w := putUnit(w, first + 1, spawn(1, p, x, z));
      w := putUnit(w, first + 2, spawn(5, p, x - 4 * signX, z + 9 * signZ));
      for i in 1:3 loop
        u := spawn(2, p, x + (i - 1) * 2 * signX, z - 4 * signZ);
        u[8] := 2;
        u[9] := if i == 3 then p + 6 else p;
        w := putUnit(w, first + 2 + i, u);
      end for;
      w := putUnit(w, first + 6, spawn(3, p, x + 8 * signX, z + 2 * signZ));
    end for;
  end initialWorld;

  function moveUnit
    input Real unit[stride];
    input Real targetX;
    input Real targetZ;
    input Real step;
    output Real u[stride];
  protected
    Real x;
    Real z;
    Real tx;
    Real tz;
    Real port;
    Real startEdge;
    Real bestCrossing;
    Real crossingCost;
    Real distance;
    Real dx;
    Real dz;
    Real scale;
    Real grade;
  algorithm
    u := unit;
    x := u[4];
    z := u[5];
    tx := min(width - 1, max(1, targetX));
    tz := min(depth - 1, max(1, targetZ));
    if tx > riverLeft and tx < riverRight and not onBridge(tz) then
      tx := if tx < (riverLeft + riverRight) / 2 then riverLeft else riverRight;
    end if;

    if (x <= riverLeft and tx > riverLeft) or (x >= riverRight and tx < riverRight) then
      port := crossings[1];
      bestCrossing := 1e9;
      for crossing in 1:3 loop
        crossingCost := abs(z - crossings[crossing]) + abs(tz - crossings[crossing]);
        if crossingCost < bestCrossing - 1e-9 or
          (abs(crossingCost - bestCrossing) <= 1e-9 and u[2] == 2 and crossings[crossing] > port) then
          bestCrossing := crossingCost;
          port := crossings[crossing];
        end if;
      end for;
      startEdge := if x <= riverLeft then riverLeft - 0.2 else riverRight + 0.2;
      if abs(z - port) > 0.35 then
        tx := startEdge;
        tz := port;
      else
        tz := if tx > riverLeft and tx < riverRight then tz else port;
      end if;
    elseif x > riverLeft and x < riverRight then
      // Finish traversing the same crossing before turning on the far bank.
      if tx <= riverLeft or tx >= riverRight then
        tx := if tx <= riverLeft then riverLeft - 0.2 else riverRight + 0.2;
        tz := z;
      end if;
    end if;

    dx := tx - x;
    dz := tz - z;
    distance := sqrt(dx * dx + dz * dz);
    if distance > 0.000001 then
      grade := (groundHeight(x + dx / distance * 1.35, z + dz / distance * 1.35) - groundHeight(x,z)) / 1.35;
      scale := min(1, step * max(0.52, 1 - 0.66 * max(0,grade)) / distance);
      if walkable(x + dx * scale, z + dz * scale) then
        u[4] := x + dx * scale;
        u[5] := z + dz * scale;
        u[18] := dx / distance;
        u[19] := dz / distance;
      end if;
    end if;
  end moveUnit;

  function supply
    input Real w[words];
    input Integer p;
    output Real cap;
    output Real uses;
  protected
    Integer b;
    Integer k;
  algorithm
    cap := 0;
    uses := 0;
    for i in 1:perSide loop
      b := row((p - 1) * perSide + i);
      k := integer(w[b + 1]);
      if k == 1 then
        cap := cap + 8;
      elseif k == 6 and w[b + 11] == 0 then
        cap := cap + 5;
      elseif k == 2 or k == 3 or k == 4 or k == 9 or k == 11 then
        uses := uses + 1;
      end if;
      if w[b + 12] > 0 and w[b + 12] < 12 then
        uses := uses + 1;
      end if;
    end for;
  end supply;

  function firstOpen
    input Real w[words];
    input Integer p;
    output Integer slot;
  algorithm
    slot := 0;
    for j in 1:perSide loop
      if slot == 0 and w[row((p - 1) * perSide + j) + 1] == 0 then
        slot := (p - 1) * perSide + j;
      end if;
    end for;
  end firstOpen;

  function applyOrder
    input Real old[words];
    input Real cmd[commandStride];
    input Integer p;
    output Real w[words];
  protected
    Integer mode;
    Integer item;
    Integer target;
    Integer id;
    Integer b;
    Integer k;
    Integer openSlot;
    Integer producer;
    Integer selected;
    Integer movingCount;
    Integer rowWidth;
    Integer rowIndex;
    Integer rowCount;
    Real x;
    Real z;
    Real cap;
    Real uses;
    Boolean access;
    Boolean clear;
    Boolean validTarget;
    Boolean queued;
    Boolean unlocked;
    Real u[stride];
  algorithm
    w := old;
    mode := integer(cmd[1]);
    item := integer(cmd[5]);
    target := integer(cmd[4]);
    x := min(width - 1, max(1, cmd[2]));
    z := min(depth - 1, max(1, cmd[3]));
    if (mode == 1 or mode == 4) and x > riverLeft and x < riverRight and not onBridge(z) then
      x := if x < width / 2 or (x == width / 2 and p == 1) then riverLeft else riverRight;
    end if;
    producer := 0;
    selected := 0;
    if mode > 0 then
      w[8 + p] := 0;
      openSlot := firstOpen(w, p);
      if (mode == 5 or mode == 8) and item >= 2 and item <= 13 then
        queued := false;
        for j in 1:perSide loop
          id := (p - 1) * perSide + j;
          b := row(id);
          k := integer(w[b + 1]);
          if w[b + 12] == item then
            queued := true;
          end if;
          unlocked := if mode == 5 then
            (k == 1 and item == 2) or
            (k == 5 and (item == 3 or item == 4)) or
            (k == 8 and item == 9) or (k == 10 and item == 11)
            else (k == 6 and item == 12) or (k == 5 and item == 13);
          if cmd[5 + j] > 0 and producer == 0 and w[b + 11] == 0 and w[b + 12] == 0
            and unlocked then
            producer := id;
          end if;
        end for;
        (cap, uses) := supply(w, p);
        if producer == 0 then
          w[8 + p] := 1;
        elseif mode == 5 and (openSlot == 0 or uses >= cap) then
          w[8 + p] := 2;
        elseif (item == 4 and w[53 + p] == 0) or
          (item == 12 and (w[51 + p] > 0 or queued)) or
          (item == 13 and (w[53 + p] > 0 or queued)) then
          w[8 + p] := 5;
        elseif w[2 + p] < price[item] or w[49 + p] < timberPrice[item] then
          w[8 + p] := 3;
        else
          w[row(producer) + 12] := item;
          w[row(producer) + 13] := duration[item];
          w[2 + p] := w[2 + p] - price[item];
          w[49 + p] := w[49 + p] - timberPrice[item];
        end if;
      elseif mode == 6 and ((item >= 5 and item <= 8) or item == 10) then
        access := false;
        clear := walkable(x, z) and (x <= riverLeft - 3 or x >= riverRight + 3)
          and x >= 4 and x <= width - 4 and z >= 4 and z <= depth - 4;
        for i in 1:slots loop
          b := row(i);
          k := integer(w[b + 1]);
          if k > 0 then
            if distance2(x, z, w[b + 4], w[b + 5]) < (if k == 1 then 7^2 else 4^2) then
              clear := false;
            end if;
            if faction(i) == p and w[b + 11] == 0 and
              (((k == 1 or k == 6) and distance2(x, z, w[b + 4], w[b + 5]) <= 23^2)
              or (item == 6 and k == 2 and distance2(x, z, w[b + 4], w[b + 5]) <= 12^2)) then
              access := true;
            end if;
          end if;
        end for;
        for j in 1:10 loop
          if distance2(x, z, nodeX[j], nodeZ[j]) < (if item == 6 then manorSetback^2 else 6^2) then
            clear := false;
          end if;
        end for;
        for j in 1:perSide loop
          if cmd[5 + j] > 0 and w[row((p - 1) * perSide + j) + 1] == 2 then
            selected := selected + 1;
          end if;
        end for;
        if not access or not clear or selected == 0 then
          w[8 + p] := 4;
        elseif openSlot == 0 then
          w[8 + p] := 2;
        elseif (item == 8 and w[53 + p] == 0) or (item == 10 and w[51 + p] == 0) then
          w[8 + p] := 5;
        elseif w[2 + p] < price[item] or w[49 + p] < timberPrice[item] then
          w[8 + p] := 3;
        else
          w := putUnit(w, openSlot, spawn(item, p, x, z, duration[item]));
          w[2 + p] := w[2 + p] - price[item];
          w[49 + p] := w[49 + p] - timberPrice[item];
        end if;
      elseif mode <= 4 or mode == 7 or mode == 9 then
        validTarget := false;
        if mode == 3 and target >= 1 and target <= slots then
          b := row(target);
          if faction(target) <> p and w[b + 1] > 0 then
            validTarget := visibleTo(w, p, w[b + 4], w[b + 5]);
          end if;
        end if;
        movingCount := 0;
        for j in 1:perSide loop
          b := row((p - 1) * perSide + j);
          k := integer(w[b + 1]);
          if cmd[5 + j] > 0 and (k == 2 or k == 3 or k == 4 or k == 9 or k == 11) and w[b + 8] <> 6 then
            movingCount := movingCount + 1;
          end if;
        end for;
        for j in 1:perSide loop
          id := (p - 1) * perSide + j;
          u := getUnit(w, id);
          k := integer(u[1]);
          if cmd[5 + j] > 0 and k > 0 and (k == 2 or k == 3 or k == 4 or k == 9 or k == 11) and u[8] <> 6 then
            if mode == 9 and k <> 2 then
              u[17] := if item == 1 then 1 else 0;
            elseif mode == 7 then
              u[8] := 0;
              u[9] := 0;
            elseif mode == 2 and k == 2 and target >= 1 and target <= 10 then
              if u[9] > 0 and (u[9] <= 6) <> (target <= 6) then
                u[14] := 0;
              end if;
              u[8] := 2;
              u[9] := target;
            elseif mode == 3 and validTarget and k >= 3 then
              u[8] := 3;
              u[9] := target;
              u[6] := w[row(target) + 4];
              u[7] := w[row(target) + 5];
            elseif mode == 1 or mode == 4 then
              rowWidth := if u[17] == 1 then 5 else 8;
              rowIndex := div(selected, rowWidth);
              rowCount := min(rowWidth, movingCount - rowIndex * rowWidth);
              u[6] := min(width - 1, max(1, x + (if p == 1 then -1 else 1) *
                (rowIndex - div(movingCount - 1, rowWidth) / 2) * 1.6));
              u[7] := min(depth - 1, max(1, z + (if p == 1 then 1 else -1) *
                (mod(selected, rowWidth) - (rowCount - 1) / 2) * (if u[17] == 1 then 1.95 else 2.35)));
              if not walkable(u[6], u[7]) then
                u[6] := x;
                u[7] := z;
              end if;
              u[8] := mode;
              u[9] := 0;
            end if;
            selected := selected + 1;
            w := putUnit(w, id, u);
          end if;
        end for;
      end if;
    end if;
  end applyOrder;

  function rivalOrder
    input Real w[words];
    output Real cmd[commandStride];
  protected
    Integer k;
    Integer b;
    Integer yard;
    Integer worker;
    Integer army;
    Integer lodge;
    Integer siege;
    Integer tick;
    Real cap;
    Real uses;
  algorithm
    cmd := fill(0.0, commandStride);
    tick := integer(w[1]);
    yard := 0;
    worker := 0;
    army := 0;
    lodge := 0;
    siege := 0;
    if mod(tick, 16) == 0 then
      for i in 1:perSide loop
        b := row(perSide + i);
        k := integer(w[b + 1]);
        if k == 5 and w[b + 11] == 0 then
          yard := i;
        elseif k == 2 then
          worker := i;
        elseif k == 6 and w[b + 11] == 0 then
          lodge := i;
        elseif k == 8 then
          siege := i;
        elseif k == 3 or k == 4 or k == 9 or k == 11 then
          army := army + 1;
        end if;
      end for;
      (cap, uses) := supply(w, 2);
      if (army >= 5 or (army > 0 and tick > 500)) and mod(tick, 64) == 0 then
        cmd[1] := 4;
        cmd[2] := 16;
        cmd[3] := 43;
        for i in 1:perSide loop
          k := integer(w[row(perSide + i) + 1]);
          cmd[5 + i] := if k == 3 or k == 4 or k == 9 or k == 11 then 1 else 0;
        end for;
      elseif uses >= cap - 1 and lodge == 0 and worker > 0 and w[4] >= price[6] then
        cmd[1] := 6;
        cmd[2] := 99;
        cmd[3] := 30;
        cmd[5] := 6;
        cmd[5 + worker] := 1;
      elseif yard > 0 and w[55] == 0 and w[4] >= price[13] and mod(tick, 64) == 16 then
        cmd[1] := 8;
        cmd[5] := 13;
        cmd[5 + yard] := 1;
      elseif lodge > 0 and w[53] == 0 and w[4] >= price[12] and mod(tick, 64) == 32 then
        cmd[1] := 8;
        cmd[5] := 12;
        cmd[5 + lodge] := 1;
      elseif siege == 0 and w[55] > 0 and worker > 0 and w[4] >= price[8] and w[51] >= timberPrice[8] then
        cmd[1] := 6;
        cmd[2] := 97;
        cmd[3] := 47;
        cmd[5] := 8;
        cmd[5 + worker] := 1;
      elseif siege > 0 and w[4] >= price[9] and w[51] >= timberPrice[9] and mod(tick, 48) == 0 then
        cmd[1] := 5;
        cmd[5] := 9;
        cmd[5 + siege] := 1;
      elseif yard > 0 and w[4] >= price[3] then
        cmd[1] := 5;
        cmd[5] := if mod(tick, 48) == 0 and w[55] > 0 and w[4] >= price[4] then 4 else 3;
        cmd[5 + yard] := 1;
      end if;
    end if;
  end rivalOrder;

  function advance
    input Real old[words];
    input Real commands[2 * commandStride + 1];
    output Real w[words];
  protected
    Real orders[commandStride];
    Real u[stride];
    Real v[stride];
    Real damage[slots];
    Real engagement[words];
    Real impact[words];
    Integer item;
    Integer k;
    Integer p;
    Integer b;
    Integer e;
    Integer target;
    Integer closest;
    Integer destination;
    Integer openSlot;
    Integer tick;
    Integer crossingSide;
    Boolean atCrossing;
    Boolean otherSide;
    Real distance;
    Real best;
    Real goalX;
    Real goalZ;
    Real amount;
    Real cap;
    Real uses;
    Real placeX;
    Real placeZ;
    Real carryLimit;
    Real support;
    Real loss;
    Real highGround;
    Real weaponReach;
    Real shotFrom;
    Real shotTo;
    Integer targetKind;
    Boolean lineOfFire;
  algorithm
    w := old;
    if old[1] == 0 then
      w := initialWorld();
    elseif old[2] == 0 then
      tick := integer(old[1]);
      w[1] := tick + 1;
      for side in 1:2 loop
        if side == 2 and commands[2 * commandStride + 1] > 0 then
          orders := rivalOrder(w);
        else
          for j in 1:commandStride loop
            orders[j] := commands[(side - 1) * commandStride + j];
          end for;
        end if;
        w := applyOrder(w, orders, side);
      end for;

      for i in 1:slots loop
        u := getUnit(w, i);
        k := integer(u[1]);
        if k > 0 then
          p := faction(i);
          if u[11] > 0 then
            u[11] := u[11] - 1;
            u[3] := min(health[k], u[3] + 0.68 * health[k] / duration[k]);
          elseif u[12] > 0 then
            u[13] := max(0, u[13] - 1);
            if u[13] == 0 then
              item := integer(u[12]);
              openSlot := firstOpen(w, p);
              if item == 12 then
                w[51 + p] := 1;
                u[12] := 0;
              elseif item == 13 then
                w[53 + p] := 1;
                u[12] := 0;
              elseif openSlot > 0 then
                placeX := u[4] + (if p == 1 then 4 else -4);
                placeZ := min(depth - 1, max(1, u[5] + (if p == 1 then 1 else -1) * (mod(tick, 5) - 2)));
                if not walkable(placeX, placeZ) then
                  placeX := u[4];
                end if;
                v := spawn(item, p, placeX, placeZ);
                if item == 2 then
                  v[8] := 2;
                  v[9] := if mod(tick, 2) == 0 then p else p + 6;
                end if;
                w := putUnit(w, openSlot, v);
                u[12] := 0;
              end if;
            end if;
          end if;

          if k == 2 and u[8] == 2 and u[9] >= 1 and u[9] <= 10 then
            target := integer(u[9]);
            carryLimit := 10 + 5 * w[51 + p];
            if u[14] >= carryLimit or (u[14] > 0 and w[10 + target] == 0) then
              destination := 0;
              best := 1e9;
              for j in 1:perSide loop
                e := row((p - 1) * perSide + j);
                if (w[e + 1] == 1 or w[e + 1] == 6) and w[e + 11] == 0 then
                  distance := distance2(u[4], u[5], w[e + 4], w[e + 5]);
                  if distance < best then
                    best := distance;
                    destination := e;
                  end if;
                end if;
              end for;
              if destination > 0 then
                if best <= 3.6^2 then
                  if target <= 6 then
                    w[2 + p] := w[2 + p] + u[14];
                  else
                    w[49 + p] := w[49 + p] + u[14];
                  end if;
                  u[14] := 0;
                else
                  u := moveUnit(u, w[destination + 4], w[destination + 5], speed[k] * w[49] * (if u[17] == 1 then 0.78 else 1));
                end if;
              end if;
            elseif w[10 + target] > 0 then
              if distance2(u[4], u[5], nodeX[target], nodeZ[target]) <= 2.3^2 then
                amount := min(w[10 + target], min(carryLimit - u[14], 1.25));
                w[10 + target] := w[10 + target] - amount;
                u[14] := u[14] + amount;
              else
                u := moveUnit(u, nodeX[target], nodeZ[target], speed[k] * w[49] * (if u[17] == 1 then 0.78 else 1));
              end if;
            else
              closest := 0;
              best := 1e9;
              for j in 1:10 loop
                distance := distance2(u[4], u[5], nodeX[j], nodeZ[j]);
                if w[10 + j] > 0 and distance < best and (j <= 6) == (target <= 6) then
                  best := distance;
                  closest := j;
                end if;
              end for;
              u[9] := closest;
            end if;
          elseif u[8] == 6 then
            e := row((p - 1) * perSide + 1);
            u := moveUnit(u, w[e + 4], w[e + 5], speed[k] * w[49] * 1.1);
            if distance2(u[4], u[5], w[e + 4], w[e + 5]) <= 9^2 then
              u[16] := min(100, u[16] + 2);
              if u[16] >= 60 then
                u[8] := 0;
              end if;
            end if;
          elseif u[8] == 1 and speed[k] > 0 then
            u := moveUnit(u, u[6], u[7], speed[k] * w[49] * (if u[17] == 1 then 0.78 else 1));
            if distance2(u[4], u[5], u[6], u[7]) < 0.2^2 then
              u[8] := 0;
            end if;
          end if;
          w := putUnit(w, i, u);
        end if;
      end for;

      // Choose movement and attacks from the same positions for both seats.
      engagement := w;
      damage := fill(0.0, slots);
      for i in 1:slots loop
        u := getUnit(engagement, i);
        k := integer(u[1]);
        if (k == 3 or k == 4 or k == 7 or k == 9 or k == 11) and u[11] == 0 and u[8] <> 6 then
          p := faction(i);
          target := 0;
          best := (if k == 4 or k == 7 then vision[k] else min(vision[k], 12))^2;
          u[10] := max(0, u[10] - 1);
          if u[8] == 3 and u[9] >= 1 and u[9] <= slots then
            e := row(integer(u[9]));
            if engagement[e + 1] > 0 and faction(integer(u[9])) <> p then
              if visibleTo(engagement, p, engagement[e + 4], engagement[e + 5]) then
                target := integer(u[9]);
                u[6] := engagement[e + 4];
                u[7] := engagement[e + 5];
              end if;
            end if;
            if target == 0 then
              u[8] := 4;
              u[9] := 0;
            end if;
          end if;
          if target == 0 and u[8] <> 1 then
            for j in 1:perSide loop
              item := (2 - p) * perSide + j;
              e := row(item);
              if engagement[e + 1] > 0 and (k <> 9 or speed[integer(engagement[e + 1])] == 0) then
                distance := distance2(u[4], u[5], engagement[e + 4], engagement[e + 5]);
                if distance <= best then
                  if ridge(u[4],u[5],groundHeight(u[4],u[5]) + eyeLevel(k),
                    engagement[e + 4],engagement[e + 5],groundHeight(engagement[e + 4],engagement[e + 5]) + 1.4) then
                    target := item;
                    best := distance;
                  end if;
                end if;
              end if;
            end for;
          end if;

          if target > 0 then
            e := row(target);
            goalX := engagement[e + 4];
            goalZ := engagement[e + 5];
            distance := distance2(u[4], u[5], goalX, goalZ);
            targetKind := integer(engagement[e + 1]);
            shotFrom := groundHeight(u[4],u[5]);
            shotTo := groundHeight(goalX,goalZ);
            highGround := shotFrom - shotTo;
            weaponReach := reach[k];
            lineOfFire := true;
            if k == 4 or k == 7 then
              weaponReach := reach[k] + min(3.5,max(-2.8,0.62 * highGround));
              if distance <= weaponReach^2 then
                lineOfFire := ridge(u[4],u[5],shotFrom + eyeLevel(k),goalX,goalZ,shotTo + eyeLevel(targetKind)*0.77);
              end if;
            end if;
            if distance <= weaponReach^2 and lineOfFire then
              if u[10] == 0 then
                amount := power[k] + (if k == 3 or k == 4 then 2 * w[53 + p] else 0);
                if k == 4 or k == 7 then
                  amount := amount * min(1.25,max(0.78,1 + 0.04 * highGround));
                end if;
                amount := amount *
                  (if k == 11 and engagement[e + 1] == 4 then 1.45 else
                   if k == 3 and engagement[e + 1] == 11 then 1.65 else
                   if k == 9 and speed[integer(engagement[e + 1])] == 0 then 2.1 else
                   if k == 9 then 0.25 else 1);
                // Close ranks protect the front. A mounted company can turn the line.
                if engagement[e + 17] == 1 and (u[4] - goalX) * engagement[e + 18] +
                    (u[5] - goalZ) * engagement[e + 19] > 0.32 * sqrt(distance) and (k == 4 or k == 7) then
                  amount := amount * 0.68;
                elseif k == 11 and (u[4] - goalX) * engagement[e + 18] +
                    (u[5] - goalZ) * engagement[e + 19] < 0.24 * sqrt(distance) and speed[integer(engagement[e + 1])] > 0 then
                  amount := amount * 1.35;
                end if;
                damage[target] := damage[target] + amount;
                u[10] := recharge[k];
              end if;
            elseif u[8] >= 3 and speed[k] > 0 then
              u := moveUnit(u, goalX, goalZ, speed[k] * w[49] * (if u[17] == 1 then 0.78 else 1));
            end if;
          elseif u[8] == 4 then
            u := moveUnit(u, u[6], u[7], speed[k] * w[49] * (if u[17] == 1 then 0.78 else 1));
            if distance2(u[4], u[5], u[6], u[7]) < 0.2^2 then
              u[8] := 0;
            end if;
          end if;
          w := putUnit(w, i, u);
        end if;
      end for;

      // A loss in this tick cannot remove another company's support until the next tick.
      impact := w;
      for i in 1:slots loop
        b := row(i);
        k := integer(w[b + 1]);
        if k > 0 and damage[i] > 0 then
          w[b + 3] := max(0, w[b + 3] - damage[i]);
          if k == 3 or k == 4 or k == 11 then
            p := faction(i);
            support := 0;
            for j in 1:perSide loop
              item := (p - 1) * perSide + j;
              e := row(item);
              if item <> i and impact[e + 1] > 0 and impact[e + 8] <> 6 and
                distance2(w[b + 4],w[b + 5],impact[e + 4],impact[e + 5]) < 7^2 then
                support := support + 1;
              end if;
            end for;
            loss := 1.7 * damage[i] / (1 + support * 0.2 + w[b + 17] * 0.35);
            w[b + 16] := max(0, w[b + 16] - loss);
            if w[b + 16] <= 15 then
              w[b + 8] := 6;
              w[b + 9] := 0;
            end if;
          end if;
          if w[b + 3] == 0 then
            if w[b + 1] == 1 then
              w[2] := if w[2] == 0 then 3 - faction(i) else 3;
            end if;
            w := putUnit(w, i, fill(0.0, stride));
          end if;
        elseif k > 0 and w[b + 8] <> 6 then
          w[b + 16] := min(100, w[b + 16] + 0.18);
        end if;
      end for;

      for i in 1:slots loop
        b := row(i);
        if w[b + 1] > 0 then
          if w[b + 8] == 3 and w[b + 9] >= 1 and w[b + 9] <= slots then
            if w[row(integer(w[b + 9])) + 1] == 0 then
              w[b + 8] := 0;
              w[b + 9] := 0;
            end if;
          end if;
          w[b + 15] := if visibleTo(w, 3 - faction(i), w[b + 4], w[b + 5]) then 1 else 0;
        end if;
      end for;

      // Uncontested fighters on a crossing levy a toll every four seconds.
      for crossing in 1:2 loop
        crossingSide := 0;
        otherSide := false;
        for i in 1:slots loop
          b := row(i);
          k := integer(w[b + 1]);
          atCrossing := distance2(w[b + 4], w[b + 5], width / 2, crossings[2 * crossing - 1]) <= 6^2;
          if (k == 3 or k == 4 or k == 11) and w[b + 8] <> 6 and atCrossing then
            if crossingSide == 0 then
              crossingSide := faction(i);
            elseif crossingSide <> faction(i) then
              otherSide := true;
            end if;
          end if;
        end for;
        w[55 + crossing] := if otherSide then 3 else crossingSide;
        if crossingSide > 0 and not otherSide and mod(tick,32) == 0 then
          w[2 + crossingSide] := w[2 + crossingSide] + 4;
        end if;
      end for;

      for side in 1:2 loop
        (cap, uses) := supply(w, side);
        w[4 + side] := cap;
        w[6 + side] := uses;
      end for;
    end if;
  end advance;

  model World
    parameter Real soloRival = 0 "Enable the Modelica rival when above zero";
    parameter Real seedState[words] = fill(0.0,words) "Optional starting checkpoint";
    input Real westOrder[commandStride] "West command for the next tick";
    input Real eastOrder[commandStride] "East command for the next tick";
    discrete output Real state[words](each start = 0, each fixed = true);
    output Real terrain[651] = terrainSamples() "Elevation at 4 m spacing, x varying first";
  equation
    when sample(0.125,0.125) then
      state = if pre(state[1]) == 0 and seedState[1] > 0 then seedState
        else advance(pre(state),cat(1,westOrder,eastOrder,{soloRival}));
    end when;
  end World;
end FeudForge;
