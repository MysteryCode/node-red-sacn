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
