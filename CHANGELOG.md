# Changelog

## v0.1.3 — installation/documentation correction (2026-09-09)

No GPIO runtime/backend code change.

### Fixed installation procedure

A real-system test showed that manually copying `node-red-contrib-dietpi-gpiod` only into `node_modules` leaves the package marked by npm as `extraneous`.

This failure mode was reproduced while installing `node-red-dashboard` 3.6.6 through the Node-RED Palette. During the npm operation the manually copied `node-red-contrib-dietpi-gpiod` directory was removed. The already-running Node-RED process continued to use the loaded node code until restart, masking the removal temporarily.

The supported local installation is now:

```text
/mnt/dietpi_userdata/node-red/local-packages/node-red-contrib-dietpi-gpiod
```

registered with:

```bash
npm install --save ./local-packages/node-red-contrib-dietpi-gpiod
```

The expected result is:

```text
node-red-contrib-dietpi-gpiod@0.1.3 -> ./local-packages/node-red-contrib-dietpi-gpiod
```

with no `extraneous` marker.

The procedure also documents cleanup of stale hidden npm package directories and Node-RED `.config.nodes.json` cache entries left by an older manual install.

### Verified result

After correction, Node-RED started the helper from:

```text
/mnt/dietpi_userdata/node-red/local-packages/node-red-contrib-dietpi-gpiod/gpiod_helper.py
```

and the package remained a normal npm file dependency.

## v0.1.3

- automatic helper crash recovery with 1-second retry delay
- deterministic helper lifecycle state machine
- `READY` startup handshake
- outputs recover to configured `Initial`
- strict claimed/unclaimed/error state
- GPIO-specific error messages
- runtime pin/debounce/pull validation
- physical + BCM pin selector and labels
