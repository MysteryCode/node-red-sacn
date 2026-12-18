"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { Packet } = require("sacn");
const { UniverseMerger } = require("../dist/lib/merge");

function packet(cid, payload, priority = 100) {
  return new Packet({ universe: 1, payload, priority, sequence: 0, sourceName: String(cid), cid: Buffer.alloc(16, cid) });
}

test("HTP takes the highest value per channel", () => {
  const merger = new UniverseMerger("htp");
  merger.push(packet("a", { 1: 100, 2: 10 }));
  const merged = merger.push(packet("b", { 1: 20, 2: 50 }));

  assert.strictEqual(merged[1], 100);
  assert.strictEqual(merged[2], 50);
  assert.strictEqual(merged[3], 0);
});

test("only sources with the highest priority take part", () => {
  const merger = new UniverseMerger("htp");
  merger.push(packet("a", { 1: 100 }, 100));
  const merged = merger.push(packet("b", { 1: 20 }, 150));

  assert.strictEqual(merged[1], 20);
});

test("LTP takes the most recent source", () => {
  let now = 0;
  const merger = new UniverseMerger("ltp", 5000, () => now);
  merger.push(packet("a", { 1: 100, 2: 100 }));
  now = 10;
  const merged = merger.push(packet("b", { 1: 20 }));

  assert.strictEqual(merged[1], 20);
  assert.strictEqual(merged[2], undefined);
});

test("silent sources drop out after the timeout", () => {
  let now = 0;
  const merger = new UniverseMerger("htp", 5000, () => now);
  merger.push(packet("a", { 1: 100 }, 200));
  now = 6000;
  const merged = merger.push(packet("b", { 1: 20 }, 100));

  assert.strictEqual(merged[1], 20);
});

test("ignores further senders once the source limit is reached", () => {
  const merger = new UniverseMerger("htp");
  for (let i = 0; i < 64; i++) {
    merger.push(packet(i, { 1: 10 }));
  }
  const merged = merger.push(packet(200, { 1: 100 }));

  assert.strictEqual(merged[1], 10);
});
