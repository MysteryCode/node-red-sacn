"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { loadNode, sendPackets, wait, freePort } = require("./helpers");

const createNode = loadNode("../dist/nodes/sacn-in/sacn-in.js", "sacn-in");

function config(overrides) {
  return { mode: "htp", output: "full", trigger: "changes", values: "absolute", interface: "", ...overrides };
}

for (const mode of ["passthrough", "htp", "ltp"]) {
  test(`${mode}: receives a universe configured as string`, async () => {
    const port = freePort();
    const node = createNode(config({ mode, universe: "999", port }));
    await wait(50);
    await sendPackets({ port, universe: 999, payload: { 1: 100, 2: 50 } });
    await wait(50);
    node.close();

    assert.ok(node.sent.length > 0, "no message was sent");
    assert.strictEqual(node.sent[0].universe, 999);
    assert.strictEqual(node.sent[0].payload[1], 255);
    assert.ok(Math.abs(node.sent[0].payload[2] - 128) <= 1);
  });
}

test("rejects an invalid universe", () => {
  assert.throws(() => createNode(config({ universe: "abc", port: freePort() })));
});

test("several nodes on the same port each receive their universe (#19)", async () => {
  const port = freePort();
  const first = createNode(config({ universe: 1, port }));
  const second = createNode(config({ universe: 2, port }));
  await wait(50);
  await sendPackets({ port, universe: 1, payload: { 1: 100 } });
  await sendPackets({ port, universe: 2, payload: { 2: 100 } });
  await wait(50);
  first.close();
  second.close();

  assert.ok(first.sent.length > 0, "first node received nothing");
  assert.ok(second.sent.length > 0, "second node received nothing");
  assert.strictEqual(first.sent[0].payload[1], 255);
  assert.strictEqual(second.sent[0].payload[2], 255);
});

test("a node keeps receiving after another node on the same port closes", async () => {
  const port = freePort();
  const first = createNode(config({ universe: 1, port }));
  const second = createNode(config({ universe: 1, port }));
  await wait(50);
  second.close();
  await sendPackets({ port, universe: 1, payload: { 1: 100 } });
  await wait(50);
  first.close();

  assert.ok(first.sent.length > 0, "node received nothing");
});
