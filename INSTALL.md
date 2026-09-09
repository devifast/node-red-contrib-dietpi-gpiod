# Installation

## Verified platform

The current project has been developed and tested on:

- Raspberry Pi Zero 2 W
- DietPi / Debian Trixie
- Node-RED user directory: `/mnt/dietpi_userdata/node-red`
- `python3-libgpiod` 2.x
- `/dev/gpiochip0` with BCM line offsets

Compatibility with other Raspberry Pi generations is not claimed until tested.

## Important: do not copy the package directly into `node_modules`

Do **not** install this package by manually copying the project directory only to:

```text
/mnt/dietpi_userdata/node-red/node_modules/node-red-contrib-dietpi-gpiod
```

A manually copied package is seen by npm as `extraneous`.

This was reproduced on a real DietPi/Node-RED installation:

```text
node-red-contrib-dietpi-gpiod@0.1.3 extraneous
```

While the package was in that state, installing `node-red-dashboard` 3.6.6 through the Node-RED Palette caused npm to remove the entire `node-red-contrib-dietpi-gpiod` directory from `node_modules`.

Node-RED continued to use the already loaded GPIO nodes from memory until the next restart, which made the failure easy to miss.

The package must be registered as a normal npm dependency.

## Recommended installation

Install the system requirements:

```bash
apt install -y gpiod python3-libgpiod git
```

Create a persistent local source directory:

```bash
cd /mnt/dietpi_userdata/node-red

mkdir -p local-packages

git clone https://github.com/devifast/node-red-contrib-dietpi-gpiod.git \
local-packages/node-red-contrib-dietpi-gpiod
```

Register the package with npm:

```bash
cd /mnt/dietpi_userdata/node-red

runuser -u nodered -- npm install --save \
./local-packages/node-red-contrib-dietpi-gpiod
```

Verify:

```bash
npm list node-red-contrib-dietpi-gpiod
```

Expected result:

```text
node-red-contrib-dietpi-gpiod@0.1.3 -> ./local-packages/node-red-contrib-dietpi-gpiod
```

There must be **no `extraneous` marker**.

Also verify that npm recorded the dependency:

```bash
grep -n "dietpi-gpiod" package.json package-lock.json
```

The files should contain:

```text
file:local-packages/node-red-contrib-dietpi-gpiod
```

Then restart Node-RED:

```bash
systemctl restart node-red
sleep 10
systemctl status node-red --no-pager -l
```

If GPIO nodes are present in the active flows, the shared helper can be checked with:

```bash
pgrep -af gpiod_helper.py
```

The helper should run from the persistent package source, for example:

```text
/mnt/dietpi_userdata/node-red/local-packages/node-red-contrib-dietpi-gpiod/gpiod_helper.py
```

## Recovery from an older manual installation

An older manual installation can leave two things behind:

1. a hidden npm directory similar to:

```text
node_modules/.node-red-contrib-dietpi-gpiod-XXXXXXXX
```

2. a cached old path in:

```text
.config.nodes.json
.config.nodes.json.backup
```

A stale cache was reproduced in testing: after the correct symlink had been installed, Node-RED still launched `gpiod_helper.py` from the hidden npm directory until the stale directory and cache reference were removed.

First complete the recommended npm installation and confirm:

```bash
npm list node-red-contrib-dietpi-gpiod
readlink -f node_modules/node-red-contrib-dietpi-gpiod
```

The resolved path must be:

```text
/mnt/dietpi_userdata/node-red/local-packages/node-red-contrib-dietpi-gpiod
```

If `pgrep -af gpiod_helper.py` still shows a hidden `.node-red-contrib-dietpi-gpiod-*` path, use this controlled cleanup:

```bash
cd /mnt/dietpi_userdata/node-red

systemctl stop node-red

mkdir -p old-packages

for d in node_modules/.node-red-contrib-dietpi-gpiod-*; do
    [ -e "$d" ] && mv "$d" old-packages/
done

for f in .config.nodes.json .config.nodes.json.backup; do
    if [ -f "$f" ] && grep -q '/node_modules/.node-red-contrib-dietpi-gpiod-' "$f"; then
        mv "$f" "$f.old"
    fi
done

systemctl start node-red
sleep 10

pgrep -af gpiod_helper.py
```

Node-RED recreates its node cache on startup.

Do not delete the moved old package until the new installation has been verified.

## Why `local-packages`?

The source remains outside npm-managed `node_modules`, while npm records a normal file dependency:

```text
node-red-contrib-dietpi-gpiod
    -> ./local-packages/node-red-contrib-dietpi-gpiod
```

This prevents normal npm/Palette maintenance from treating the custom node as an unknown `extraneous` package.

## Do not run `npm audit fix --force` as part of this procedure

`npm install` may report audit warnings from other packages in the Node-RED installation. They are unrelated to this node. Do not apply breaking dependency changes automatically while installing this package.
