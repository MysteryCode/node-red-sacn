import { Packet } from "sacn";
import { DMXValues, FIRST_CHANNEL, LAST_CHANNEL } from "./dmx";

export type MergeMode = "htp" | "ltp";

interface Source {
  priority: number;
  values: DMXValues;
  timestamp: number;
}

/** default time after which a silent source no longer takes part in the merge */
export const SOURCE_TIMEOUT = 5000;

/** upper bound of sources tracked per universe; further senders are ignored */
export const MAX_SOURCES = 64;

/**
 * Merges the packets of all sources sending one universe.
 *
 * Only sources with the highest priority take part. HTP takes the highest value
 * per channel, LTP the complete universe of the most recent source.
 */
export class UniverseMerger {
  protected sources = new Map<string, Source>();

  protected mode: MergeMode;

  protected timeout: number;

  protected now: () => number;

  constructor(mode: MergeMode, timeout: number = SOURCE_TIMEOUT, now: () => number = () => performance.now()) {
    this.mode = mode;
    this.timeout = timeout;
    this.now = now;
  }

  push(packet: Packet): DMXValues {
    const timestamp = this.now();

    // forget sources that stopped sending
    for (const [cid, source] of this.sources) {
      if (timestamp - source.timestamp > this.timeout) {
        this.sources.delete(cid);
      }
    }

    const cid = packet.cid.toString("hex");
    if (this.sources.has(cid) || this.sources.size < MAX_SOURCES) {
      // Packet#payload decodes the buffer on every access; decode it once
      this.sources.set(cid, { priority: packet.priority, values: packet.payload, timestamp });
    }

    let maximumPriority = 0;
    for (const { priority } of this.sources.values()) {
      maximumPriority = Math.max(maximumPriority, priority);
    }

    const active = [...this.sources.values()].filter(({ priority }) => priority === maximumPriority);

    return this.mode === "htp" ? this.mergeHTP(active) : this.mergeLTP(active);
  }

  clear(): void {
    this.sources.clear();
  }

  protected mergeHTP(sources: Source[]): DMXValues {
    const merged: DMXValues = {};

    for (let ch = FIRST_CHANNEL; ch <= LAST_CHANNEL; ch++) {
      let value = 0;
      for (const { values } of sources) {
        value = Math.max(value, values[ch] || 0);
      }
      merged[ch] = value;
    }

    return merged;
  }

  protected mergeLTP(sources: Source[]): DMXValues {
    let latest = sources[0];
    for (const source of sources) {
      if (source.timestamp >= latest.timestamp) {
        latest = source;
      }
    }

    return { ...latest.values };
  }
}
