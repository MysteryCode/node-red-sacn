"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.multicastGroup = multicastGroup;
exports.subscribe = subscribe;
const node_dgram_1 = require("node:dgram");
const sacn_1 = require("sacn");
const MAX_SEQUENCES = 4096;
function multicastGroup(universe) {
  return `239.255.${(universe >> 8) & 0xff}.${universe & 0xff}`;
}
class SharedReceiver {
  socket;
  iface;
  subscribers = new Set();
  memberships = new Map();
  listening = false;
  lastSequence = new Map();
  onEmpty;
  constructor(options, onEmpty) {
    this.iface = options.iface;
    this.onEmpty = onEmpty;
    this.socket = (0, node_dgram_1.createSocket)({ type: "udp4", reuseAddr: options.reuseAddr });
    this.socket.on("message", (msg, rinfo) => this.handleMessage(msg, rinfo.address));
    this.socket.on("error", (err) => this.emitError(err));
    this.socket.bind(options.port, () => {
      this.listening = true;
      for (const universe of this.memberships.keys()) {
        this.join(universe);
      }
    });
  }
  subscribe(universe, onPacket, onError) {
    const subscriber = { universe, onPacket, onError };
    this.subscribers.add(subscriber);
    this.addMembership(universe);
    return {
      setUniverse: (next) => {
        if (next === subscriber.universe) {
          return;
        }
        this.removeMembership(subscriber.universe);
        subscriber.universe = next;
        this.addMembership(next);
      },
      close: () => {
        if (!this.subscribers.delete(subscriber)) {
          return;
        }
        this.removeMembership(subscriber.universe);
        if (this.subscribers.size === 0) {
          this.onEmpty();
          this.socket.close();
        }
      },
    };
  }
  handleMessage(msg, address) {
    let packet;
    try {
      packet = new sacn_1.Packet(msg, address);
    } catch {
      return;
    }
    if (!this.memberships.has(packet.universe)) {
      return;
    }
    const key = `${packet.universe}:${packet.cid.toString("hex")}`;
    const last = this.lastSequence.get(key);
    if (last === undefined && this.lastSequence.size >= MAX_SEQUENCES) {
      this.lastSequence.clear();
    }
    this.lastSequence.set(key, packet.sequence === 255 ? -1 : packet.sequence);
    if (last !== undefined && Math.abs(last - packet.sequence) > 20) {
      return;
    }
    for (const subscriber of this.subscribers) {
      if (subscriber.universe === packet.universe) {
        subscriber.onPacket(packet);
      }
    }
  }
  addMembership(universe) {
    const count = this.memberships.get(universe) ?? 0;
    this.memberships.set(universe, count + 1);
    if (count === 0 && this.listening) {
      this.join(universe);
    }
  }
  removeMembership(universe) {
    const count = this.memberships.get(universe) ?? 0;
    if (count > 1) {
      this.memberships.set(universe, count - 1);
      return;
    }
    this.memberships.delete(universe);
    for (const key of this.lastSequence.keys()) {
      if (key.startsWith(`${universe}:`)) {
        this.lastSequence.delete(key);
      }
    }
    if (this.listening) {
      try {
        this.socket.dropMembership(multicastGroup(universe), this.iface);
      } catch {}
    }
  }
  join(universe) {
    try {
      this.socket.addMembership(multicastGroup(universe), this.iface);
    } catch (err) {
      this.emitError(err);
    }
  }
  emitError(err) {
    for (const subscriber of this.subscribers) {
      subscriber.onError(err);
    }
  }
}
const receivers = new Map();
function subscribe(options, universe, onPacket, onError) {
  const key = `${options.iface ?? "*"}:${options.port}`;
  let receiver = receivers.get(key);
  if (receiver === undefined) {
    const created = new SharedReceiver(options, () => {
      if (receivers.get(key) === created) {
        receivers.delete(key);
      }
    });
    receiver = created;
    receivers.set(key, receiver);
  }
  return receiver.subscribe(universe, onPacket, onError);
}
