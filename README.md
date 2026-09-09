# node-red-contrib-dietpi-gpiod 0.1.3

Minimal low-CPU GPIO IN/OUT nodes for Raspberry Pi Zero 2 W on DietPi/Debian Trixie.

## Backend

- Linux GPIO character device
- `python3-libgpiod`
- one shared Python helper process for all GPIO nodes
- event-driven input monitoring
- kernel debounce
- no `RPi.GPIO`
- no `rpi-lgpio`
- no `lgpio`

## Prerequisites

```bash
apt install -y gpiod python3-libgpiod git
```

The Node-RED service user must be able to access `/dev/gpiochip0`.

## Pin numbering

The editor shows both numbering schemes, for example:

```text
Physical 29 — BCM GPIO5
```

Internally the node, `msg.topic` and libgpiod always use the BCM GPIO number.
Physical pins 27/28 (BCM0/1, HAT ID EEPROM) are intentionally not offered.

## gpiod in

- physical + BCM GPIO selector
- pull-up / pull-down / disabled / as-is
- debounce in milliseconds
- initial value is emitted after a successful claim
- outputs:
  - `msg.topic = "gpio/<BCM>"`
  - `msg.payload = 0` or `1`

## gpiod out

- physical + BCM GPIO selector
- mandatory Initial LOW/HIGH
- accepts:
  - `0` / `1`
  - `false` / `true`
  - `off` / `on`
- status is read back from libgpiod after initialization and every write

## Fail-safe lifecycle

- helper states: `STOPPED`, `STARTING`, `RUNNING`, `STOPPING`
- helper sends `READY` before GPIO claims are issued
- after `Q`, no new commands are sent to the stopping helper
- an unexpected helper exit is retried after 1 second
- all inputs are claimed again after recovery
- all outputs are claimed again at their configured `Initial` value
- output commands are rejected while the GPIO is not successfully claimed
- claim failures remain visible as `GPIOx ERROR` with the full GPIO-specific error

Important: recovery to `Initial` is a software fail-safe. The physical relay state while Linux has released a GPIO still depends on the external hardware and must be verified on the real board.

## Installation

**Do not manually copy this package only into `node_modules`.**

A manually copied package is reported by npm as `extraneous`. On the tested DietPi/Trixie system this failure mode was reproduced while installing another Node-RED Palette module: npm removed the manually copied `node-red-contrib-dietpi-gpiod` directory. The already-running Node-RED process continued to use the loaded code from memory until restart, which can hide the problem temporarily.

Use a persistent local source directory and register it as a normal npm file dependency:

```bash
cd /mnt/dietpi_userdata/node-red

mkdir -p local-packages

git clone https://github.com/devifast/node-red-contrib-dietpi-gpiod.git \
local-packages/node-red-contrib-dietpi-gpiod

runuser -u nodered -- npm install --save \
./local-packages/node-red-contrib-dietpi-gpiod
```

Verify:

```bash
npm list node-red-contrib-dietpi-gpiod
grep -n "dietpi-gpiod" package.json package-lock.json
```

Expected npm result:

```text
node-red-contrib-dietpi-gpiod@0.1.3 -> ./local-packages/node-red-contrib-dietpi-gpiod
```

There must be **no `extraneous` marker**.

Then restart Node-RED:

```bash
systemctl restart node-red
sleep 10
systemctl status node-red --no-pager -l
```

If active GPIO nodes exist, verify the shared helper:

```bash
pgrep -af gpiod_helper.py
```

The helper should run from the persistent package source, for example:

```text
/mnt/dietpi_userdata/node-red/local-packages/node-red-contrib-dietpi-gpiod/gpiod_helper.py
```

See [INSTALL.md](INSTALL.md) for the full verified installation and recovery procedure.

## Scope

- Raspberry Pi Zero 2 W / 40-pin header
- DietPi/Debian Trixie
- `/dev/gpiochip0`
- digital IN/OUT only
- one Node-RED node per BCM GPIO
- no PWM
- no servo/buzzer extras

Compatibility with Raspberry Pi 3/4/5/CM is not claimed until tested.

## 0.1.3

- automatic helper crash recovery with 1-second retry delay
- deterministic helper lifecycle state machine
- `READY` startup handshake
- outputs recover to configured `Initial`
- strict claimed/unclaimed/error state
- GPIO-specific error messages
- runtime pin/debounce/pull validation
- physical + BCM pin selector and labels

## Project note

This project was developed collaboratively: hardware requirements and real-device testing by `devifast`, with software-stack analysis, architecture, code development support, and test strategy assisted by ChatGPT/OpenAI.

The project is intentionally narrow and is not a criticism of `node-red-node-pi-gpio`, Node-RED, DietPi, or their maintainers.
