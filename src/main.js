// SPDX-License-Identifier: Apache-2.0
import './style.css';
import { Battlefield, heraldry } from './battlefield.js';
import { loadArt } from './art.js';
import { GameAudio } from './audio.js';
import { cleanOrder, createSimulation, decodeView, orders, pieces, readReplay, statuses, worldConfig } from './simulation.js';
import { guestTicket, openRoom, roomCode, validRoom } from './room.js';
import { openDirectory, roomName } from './directory.js';

const $ = id => document.getElementById(id);
const canvas = $('battlefield');
const map = $('minimap');
const ctx = map.getContext('2d');
const dialog = $('match-dialog');
const bannerNames = ['', 'Westbank', 'Eastbank'];
const buildItems = [5, 6, 7, 8, 10];
const queues = [[], [], []];
const controlGroups = new Map();
const labels = new Map();
const held = new Set();
const sound = new GameAudio();

let simulation;
let config;
let field;
let view;
let side = 1;
let mode = 'solo';
let selected = new Set([1]);
let targetMode = null;
let room;
let code;
let peer;
let lastContact = 0;
let matchStart = false;
let lastSend = 0;
let nextReconnect = 0;
let waitingForSend = false;
let replaySent = false;
let guestReplay;
let directory;
let announced = '';
let claim;
let lastAccepted = 0;
let nextOrder = 0;
const awaiting = new Map();
let replay;
let paused = false;
let winnerPresented = false;
let actionSignature = '';
let techSignature = '';
let noticeTimer;
let pointer;
let lastAnimation = 0;
let lastMapDraw = 0;
let lastTick = performance.now();
let statusCode = 0;
let statusTick = 0;
let lastOrderTick = 0;
let aim;
const settings = new URLSearchParams(location.search);

function notify(text) {
  $('notification').textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notification').textContent = ''; }, 3100);
}

function open(that) {
  for (const active of document.querySelectorAll('dialog[open]')) {
    if (active !== that) active.close();
  }
  if (!that.open) that.showModal();
}

function timeLabel(tick) {
  const seconds = Math.floor((tick - 1) * config.seconds);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function belongs() {
  return view.units.filter(u => selected.has(u.id) && u.owner === side);
}

function setSelection(ids) {
  const next = new Set(ids);
  if (next.size && (next.size !== selected.size || [...next].some(id => !selected.has(id)))) sound.cue('select');
  selected = next;
  field.selected = selected;
  actionSignature = '';
  refreshCommands();
}

function canOrder() {
  if (mode === 'replay' || view.winner) return false;
  if (mode === 'host' || mode === 'guest') return matchStart && !!peer && performance.now() - lastContact < 8500;
  return true;
}

function issue(kind, units, details = {}) {
  if (!canOrder()) {
    notify(view.winner ? 'This match is complete.' : 'Waiting for the other player.');
    return;
  }
  const command = cleanOrder({ kind, units, ...details }, side);
  if (!command) return;
  if (mode === 'guest') {
    if (awaiting.size >= 16) { notify('Waiting for the host to accept orders.'); return; }
    const data = { type: 'order', command, sequence: ++nextOrder };
    awaiting.set(data.sequence, data);
    void room.send(data, peer);
  } else {
    if (queues[side].length >= 16) return;
    queues[side].push(command);
  }
  sound.cue('order');
  lastOrderTick = view.tick + 1;
}

function setTarget(kind, product = 0) {
  const ids = belongs().filter(u => pieces[u.kind].mobile).map(u => u.id);
  if (!ids.length) {
    notify('Select a company first.');
    return;
  }
  targetMode = { kind, product, ids };
  $('target-mode').hidden = false;
  $('target-mode').textContent = kind === orders.build ? `Choose a site for ${pieces[product].name.toLowerCase()}` :
    kind === orders.advance ? 'Choose a destination for attack-move' : kind === orders.gather ?
      'Choose a timber stand or a hamlet' : 'Choose a destination';
  refreshCommands();
}

function clearTarget() {
  targetMode = null;
  $('target-mode').hidden = true;
  field.preview(0, 1, null);
  refreshCommands();
}

function cost(item) {
  const silver = config.coin[item];
  const wood = config.wood[item];
  return [silver ? `${silver} silver` : '', wood ? `${wood} timber` : ''].filter(Boolean).join(' · ');
}

function makeButton(name, handler, options = {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  if (options.cost) {
    const small = document.createElement('small');
    small.textContent = options.cost;
    button.append(small);
  }
  button.disabled = !!options.disabled;
  button.title = options.title || name;
  if (options.active) button.classList.add('active');
  button.addEventListener('click', handler);
  return button;
}

function hasTech(item) {
  return item === 12 ? view.upgrades[0] : item === 13 && view.upgrades[1];
}

function affordable(item) {
  return view.coin >= config.coin[item] && view.wood >= config.wood[item];
}

function updateResearch() {
  if (!$('tech-dialog').open) return;
  const own = view.units.filter(u => u.owner === side);
  const key = JSON.stringify([view.upgrades, own.map(u => [u.kind, u.construction > 0, u.queue]), canOrder(),
    [3, 4, 6, 8, 9, 10, 11, 12, 13].map(affordable)]);
  if (key === techSignature) return;
  techSignature = key;
  const track = (title, items) => {
    const section = document.createElement('section');
    section.className = 'tech-track';
    const heading = document.createElement('h3');
    heading.textContent = title;
    section.append(heading);
    for (const [id, producer, type] of items) {
      const unit = pieces[id];
      const pre = id === 4 ? 13 : unit.requires;
      const owned = own.find(u => u.kind === id && !u.construction);
      const shop = own.find(u => u.kind === producer && !u.construction && !u.queue);
      const inProgress = own.some(u => u.queue === id || (u.kind === id && u.construction));
      const row = document.createElement('div');
      row.className = 'tech-node';
      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = unit.name;
      const text = document.createElement('p');
      text.textContent = unit.label;
      const stats = document.createElement('small');
      stats.textContent = [cost(id), pre && !hasTech(pre) ? `Needs ${pieces[pre].name}` :
        producer && type !== 'build' ? `At ${pieces[producer].name}` : ''].filter(Boolean).join(' / ');
      info.append(title, text, stats);
      let action;
      if (type === 'build') {
        action = makeButton(owned ? 'Select' : inProgress ? 'Building' : 'Place', () => {
          $('tech-dialog').close();
          if (owned) {
            setSelection([owned.id]);
            field.centerOn(owned.x, owned.z);
          } else {
            const worker = own.find(u => u.kind === 2);
            if (worker) {
              setSelection([worker.id]);
              setTarget(orders.build, id);
            } else notify('Train a laborer at your keep first.');
          }
        }, { disabled: !owned && (!canOrder() || inProgress || (pre && !hasTech(pre)) || !affordable(id)) });
      } else {
        const complete = type === 'research' && hasTech(id);
        action = makeButton(complete ? 'Complete' : inProgress && type === 'research' ? 'Researching' :
          type === 'research' ? 'Research' : 'Recruit', () => {
          issue(type === 'research' ? orders.research : orders.train, [shop.id], { item: id });
        }, { disabled: complete || !canOrder() || !affordable(id) || !shop || !!(pre && !hasTech(pre)) ||
          (type === 'research' && inProgress) || (type === 'train' && view.used >= view.cap) });
      }
      row.append(info, action);
      section.append(row);
    }
    return section;
  };
  $('tech-tree').replaceChildren(
    track('Estates and cavalry', [[6, 0, 'build'], [12, 6, 'research'], [10, 0, 'build'], [11, 10, 'train']]),
    track('Infantry and siege', [[5, 0, 'build'], [3, 5, 'train'], [13, 5, 'research'], [4, 5, 'train'], [8, 0, 'build'], [9, 8, 'train']]),
  );
}

function refreshCommands() {
  if (!view || !field) return;
  const group = belongs();
  const unit = group.length === 1 ? group[0] : null;
  const info = unit && pieces[unit.kind];
  $('inspect-button').disabled = !info?.mobile;
  $('selection-title').textContent = mode === 'replay' && !group.length ? 'Replay' : !group.length ?
    'No selection' : group.length === 1 ? info.name : `${group.length} companies`;
  $('selection-detail').textContent = unit ? [
    `${Math.ceil(unit.hp)}/${config.health[unit.kind]} strength`,
    unit.construction ? `Building · ${Math.ceil(unit.construction * config.seconds)}s` :
      unit.queue ? `${pieces[unit.queue].name} · ${Math.ceil(unit.remaining * config.seconds)}s` :
        info.mobile && unit.kind !== 2 ? `${Math.round(unit.morale)} morale` : '',
  ].filter(Boolean).join(' · ') : '';
  $('context-tip').textContent = mode === 'replay' ? 'Replay shows both armies. Play or pause below.' :
    unit?.action === 6 ? 'This company is rallying at its keep.' : info?.label ||
    (group.length ? 'Orders apply to all selected companies.' : 'Click a unit or building to issue orders.');

  const signature = JSON.stringify([mode, paused, [...selected], group.map(u => [u.kind, !!u.construction, u.queue, u.formation, u.action === 6]),
    view.upgrades, pieces.map((_, i) => affordable(i)), view.used >= view.cap, canOrder(), targetMode?.kind, targetMode?.product]);
  if (signature === actionSignature) return;
  actionSignature = signature;
  const buttons = [];
  if (mode === 'replay') {
    buttons.push(makeButton(paused ? 'Play' : 'Pause', () => { paused = !paused; refreshCommands(); }));
    buttons.push(makeButton('Restart replay', () => {
      simulation.reset(replay.bot);
      paused = false;
      lastTick = performance.now();
      updateView(decodeView(simulation.state, side, true));
    }));
    buttons.push(makeButton('New solo game', startSolo));
  } else if (canOrder()) {
    if (unit && info.trains && !unit.construction) {
      for (const item of info.trains) buttons.push(makeButton(pieces[item].name, () => issue(orders.train, [unit.id], { item }), {
        cost: cost(item), disabled: !!unit.queue || !affordable(item) || view.used >= view.cap || (item === 4 && !hasTech(13)),
        title: item === 4 && !hasTech(13) ? 'Requires Armory' : pieces[item].label,
      }));
    }
    if (unit && info.research && !unit.construction) {
      const item = info.research;
      buttons.push(makeButton(hasTech(item) ? `${pieces[item].name} complete` : pieces[item].name,
        () => issue(orders.research, [unit.id], { item }), {
          cost: cost(item), disabled: hasTech(item) || !!unit.queue || !affordable(item), title: pieces[item].label,
        }));
    }
    if (group.some(u => pieces[u.kind].mobile && u.action !== 6)) {
      buttons.push(makeButton('Move', () => setTarget(orders.move), { active: targetMode?.kind === orders.move }));
      if (group.some(u => u.kind === 2)) {
        buttons.push(makeButton('Gather', () => setTarget(orders.gather), { active: targetMode?.kind === orders.gather }));
        for (const item of buildItems) {
          buttons.push(makeButton(pieces[item].name, () => setTarget(orders.build, item), {
            cost: cost(item), active: targetMode?.product === item, title: pieces[item].requires ?
              `Requires ${pieces[pieces[item].requires].name}` : pieces[item].label,
            disabled: !affordable(item) || !!(pieces[item].requires && !hasTech(pieces[item].requires)),
          }));
        }
      }
      if (group.some(u => u.kind !== 2 && pieces[u.kind].mobile)) {
        buttons.push(makeButton('Attack-move', () => setTarget(orders.advance), { active: targetMode?.kind === orders.advance }));
        buttons.push(makeButton(group.some(u => u.formation === 1) ? 'Loose ranks' : 'Close ranks', changeFormation));
      }
      buttons.push(makeButton('Halt', () => issue(orders.halt, group.map(u => u.id))));
    }
  }
  if (mode !== 'replay' && (!group.length || unit?.kind === 1)) {
    if (!group.length) buttons.push(makeButton('Select keep', selectKeep));
    buttons.push(makeButton('Select workers', selectWorkers), makeButton('Select army', selectArmy));
  }
  $('command-actions').replaceChildren(...buttons);
}

function updateView(next) {
  if (!next || !field) return;
  view = next;
  sound.observe(view);
  field.update(view, mode === 'replay' || !!view.winner);
  const alive = new Set(view.units.filter(unit => unit.owner === side).map(unit => unit.id));
  for (const id of selected) if (!alive.has(id)) selected.delete(id);
  $('silver').textContent = Math.floor(view.coin);
  $('timber').textContent = Math.floor(view.wood);
  $('population').textContent = `${view.used}/${view.cap}`;
  $('clock').textContent = timeLabel(view.tick);
  $('faction-name').textContent = mode === 'replay' ? 'Both lordships' : bannerNames[side];
  $('faction-swatch').style.background = mode === 'replay' ? '#dfbc79' : heraldry[side];
  $('toll-state').textContent = view.toll.includes(side) ? 'Receiving bridge tolls' : 'Two crossings · one ford';
  $('match-mode').textContent = {
    solo: 'Solo skirmish', host: matchStart ? 'Hosting peer duel' : 'Waiting for challenger',
    guest: matchStart ? 'Peer duel' : 'Finding host', replay: 'Replay',
  }[mode];
  if (mode !== 'replay' && view.status && (view.status !== statusCode || (lastOrderTick && lastOrderTick > statusTick)) &&
      view.tick >= lastOrderTick) {
    notify(statuses[view.status]);
    sound.cue('denied');
    statusTick = view.tick;
  }
  statusCode = view.status;
  refreshCommands();
  updateResearch();
  if (view.winner && !winnerPresented && mode !== 'replay') {
    winnerPresented = true;
    $('result-title').textContent = view.winner === 3 ? 'Draw' : view.winner === side ? 'Victory' : 'Defeat';
    $('result-summary').textContent = view.winner === 3 ?
      'Both keeps fell.' : `${bannerNames[view.winner]} took the field in ${timeLabel(view.tick)}.`;
    $('result-save').disabled = mode === 'guest' && !guestReplay;
    open($('result-dialog'));
  }
}

function selectKeep() {
  const keep = view.units.find(u => u.owner === side && u.kind === 1);
  if (keep) setSelection([keep.id]);
}

function selectWorkers() {
  setSelection(view.units.filter(u => u.owner === side && u.kind === 2).map(u => u.id));
}

function selectArmy() {
  setSelection(view.units.filter(u => u.owner === side && u.kind !== 2 && pieces[u.kind].mobile).map(u => u.id));
}

function selectHome() {
  const keep = view.units.find(u => u.owner === side && u.kind === 1);
  const offset = canvas.clientWidth < 620 ? 7 : 23;
  if (keep) {
    field.centerOn(keep.x + (side === 1 ? offset : -offset), keep.z);
    field.targetZoom = 1;
  }
}

function inspectSelection() {
  const selection = belongs();
  if (selection.length === 1 && pieces[selection[0].kind].mobile) field.inspect(selection[0].id);
  else notify('Select one company to inspect.');
}

function changeFormation() {
  const units = belongs().filter(u => u.kind !== 2 && pieces[u.kind].mobile);
  const item = units.some(u => u.formation === 1) ? 0 : 1;
  issue(orders.formation, units.map(u => u.id), { item });
}

function drawMap() {
  const scaleX = map.width / config.width;
  const scaleY = map.height / config.depth;
  const position = field.focus;
  ctx.fillStyle = '#536449';
  ctx.fillRect(0, 0, map.width, map.height);
  ctx.fillStyle = '#2c5050';
  ctx.fillRect(config.riverLeft * scaleX, 0, (config.riverRight - config.riverLeft) * scaleX, map.height);
  ctx.fillStyle = '#b39a6d';
  for (const z of config.crossings) {
    ctx.fillRect((config.riverLeft - 1) * scaleX, z * scaleY - 2, (config.riverRight - config.riverLeft + 2) * scaleX, 4);
  }
  for (const n of view.nodes) {
    ctx.fillStyle = n.type === 'timber' ? '#a5965f' : '#e3d6ad';
    ctx.fillRect(n.x * scaleX - 2, n.z * scaleY - 2, 4, 4);
  }
  for (const u of view.units) {
    ctx.fillStyle = heraldry[u.owner];
    const size = u.kind === 1 ? 8 : pieces[u.kind].mobile ? 3 : 5;
    ctx.fillRect(u.x * scaleX - size / 2, u.z * scaleY - size / 2, size, size);
  }
  const w = Math.min(138, 113 / field.zoom);
  const h = Math.min(100, 72 / field.zoom);
  ctx.strokeStyle = '#f0e0ab';
  ctx.lineWidth = 1;
  ctx.strokeRect(position.x * scaleX - w / 2, position.z * scaleY - h / 2, w, h);
}

function worldLabel(key, className, name, x, z, height, strength, unitId) {
  let label = labels.get(key);
  if (!label) {
    label = document.createElement('div');
    label.className = `world-label ${className}`;
    label.append(document.createElement('span'));
    $('labels').append(label);
    labels.set(key, label);
  }
  if (label.firstChild.textContent !== name) label.firstChild.textContent = name;
  const point = field.screenPoint(x, z, height, unitId);
  label.hidden = !point.visible || point.y < 72 || point.y > field.height - 72;
  if (!label.hidden) label.style.transform = `translate3d(${point.x}px,${point.y}px,0) translate(-50%,-50%)`;
  if (strength !== undefined && label.dataset.strength !== String(strength)) {
    label.dataset.strength = strength;
    let meter = label.querySelector('.meter');
    if (!meter) {
      meter = document.createElement('span');
      meter.className = 'meter';
      meter.append(document.createElement('b'));
      label.append(meter);
    }
    meter.firstChild.style.width = `${Math.max(0, strength * 100)}%`;
  }
  return label;
}

function drawLabels() {
  const entries = new Set();
  for (const u of view.units) {
    const isSelected = selected.has(u.id);
    if (u.kind === 1 || isSelected && selected.size <= 8 || u.action === 6) {
      const key = `unit-${u.id}`;
      entries.add(key);
      const name = u.action === 6 ? 'Routing' : u.kind === 1 ? `${bannerNames[u.owner]} keep` : pieces[u.kind].name;
      const label = worldLabel(key, u.owner === side ? '' : 'enemy', name, u.x, u.z,
        u.kind === 1 ? 7.65 : pieces[u.kind].mobile ? 2.25 : 4.4, u.hp / config.health[u.kind], u.id);
      label.classList.toggle('enemy', u.owner !== side);
    }
  }
  for (const n of view.nodes) {
    if (n.stock === 0 || Math.hypot(n.x - field.focus.x, n.z - field.focus.z) > 41) continue;
    const key = `node-${n.id}`;
    entries.add(key);
    worldLabel(key, 'resource', n.type === 'timber' ? 'Timber stand' : 'Hamlet dues', n.x, n.z, 2.7);
  }
  for (const [key, label] of labels) {
    if (!entries.has(key)) {
      label.remove();
      labels.delete(key);
    }
  }
}

function coordinates(event) {
  const bounds = canvas.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function selectAt(point) {
  let best = Infinity;
  let match;
  for (const u of view.units) {
    const mobile = pieces[u.kind].mobile;
    const pos = field.screenPoint(u.x, u.z, mobile ? 0.85 : 1.8, u.id);
    if (!pos.visible) continue;
    const distance = Math.hypot(pos.x - point.x, pos.y - point.y);
    const radius = mobile ? 14 : u.kind === 1 ? 54 : 26;
    if (distance <= radius && distance < best) { best = distance; match = u; }
  }
  return match;
}

function nodeAt(point) {
  let best = 26;
  let match;
  for (const n of view.nodes) {
    const pos = field.screenPoint(n.x, n.z, 0.5);
    const distance = Math.hypot(pos.x - point.x, pos.y - point.y);
    if (distance < best && n.stock !== 0) { best = distance; match = n; }
  }
  return match;
}

function orderAt(point, explicit) {
  const location = field.locate(point.x, point.y);
  if (!location) return;
  const group = belongs().filter(u => pieces[u.kind].mobile);
  if (!group.length) return;
  const ids = explicit?.ids ?? group.map(u => u.id);
  const nearby = selectAt(point);
  const node = nodeAt(point);
  if (explicit?.kind === orders.build) {
    issue(orders.build, ids, { ...location, item: explicit.product });
  } else if (explicit?.kind === orders.advance) {
    issue(orders.advance, ids, location);
  } else if (explicit?.kind === orders.move) {
    issue(orders.move, ids, location);
  } else if (node && group.some(u => u.kind === 2)) {
    issue(orders.gather, ids, { target: node.id });
  } else if (explicit?.kind === orders.gather) {
    notify('Tap an active timber stand or hamlet.');
    return;
  } else if (nearby && nearby.owner !== side) {
    issue(orders.attack, ids, { target: nearby.id });
  } else {
    issue(orders.move, ids, location);
  }
  field.mark(location.x, location.z);
  clearTarget();
}

function registerControls() {
  const touches = new Map();
  let pinchDistance = 0;
  function zoomBetweenTouches() {
    const [first, second] = touches.values();
    const distance = Math.hypot(first.x - second.x, first.y - second.y);
    if (pinchDistance > 0 && distance > 0) field.zoomBy(distance / pinchDistance, {
      x: (first.x + second.x) / 2, y: (first.y + second.y) / 2,
    });
    pinchDistance = distance;
  }
  function releaseTouch(event) {
    touches.delete(event.pointerId);
    if (touches.size < 2) pinchDistance = 0;
  }
  canvas.addEventListener('contextmenu', event => {
    event.preventDefault();
    if (targetMode) clearTarget();
    else orderAt(coordinates(event));
  });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const distance = event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 160 : 1);
    field.zoomBy(Math.exp(-0.00165 * Math.max(-540, Math.min(540, distance))), coordinates(event));
  }, { passive: false });
  canvas.addEventListener('pointerdown', event => {
    if (event.button > 1) return;
    const point = coordinates(event);
    canvas.setPointerCapture(event.pointerId);
    if (event.pointerType === 'touch') {
      touches.set(event.pointerId, point);
      if (touches.size >= 2) {
        pointer = null;
        $('selection-box').hidden = true;
        if (touches.size === 2) zoomBetweenTouches();
        return;
      }
    }
    pointer = { id: event.pointerId, start: point, at: point, pan: event.button === 1,
      shift: event.shiftKey, touch: event.pointerType === 'touch' };
  });
  canvas.addEventListener('pointermove', event => {
    const point = coordinates(event);
    if (touches.has(event.pointerId)) {
      touches.set(event.pointerId, point);
      if (touches.size >= 2) {
        zoomBetweenTouches();
        return;
      }
    }
    aim = field.locate(point.x, point.y);
    if (targetMode?.kind === orders.build) field.preview(targetMode.product, side, aim);
    if (!pointer || event.pointerId !== pointer.id) return;
    if (pointer.touch && !targetMode && Math.hypot(point.x - pointer.start.x, point.y - pointer.start.y) > 7) pointer.pan = true;
    if (pointer.pan) {
      const scale = 69 / canvas.clientHeight / field.zoom;
      field.pan((pointer.at.x - point.x) * scale, (point.y - pointer.at.y) * scale * 1.25);
    } else if (!targetMode && Math.hypot(point.x - pointer.start.x, point.y - pointer.start.y) > 6) {
      const box = $('selection-box');
      box.hidden = false;
      box.style.left = `${Math.min(point.x, pointer.start.x)}px`;
      box.style.top = `${Math.min(point.y, pointer.start.y)}px`;
      box.style.width = `${Math.abs(point.x - pointer.start.x)}px`;
      box.style.height = `${Math.abs(point.y - pointer.start.y)}px`;
    }
    pointer.at = point;
  });
  canvas.addEventListener('pointercancel', event => {
    releaseTouch(event);
    pointer = null;
    $('selection-box').hidden = true;
  });
  canvas.addEventListener('pointerup', event => {
    releaseTouch(event);
    if (!pointer || event.pointerId !== pointer.id) return;
    const { start, pan, shift } = pointer;
    pointer = null;
    $('selection-box').hidden = true;
    if (pan) return;
    const point = coordinates(event);
    if (targetMode) { orderAt(point, targetMode); return; }
    if (Math.hypot(point.x - start.x, point.y - start.y) > 6) {
      const ids = view.units.filter(u => {
        if (u.owner !== side || !pieces[u.kind].mobile) return false;
        const pos = field.screenPoint(u.x, u.z, 1, u.id);
        return pos.x >= Math.min(start.x, point.x) && pos.x <= Math.max(start.x, point.x) &&
          pos.y >= Math.min(start.y, point.y) && pos.y <= Math.max(start.y, point.y);
      }).map(u => u.id);
      setSelection(shift ? [...selected, ...ids] : ids);
    } else {
      const unit = selectAt(point);
      if (unit?.owner === side) {
        if (shift) {
          const selection = new Set(selected);
          if (selection.has(unit.id)) selection.delete(unit.id);
          else selection.add(unit.id);
          setSelection(selection);
        } else setSelection([unit.id]);
      } else if (!shift) setSelection([]);
    }
  });

  window.addEventListener('keydown', event => {
    if (document.querySelector('dialog[open]') || event.target.matches('input,button')) return;
    if (event.key.startsWith('Arrow') || event.code === 'Space' || ['KeyQ', 'KeyE'].includes(event.code)) {
      event.preventDefault();
      held.add(event.code);
      if (event.code === 'Space') selectHome();
      return;
    }
    if (event.repeat) return;
    if (event.key === 'Escape') clearTarget();
    if (event.code === 'KeyA') setTarget(orders.advance);
    if (event.code === 'KeyF') changeFormation();
    if (event.code === 'KeyI') inspectSelection();
    if (event.code === 'KeyS') issue(orders.halt, belongs().map(unit => unit.id));
    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        controlGroups.set(event.key, [...selected]);
        notify(`Saved control group ${event.key}`);
      } else {
        const active = new Set(view.units.filter(u => u.owner === side).map(u => u.id));
        setSelection((controlGroups.get(event.key) ?? []).filter(id => active.has(id)));
      }
    }
  });
  window.addEventListener('keyup', event => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  map.addEventListener('click', event => {
    const bounds = map.getBoundingClientRect();
    field.centerOn((event.clientX - bounds.left) / bounds.width * config.width, (event.clientY - bounds.top) / bounds.height * config.depth);
  });
  $('home-button').onclick = selectHome;
  $('inspect-button').onclick = inspectSelection;
  $('minus').onclick = () => field.zoomBy(0.83);
  $('plus').onclick = () => field.zoomBy(1.2);
  $('menu-button').onclick = openMatchMenu;
  $('audio-button').onclick = () => open($('audio-dialog'));
  $('controls-button').onclick = () => open($('help-dialog'));
  $('tech-button').onclick = () => { open($('tech-dialog')); updateResearch(); };
  $('solo-button').onclick = startSolo;
  $('host-button').onclick = () => startNetwork(true, roomCode());
  $('result-menu').onclick = openMatchMenu;
  $('leave-button').onclick = startSolo;
  $('refresh-rooms').onclick = () => ensureDirectory().refresh();
  $('public-room').onchange = announceHost;
  $('host-name').onchange = announceHost;
  $('join-form').onsubmit = event => {
    event.preventDefault();
    const input = $('join-link').value.trim();
    let roomId = input.toLowerCase();
    try { roomId = new URL(input).searchParams.get('room'); } catch { /* a room code */ }
    if (validRoom(roomId)) startNetwork(false, roomId);
    else $('room-status').textContent = 'Enter a valid Feud & Forge invitation or room code.';
  };
  $('copy-button').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('invite-link').value);
      $('room-status').textContent = 'Invitation copied.';
    } catch {
      $('invite-link').select();
      $('room-status').textContent = 'Copy the selected invitation link.';
    }
  };
  $('save-replay').onclick = saveReplay;
  $('result-save').onclick = saveReplay;
  $('open-replay').onclick = () => $('replay-file').click();
  $('replay-file').onchange = loadReplay;

  for (const name of ['music', 'effects']) {
    const input = $(`${name}-volume`);
    const value = $(`${name}-level`);
    input.value = sound.settings[name];
    value.value = `${input.value}%`;
    input.oninput = () => {
      sound.setSettings({ [name]: input.valueAsNumber });
      value.value = `${input.value}%`;
    };
  }
  const mute = $('audio-mute');
  mute.checked = sound.settings.muted;
  mute.onchange = () => sound.setSettings({ muted: mute.checked });
  const unlockAudio = () => sound.unlock();
  for (const event of ['click', 'keydown', 'contextmenu']) document.addEventListener(event, unlockAudio, { capture: true });
  document.addEventListener('visibilitychange', () => sound.visibilityChanged());
}

function updateRoomList(rows, connected) {
  const containing = $('room-list');
  const shown = rows.filter(row => row.id !== code && !row.removed);
  const signature = JSON.stringify(shown.map(row => [row.id, row.name, row.open, row.engine]));
  if (containing.dataset.signature !== signature) {
    containing.dataset.signature = signature;
    containing.replaceChildren(...shown.map(row => {
      const element = document.createElement('li');
      const name = document.createElement('strong');
      const info = document.createElement('small');
      name.textContent = row.name;
      const compatible = row.engine === simulation.engine;
      info.textContent = !compatible ? 'Different build' : row.open ? '1 / 2 · Open' : '2 / 2 · Reserved';
      element.append(name, info, makeButton('Join', () => startNetwork(false, row.id),
        { disabled: !compatible || !row.open, title: `Join ${row.name}` }));
      return element;
    }));
  }
  $('directory-status').textContent = shown.length ? `${shown.length} room${shown.length === 1 ? '' : 's'} found` :
    connected ? 'No rooms listed. Host a duel or use an invitation.' :
      'Connecting to public relays. Invitation links also work between tabs.';
}

function ensureDirectory() {
  if (!directory) directory = openDirectory(updateRoomList);
  return directory;
}

function openMatchMenu() {
  ensureDirectory().refresh();
  open(dialog);
}

function announceHost() {
  const publicHost = mode === 'host' && code && $('public-room').checked && !view.winner;
  const row = publicHost && { id: code, name: roomName($('host-name').value) || 'Neckar skirmish',
    engine: simulation.engine, open: !claim };
  const next = JSON.stringify(row);
  if (next === announced) return;
  announced = next;
  if (row) ensureDirectory().setHost(row);
  else directory?.setHost(null);
}

function shareLocation(id) {
  const url = new URL(location.href);
  if (id) url.searchParams.set('room', id);
  else url.searchParams.delete('room');
  history.replaceState(null, '', url);
}

function closeRoom() {
  if (room && peer) void room.send({ type: 'leave' }, peer);
  room?.close();
  room = null;
  code = null;
  peer = null;
  waitingForSend = false;
  matchStart = false;
  lastContact = 0;
  lastSend = 0;
  replaySent = false;
  guestReplay = null;
  claim = null;
  lastAccepted = 0;
  nextOrder = 0;
  awaiting.clear();
  announced = '';
  directory?.setHost(null);
  $('invite-panel').hidden = true;
  $('leave-button').hidden = true;
  $('room-status').textContent = '';
}

function resetMatch(nextMode, nextSide) {
  closeRoom();
  sound.reset();
  mode = nextMode;
  side = nextSide;
  if (mode !== 'guest') shareLocation(null);
  statusCode = 0;
  statusTick = 0;
  lastOrderTick = 0;
  paused = false;
  winnerPresented = false;
  queues[1].length = 0;
  queues[2].length = 0;
  controlGroups.clear();
  clearTarget();
  lastTick = performance.now();
  actionSignature = '';
  techSignature = '';
}

function startSolo() {
  resetMatch('solo', 1);
  simulation.reset(true);
  dialog.close();
  updateView(decodeView(simulation.state, side));
  selectHome();
  selectKeep();
}

function saveReplay() {
  if (mode === 'guest' && !guestReplay) { notify('The host can export the replay during the match.'); return; }
  const data = mode === 'guest' ? guestReplay : simulation.replay();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `feud-forge-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function loadReplay(event) {
  try {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 8_000_000) throw new Error('The replay is too large.');
    const imported = readReplay(JSON.parse(await file.text()), simulation.engine);
    resetMatch('replay', 1);
    replay = imported;
    simulation.reset(replay.bot);
    setSelection([]);
    updateView(decodeView(simulation.state, side, true));
    dialog.close();
  } catch (error) {
    $('room-status').textContent = error.message;
  } finally {
    event.target.value = '';
  }
}

function fullView(which) {
  return decodeView(simulation.state, which, !!simulation.state[1]);
}

function acknowledge(sequence) {
  if (!Number.isSafeInteger(sequence) || sequence < 0) return;
  nextOrder = Math.max(nextOrder, sequence);
  for (const pending of awaiting.keys()) if (pending <= sequence) awaiting.delete(pending);
}

function receive(data, from) {
  if (!room) return;
  if (mode === 'host') {
    if (data.type === 'hello') {
      if (!validRoom(data.claim)) return;
      if (data.engine !== simulation.engine) {
        void room.send({ type: 'denied', reason: 'This room is running a different game build.' }, from);
        return;
      }
      if (claim && claim !== data.claim) {
        void room.send({ type: 'denied', reason: 'This room already has a challenger.' }, from);
        return;
      }
      const first = !claim;
      const recovered = !first && (peer !== from || performance.now() - lastContact > 4500);
      claim = data.claim;
      peer = from;
      lastContact = performance.now();
      matchStart = true;
      $('room-status').textContent = 'Challenger connected.';
      if (first || recovered) {
        lastTick = performance.now();
        if (first) highlightJoined();
        else notify('Challenger reconnected.');
      }
      void room.send({ type: 'welcome', view: fullView(2), ack: lastAccepted }, peer);
      announceHost();
      return;
    }
    if (from !== peer) return;
    lastContact = performance.now();
    if (data.type === 'order' && data.sequence === lastAccepted + 1) {
      const command = cleanOrder(data.command, 2);
      if (command && queues[2].length < 16 && !view.winner) {
        queues[2].push(command);
        lastAccepted = data.sequence;
      }
    } else if (data.type === 'leave') {
      lastContact = -Infinity;
      notify('The challenger left. The match is paused for reconnection.');
    }
  } else if (mode === 'guest') {
    if (data.type === 'denied' && !peer && typeof data.reason === 'string') {
      $('room-status').textContent = data.reason.slice(0, 140);
      return;
    }
    if (data.type === 'welcome' && (!peer || peer === from) && data.view?.side === 2) {
      const first = !peer;
      peer = from;
      lastContact = performance.now();
      matchStart = true;
      acknowledge(data.ack);
      if (first) {
        updateView(data.view);
        selectHome();
        selectKeep();
        highlightJoined();
      }
      for (const pending of awaiting.values()) void room.send(pending, peer);
    }
    if (from !== peer) return;
    lastContact = performance.now();
    if ((data.type === 'snapshot' || data.type === 'welcome') && data.view?.side === 2 && data.view.tick >= view.tick) {
      acknowledge(data.ack);
      updateView(data.view);
    } else if (data.type === 'replay' && view.winner) {
      try {
        readReplay(data.replay, simulation.engine);
        guestReplay = data.replay;
        $('result-save').disabled = false;
      } catch { /* Different replay version. */ }
    } else if (data.type === 'leave') {
      lastContact = -Infinity;
      notify('The host left the match.');
    }
  }
}

function highlightJoined() {
  dialog.close();
  notify('Duel connected.');
  refreshCommands();
}

function startNetwork(host, roomId) {
  resetMatch(host ? 'host' : 'guest', host ? 1 : 2);
  code = roomId;
  if (!host) {
    claim = guestTicket(code);
    shareLocation(code);
  }
  simulation.reset(false);
  updateView(decodeView(simulation.state, side));
  selectHome();
  selectKeep();
  open(dialog);
  $('leave-button').hidden = false;
  $('room-status').textContent = host ? 'Waiting for a challenger.' : 'Finding the host…';
  if (host) {
    const invitation = new URL(location.href);
    invitation.search = '';
    invitation.searchParams.set('room', code);
    $('invite-link').value = invitation.href;
    $('invite-panel').hidden = false;
  }
  room = openRoom(code, receive, () => {
    if (!matchStart) $('room-status').textContent = 'Searching for a peer. Keep both match tabs open.';
  }, host ? undefined : () => { if (room) void sendHello(); });
  nextReconnect = performance.now() + 15000;
  if (!host) void sendHello();
  else announceHost();
}

function sendHello() {
  return room.send({ type: 'hello', claim, engine: simulation.engine });
}

function heartbeat(now) {
  if (!room || now - lastSend < 1800) return;
  lastSend = now;
  if (mode === 'guest') {
    if (peer && now - lastContact < 4600) {
      void room.send({ type: 'ping' }, peer);
      for (const pending of awaiting.values()) void room.send(pending, peer);
    } else void sendHello();
  } else if (peer) {
    void room.send({ type: 'ping' }, peer);
  }
  if (matchStart && now - lastContact >= 8500) {
    $('room-status').textContent = 'Connection lost. Leave both tabs open to reconnect.';
    $('match-mode').textContent = 'Connection lost';
    refreshCommands();
  }
  if (now >= nextReconnect && now - lastContact > 8500 && (mode === 'guest' || matchStart)) {
    nextReconnect = now + (mode === 'guest' ? 18000 : 13500);
    void room.reconnect();
  }
}

function runMatch(now) {
  const interval = config.seconds * 1000;
  if (now - lastTick < interval) return;
  lastTick = Math.max(lastTick, now - 4 * interval);
  const count = Math.floor((now - lastTick) / interval);
  lastTick += count * interval;
  if (mode === 'guest' || mode === 'host' && !canOrder() && !view.winner || (mode === 'solo' && view.winner)) return;
  if (mode === 'replay') {
    if (paused || simulation.state[0] >= replay.end || simulation.state[1]) return;
    for (let i = 0; i < count && simulation.state[0] < replay.end && !simulation.state[1]; i++) {
      simulation.step(...(replay.log.get(simulation.state[0]) ?? []));
    }
    updateView(decodeView(simulation.state, side, true));
    return;
  }
  if (!view.winner) {
    for (let i = 0; i < count && !simulation.state[1]; i++) {
      simulation.step(queues[1].shift(), queues[2].shift());
    }
    updateView(fullView(side));
  }
  if (mode === 'host' && peer && !waitingForSend && (!view.winner || !replaySent)) {
    const connection = room;
    waitingForSend = true;
    const opponent = peer;
    const finished = !!view.winner;
    connection.send({ type: 'snapshot', view: fullView(2), ack: lastAccepted }, opponent).then(() => {
      if (finished && connection === room && !replaySent) {
        replaySent = true;
        announceHost();
        return connection.send({ type: 'replay', replay: simulation.replay() }, opponent);
      }
    }).finally(() => { if (connection === room) waitingForSend = false; });
  }
}

function animate(now) {
  const delta = Math.min(0.06, (now - lastAnimation) / 1000);
  lastAnimation = now;
  const pace = 31 * delta / field.zoom;
  if (held.has('ArrowLeft')) field.pan(-pace, 0);
  if (held.has('ArrowRight')) field.pan(pace, 0);
  if (held.has('ArrowUp')) field.pan(0, pace);
  if (held.has('ArrowDown')) field.pan(0, -pace);
  if (held.has('KeyQ')) field.rotate(-delta * 1.45);
  if (held.has('KeyE')) field.rotate(delta * 1.45);
  field.frame(now);
  drawLabels();
  if (now - lastMapDraw >= 42) {
    sound.setListener(field.focus, field.heading, field.zoom, config);
    drawMap();
    lastMapDraw = now;
  }
  requestAnimationFrame(animate);
}

async function boot() {
  const engine = fetch(`${import.meta.env.BASE_URL}world.wasm`).then(result => {
    if (!result.ok) throw new Error('Could not load the game engine.');
    return result.arrayBuffer();
  }).then(createSimulation);
  const [model, art] = await Promise.all([engine, loadArt()]);
  simulation = model;
  simulation.reset(true);
  config = { ...worldConfig(simulation.state), terrain: simulation.terrain };
  view = decodeView(simulation.state, side);
  field = new Battlefield(canvas, config, view, art);
  field.selected = selected;
  updateView(view);
  selectHome();
  registerControls();
  const invitation = settings.get('room');
  if (validRoom(invitation)) startNetwork(false, invitation);
  lastTick = lastAnimation = performance.now();
  setInterval(() => {
    const now = performance.now();
    heartbeat(now);
    runMatch(now);
  }, 32);
  $('loading').hidden = true;
  window.addEventListener('pagehide', () => {
    if (room && peer) void room.send({ type: 'leave' }, peer);
    directory?.close();
  });
  requestAnimationFrame(animate);
}

boot().catch(error => {
  $('loading-message').textContent = `The game could not start. ${error.message}`;
  console.error(error);
});
