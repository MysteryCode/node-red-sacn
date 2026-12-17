"use strict";
const { Sender } = require("sacn");

// minimal Node-RED runtime stub to run a node outside of Node-RED
function loadNode(file, type) {
  let factory;
  const RED = {
    nodes: {
      createNode() {},
      registerType(name, fn) {
        if (name === type) factory = fn;
      },
    },
    httpAdmin: { get() {} },
    auth: { needsPermission: () => (req, res, next) => next() },
  };
  require(file).default(RED);

  return (config) => {
    const handlers = {};
    const node = {
      sent: [],
      errors: [],
      send(msg) {
        this.sent.push(msg);
      },
      status() {},
      error(err) {
        this.errors.push(err);
      },
      warn() {},
      on(event, fn) {
        handlers[event] = fn;
      },
      input(msg) {
        handlers.input?.(msg);
      },
      close() {
        handlers.close?.();
      },
    };
    factory.call(node, config);

    return node;
  };
}

// send a few unicast sACN packets to localhost
async function sendPackets({ port, universe, payload, priority = 100, count = 3, cid }) {
  const sender = new Sender({ universe, port, useUnicastDestination: "127.0.0.1" });
  for (let i = 0; i < count; i++) {
    await sender.send({ payload, priority, sourceName: "test", cid });
    await wait(30);
  }
  sender.close();
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let nextPort = 46000 + Math.floor(Math.random() * 1000);
const freePort = () => nextPort++;

module.exports = { loadNode, sendPackets, wait, freePort };
