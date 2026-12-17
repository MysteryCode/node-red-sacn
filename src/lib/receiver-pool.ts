import { createSocket, Socket } from "node:dgram";
import { Packet } from "sacn";

export interface ReceiverOptions {
  port: number;
  iface?: string;
  reuseAddr: boolean;
}

export type PacketListener = (packet: Packet) => void;

export type ErrorListener = (err: Error) => void;

export interface Subscription {
  setUniverse(universe: number): void;
  close(): void;
}

/** upper bound of tracked sequence numbers (sender × universe) per socket */
const MAX_SEQUENCES = 4096;

interface Subscriber {
  universe: number;
  onPacket: PacketListener;
  onError: ErrorListener;
}

/** sACN multicast address of a universe: 239.255.<high byte>.<low byte> */
export function multicastGroup(universe: number): string {
  return `239.255.${(universe >> 8) & 0xff}.${universe & 0xff}`;
}

/**
 * One UDP socket shared by all sacn-in nodes on the same interface and port.
 *
 * With one socket per node, unicast sACN is delivered by the OS to only one of
 * the sockets bound to the port, so only one node received data (#19).
 */
class SharedReceiver {
  protected socket: Socket;

  protected iface: string | undefined;

  protected subscribers = new Set<Subscriber>();

  protected memberships = new Map<number, number>();

  protected listening = false;

  protected lastSequence = new Map<string, number>();

  protected onEmpty: () => void;

  constructor(options: ReceiverOptions, onEmpty: () => void) {
    this.iface = options.iface;
    this.onEmpty = onEmpty;

    this.socket = createSocket({ type: "udp4", reuseAddr: options.reuseAddr });
    this.socket.on("message", (msg, rinfo) => this.handleMessage(msg, rinfo.address));
    this.socket.on("error", (err) => this.emitError(err));
    this.socket.bind(options.port, () => {
      this.listening = true;
      for (const universe of this.memberships.keys()) {
        this.join(universe);
      }
    });
  }

  subscribe(universe: number, onPacket: PacketListener, onError: ErrorListener): Subscription {
    const subscriber: Subscriber = { universe, onPacket, onError };
    this.subscribers.add(subscriber);
    this.addMembership(universe);

    return {
      setUniverse: (next: number) => {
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

  protected handleMessage(msg: Buffer, address: string): void {
    let packet: Packet;
    try {
      packet = new Packet(msg, address);
    } catch {
      // not an sACN data packet (e.g. universe discovery) or corrupt
      return;
    }

    if (!this.memberships.has(packet.universe)) {
      return;
    }

    // drop packets that are significantly out of order, per sender and universe
    const key = `${packet.universe}:${packet.cid.toString("hex")}`;
    const last = this.lastSequence.get(key);
    if (last === undefined && this.lastSequence.size >= MAX_SEQUENCES) {
      // too many senders; start over instead of growing without bound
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

  protected addMembership(universe: number): void {
    const count = this.memberships.get(universe) ?? 0;
    this.memberships.set(universe, count + 1);
    if (count === 0 && this.listening) {
      this.join(universe);
    }
  }

  protected removeMembership(universe: number): void {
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
      } catch {
        // the membership is gone anyway once the socket closes
      }
    }
  }

  protected join(universe: number): void {
    try {
      this.socket.addMembership(multicastGroup(universe), this.iface);
    } catch (err) {
      this.emitError(err as Error);
    }
  }

  protected emitError(err: Error): void {
    for (const subscriber of this.subscribers) {
      subscriber.onError(err);
    }
  }
}

const receivers = new Map<string, SharedReceiver>();

/** listen to a universe on the receiver shared by all nodes with the same interface and port */
export function subscribe(
  options: ReceiverOptions,
  universe: number,
  onPacket: PacketListener,
  onError: ErrorListener,
): Subscription {
  const key = `${options.iface ?? "*"}:${options.port}`;
  let receiver = receivers.get(key);
  if (receiver === undefined) {
    const created: SharedReceiver = new SharedReceiver(options, () => {
      if (receivers.get(key) === created) {
        receivers.delete(key);
      }
    });
    receiver = created;
    receivers.set(key, receiver);
  }

  return receiver.subscribe(universe, onPacket, onError);
}
