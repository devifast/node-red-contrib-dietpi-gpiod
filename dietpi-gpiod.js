"use strict";

module.exports = function(RED) {
    const { spawn } = require("child_process");
    const path = require("path");

    const helperPath = path.join(__dirname, "gpiod_helper.py");
    const validPins = new Set([2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27]);
    const STOPPED = "STOPPED";
    const STARTING = "STARTING";
    const RUNNING = "RUNNING";
    const STOPPING = "STOPPING";

    let helper = null;
    let helperState = STOPPED;
    let stdoutBuffer = "";
    let helperError = "";
    let stopTimer = null;
    let restartTimer = null;
    const nodesByPin = new Map();

    function rawWrite(command) {
        if (helper && helper.stdin && !helper.stdin.destroyed) {
            helper.stdin.write(command + "\n");
            return true;
        }
        return false;
    }

    function write(command) {
        return helperState === RUNNING && rawWrite(command);
    }

    function cancelStop() {
        if (stopTimer) {
            clearTimeout(stopTimer);
            stopTimer = null;
        }
    }

    function cancelRestart() {
        if (restartTimer) {
            clearTimeout(restartTimer);
            restartTimer = null;
        }
    }

    function scheduleRestart() {
        if (restartTimer || nodesByPin.size === 0) {
            return;
        }

        restartTimer = setTimeout(function() {
            restartTimer = null;
            startHelper();
        }, 1000);
    }

    function scheduleStop() {
        cancelStop();

        stopTimer = setTimeout(function() {
            stopTimer = null;

            if (nodesByPin.size === 0 && helper && (helperState === RUNNING || helperState === STARTING)) {
                helperState = STOPPING;
                rawWrite("Q");
            }
        }, 500);
    }

    function setUnclaimed(node, text) {
        node.claimState = "unclaimed";
        node.status({fill:"yellow", shape:"ring", text:text || "unclaimed"});
    }

    function sendClaim(node) {
        if (helperState !== RUNNING) {
            setUnclaimed(node, "waiting for helper");
            return;
        }

        node.claimState = "claiming";
        node.status({fill:"yellow", shape:"ring", text:"GPIO" + node.pin + " claiming"});

        if (node.mode === "in") {
            write("I " + node.pin + " " + node.bias + " " + node.bounce);
        }
        else {
            write("O " + node.pin + " " + node.initial);
        }
    }

    function claimAll() {
        for (const node of nodesByPin.values()) {
            sendClaim(node);
        }
    }

    function dispatch(line) {
        if (line === "READY") {
            if (helperState !== STARTING) {
                return;
            }

            helperState = RUNNING;
            helperError = "";
            claimAll();
            return;
        }

        const parts = line.trim().split(/\s+/);

        if (parts.length < 2) {
            return;
        }

        const type = parts[0];
        const pin = Number(parts[1]);
        const node = nodesByPin.get(pin);

        if (!node) {
            return;
        }

        if (type === "OK") {
            node.claimState = "claimed";
            node.status({fill:"green", shape:"dot", text:"GPIO" + pin + " ready"});
            return;
        }

        if (type === "V" && parts.length >= 3) {
            const value = Number(parts[2]);
            node.claimState = "claimed";
            node.status({fill:"green", shape:"dot", text:"GPIO" + pin + " = " + value});

            if (node.mode === "in") {
                node.send({
                    topic: "gpio/" + pin,
                    payload: value
                });
            }
            return;
        }

        if (type === "ERR") {
            const message = parts.slice(2).join(" ") || "GPIO error";
            node.claimState = "error";
            node.status({fill:"red", shape:"ring", text:"GPIO" + pin + " ERROR"});
            node.error("GPIO" + pin + ": " + message);
        }
    }

    function startHelper() {
        cancelStop();
        cancelRestart();

        if (nodesByPin.size === 0 || helperState !== STOPPED) {
            return;
        }

        helperState = STARTING;
        helperError = "";

        for (const node of nodesByPin.values()) {
            setUnclaimed(node, "starting helper");
        }

        helper = spawn("/usr/bin/python3", [helperPath], {
            cwd: __dirname,
            stdio: ["pipe", "pipe", "pipe"]
        });

        helper.stdout.on("data", function(data) {
            stdoutBuffer += data.toString();

            let pos;
            while ((pos = stdoutBuffer.indexOf("\n")) >= 0) {
                const line = stdoutBuffer.slice(0, pos).trim();
                stdoutBuffer = stdoutBuffer.slice(pos + 1);

                if (line) {
                    dispatch(line);
                }
            }
        });

        helper.stderr.on("data", function(data) {
            const text = data.toString().trim();
            if (text) {
                helperError = helperError ? helperError + " | " + text : text;
            }
        });

        helper.on("error", function(error) {
            helperError = error.message;
        });

        helper.on("close", function(code, signal) {
            const wasStopping = helperState === STOPPING;
            const reason = helperError || ("code=" + code + " signal=" + signal);

            helper = null;
            helperState = STOPPED;
            stdoutBuffer = "";
            helperError = "";

            for (const node of nodesByPin.values()) {
                node.claimState = "unclaimed";
            }

            if (nodesByPin.size === 0) {
                return;
            }

            if (wasStopping) {
                startHelper();
                return;
            }

            for (const node of nodesByPin.values()) {
                node.status({fill:"yellow", shape:"ring", text:"helper recovery"});
                node.error("gpiod helper stopped: " + reason);
            }

            scheduleRestart();
        });
    }

    function claim(node) {
        cancelStop();

        if (!Number.isInteger(node.pin) || !validPins.has(node.pin)) {
            node.claimState = "error";
            node.status({fill:"red", shape:"ring", text:"invalid GPIO"});
            node.error("GPIO" + node.pin + ": not a supported Raspberry Pi 40-pin header GPIO");
            return false;
        }

        if (nodesByPin.has(node.pin)) {
            node.claimState = "error";
            node.status({fill:"red", shape:"ring", text:"GPIO" + node.pin + " busy"});
            node.error("GPIO" + node.pin + ": already used by another dietpi-gpiod node");
            return false;
        }

        nodesByPin.set(node.pin, node);
        node.claimState = "unclaimed";

        if (helperState === RUNNING) {
            sendClaim(node);
        }
        else if (helperState === STOPPED) {
            startHelper();
        }
        else {
            setUnclaimed(node, "waiting for helper");
        }

        return true;
    }

    function release(node) {
        if (nodesByPin.get(node.pin) !== node) {
            return;
        }

        if (node.claimState === "claimed" && helperState === RUNNING) {
            write("D " + node.pin);
        }

        nodesByPin.delete(node.pin);
        node.claimState = "unclaimed";

        if (nodesByPin.size === 0) {
            cancelRestart();
            scheduleStop();
        }
    }

    function GpiodInNode(config) {
        RED.nodes.createNode(this, config);
        const node = this;

        node.pin = Number(config.pin);
        node.mode = "in";
        node.bias = config.bias || "up";
        node.bounce = Number(config.bounce || 25);
        node.claimState = "unclaimed";

        if (!["up", "down", "disabled", "as-is"].includes(node.bias)) {
            node.status({fill:"red", shape:"ring", text:"invalid pull"});
            node.error("GPIO" + node.pin + ": invalid pull configuration");
            return;
        }

        if (!Number.isInteger(node.bounce) || node.bounce < 0 || node.bounce > 10000) {
            node.status({fill:"red", shape:"ring", text:"invalid debounce"});
            node.error("GPIO" + node.pin + ": debounce must be 0..10000 ms");
            return;
        }

        node.registered = claim(node);

        node.on("close", function(done) {
            if (node.registered) {
                release(node);
            }
            done();
        });
    }

    function GpiodOutNode(config) {
        RED.nodes.createNode(this, config);
        const node = this;

        node.pin = Number(config.pin);
        node.mode = "out";
        node.initial = config.initial === "1" ? 1 : 0;
        node.claimState = "unclaimed";
        node.registered = claim(node);

        node.on("input", function(msg, send, done) {
            if (!node.registered || node.claimState !== "claimed" || helperState !== RUNNING) {
                const error = new Error("GPIO" + node.pin + ": output is not claimed");
                node.status({fill:"red", shape:"ring", text:"GPIO" + node.pin + " UNCLAIMED"});
                if (done) {
                    done(error);
                }
                else {
                    node.error(error.message, msg);
                }
                return;
            }

            const value = msg.payload;

            if (value === 1 || value === true || value === "1" || value === "true" || value === "on") {
                write("S " + node.pin + " 1");
            }
            else if (value === 0 || value === false || value === "0" || value === "false" || value === "off") {
                write("S " + node.pin + " 0");
            }
            else {
                node.warn("GPIO" + node.pin + ": output expects 0/1, true/false or on/off");
            }

            if (done) {
                done();
            }
        });

        node.on("close", function(done) {
            if (node.registered) {
                release(node);
            }
            done();
        });
    }

    RED.nodes.registerType("gpiod in", GpiodInNode);
    RED.nodes.registerType("gpiod out", GpiodOutNode);
};
