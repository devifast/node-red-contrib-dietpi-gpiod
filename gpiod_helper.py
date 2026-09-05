#!/usr/bin/env python3

import os
import selectors
import sys
from datetime import timedelta

import gpiod
from gpiod import EdgeEvent
from gpiod.line import Bias, Direction, Edge, Value

CHIP = "/dev/gpiochip0"

if not os.path.exists(CHIP):
    print(f"GPIO chip not found: {CHIP}", file=sys.stderr, flush=True)
    raise SystemExit(1)

selector = selectors.DefaultSelector()
selector.register(sys.stdin.fileno(), selectors.EVENT_READ, ("stdin", None))

lines = {}
stdin_buffer = ""


def send(text):
    print(text, flush=True)


def get_bias(name):
    if name == "up":
        return Bias.PULL_UP
    if name == "down":
        return Bias.PULL_DOWN
    if name == "disabled":
        return Bias.DISABLED
    if name == "as-is":
        return Bias.AS_IS
    raise ValueError("invalid bias")


def release_pin(pin):
    item = lines.pop(pin, None)

    if not item:
        return

    if item["mode"] == "in":
        try:
            selector.unregister(item["request"].fd)
        except Exception:
            pass

    item["request"].release()


def add_input(pin, bias, bounce):
    if pin in lines:
        raise RuntimeError("already claimed by helper")

    settings = gpiod.LineSettings(
        direction=Direction.INPUT,
        edge_detection=Edge.BOTH,
        bias=get_bias(bias),
        debounce_period=timedelta(milliseconds=bounce)
    )

    request = gpiod.request_lines(
        CHIP,
        consumer="node-red-gpiod",
        config={pin: settings}
    )

    lines[pin] = {
        "mode": "in",
        "request": request
    }

    selector.register(
        request.fd,
        selectors.EVENT_READ,
        ("gpio", pin)
    )

    send(f"OK {pin}")
    value = 1 if request.get_value(pin) == Value.ACTIVE else 0
    send(f"V {pin} {value}")


def add_output(pin, initial):
    if pin in lines:
        raise RuntimeError("already claimed by helper")

    settings = gpiod.LineSettings(
        direction=Direction.OUTPUT,
        output_value=Value.ACTIVE if initial else Value.INACTIVE
    )

    request = gpiod.request_lines(
        CHIP,
        consumer="node-red-gpiod",
        config={pin: settings}
    )

    lines[pin] = {
        "mode": "out",
        "request": request
    }

    send(f"OK {pin}")
    value = 1 if request.get_value(pin) == Value.ACTIVE else 0
    send(f"V {pin} {value}")


def set_output(pin, value):
    item = lines.get(pin)

    if not item or item["mode"] != "out":
        raise RuntimeError("not a claimed output")

    item["request"].set_value(
        pin,
        Value.ACTIVE if value else Value.INACTIVE
    )

    value = 1 if item["request"].get_value(pin) == Value.ACTIVE else 0
    send(f"V {pin} {value}")


def handle_command(line):
    parts = line.strip().split()

    if not parts:
        return

    command = parts[0].upper()

    try:
        if command == "I" and len(parts) == 4:
            add_input(int(parts[1]), parts[2].lower(), int(parts[3]))

        elif command == "O" and len(parts) == 3:
            add_output(int(parts[1]), int(parts[2]))

        elif command == "S" and len(parts) == 3:
            set_output(int(parts[1]), int(parts[2]))

        elif command == "D" and len(parts) == 2:
            pin = int(parts[1])
            release_pin(pin)
            send(f"OK {pin}")

        elif command == "Q":
            raise SystemExit

        else:
            send("ERR - invalid command")

    except Exception as error:
        pin = parts[1] if len(parts) > 1 else "-"
        send(f"ERR {pin} {error}")


def handle_stdin():
    global stdin_buffer

    data = os.read(sys.stdin.fileno(), 4096)

    if not data:
        raise SystemExit

    stdin_buffer += data.decode()

    while "\n" in stdin_buffer:
        line, stdin_buffer = stdin_buffer.split("\n", 1)
        handle_command(line)


def handle_gpio(pin):
    request = lines[pin]["request"]

    for event in request.read_edge_events():
        value = 1 if event.event_type == EdgeEvent.Type.RISING_EDGE else 0
        send(f"V {pin} {value}")


send("READY")

try:
    while True:
        for key, _ in selector.select():
            kind, pin = key.data

            if kind == "stdin":
                handle_stdin()
            else:
                handle_gpio(pin)

except (KeyboardInterrupt, SystemExit):
    pass

finally:
    for pin in list(lines):
        release_pin(pin)

    selector.close()
