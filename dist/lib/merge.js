"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UniverseMerger = exports.MAX_SOURCES = exports.SOURCE_TIMEOUT = void 0;
const dmx_1 = require("./dmx");
exports.SOURCE_TIMEOUT = 5000;
exports.MAX_SOURCES = 64;
class UniverseMerger {
  sources = new Map();
  mode;
  timeout;
  now;
  constructor(mode, timeout = exports.SOURCE_TIMEOUT, now = () => performance.now()) {
    this.mode = mode;
    this.timeout = timeout;
    this.now = now;
  }
  push(packet) {
    const timestamp = this.now();
    for (const [cid, source] of this.sources) {
      if (timestamp - source.timestamp > this.timeout) {
        this.sources.delete(cid);
      }
    }
    const cid = packet.cid.toString("hex");
    if (this.sources.has(cid) || this.sources.size < exports.MAX_SOURCES) {
      this.sources.set(cid, { priority: packet.priority, values: packet.payload, timestamp });
    }
    let maximumPriority = 0;
    for (const { priority } of this.sources.values()) {
      maximumPriority = Math.max(maximumPriority, priority);
    }
    const active = [...this.sources.values()].filter(({ priority }) => priority === maximumPriority);
    return this.mode === "htp" ? this.mergeHTP(active) : this.mergeLTP(active);
  }
  clear() {
    this.sources.clear();
  }
  mergeHTP(sources) {
    const merged = {};
    for (let ch = dmx_1.FIRST_CHANNEL; ch <= dmx_1.LAST_CHANNEL; ch++) {
      let value = 0;
      for (const { values } of sources) {
        value = Math.max(value, values[ch] || 0);
      }
      merged[ch] = value;
    }
    return merged;
  }
  mergeLTP(sources) {
    let latest = sources[0];
    for (const source of sources) {
      if (source.timestamp >= latest.timestamp) {
        latest = source;
      }
    }
    return { ...latest.values };
  }
}
exports.UniverseMerger = UniverseMerger;
