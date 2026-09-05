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
apt install -y gpiod python3-libgpiod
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

## Install from local directory

```bash
cd /mnt/dietpi_userdata/node-red
sudo -u nodered npm install ./local-packages/node-red-contrib-dietpi-gpiod
systemctl restart node-red
```

When the package is installed as a local symlink, replacing the files in the linked directory and restarting Node-RED is sufficient.

## Scope

- Raspberry Pi Zero 2 W / 40-pin header
- `/dev/gpiochip0`
- digital IN/OUT only
- one Node-RED node per BCM GPIO
- no PWM
- no servo/buzzer extras

## 0.1.3

- automatic helper crash recovery with 1-second retry delay
- deterministic helper lifecycle state machine
- `READY` startup handshake
- outputs recover to configured `Initial`
- strict claimed/unclaimed/error state
- GPIO-specific error messages
- runtime pin/debounce/pull validation
- physical + BCM pin selector and labels
