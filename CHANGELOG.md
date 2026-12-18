# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.0.7] - 2026-12-18

### Added

- Add tests (`npm test`, node:test) and a CI job running them.

### Fixed

- sacn-in received nothing when the universe came from the editor as a string; the configured universe is now parsed to a number in sacn-in and sacn-out.
- htp/ltp merging in sacn-in broke for universes from 10 upwards, because the sacn `MergingReceiver` keys universes by `parseInt(universe.toString(36), 10)`; sources are now merged in the node (highest priority only, HTP per channel, LTP latest source, 5 s source timeout).
- Several sacn-in nodes on the same interface and port now share one socket, so each of them receives its universe, also with unicast sACN (#19).

## [0.0.6] - 2026-07-13

### Added

- Localize palette labels and fallback node names through the message catalog for all three nodes, in German and English (en-US).
- Add a `stop` action to the scene-controller.
- Add switch and add playback modes (HTP) to the scene-controller.
- Add a `blackoutOnStop` node setting to the scene-controller.

[Unreleased]: https://github.com/MysteryCode/node-red-sacn/compare/v0.0.7...HEAD
[0.0.7]: https://github.com/MysteryCode/node-red-sacn/compare/v0.0.6...v0.0.7
[0.0.6]: https://github.com/MysteryCode/node-red-sacn/compare/v0.0.5...v0.0.6
