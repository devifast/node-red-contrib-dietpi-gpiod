#!/bin/bash
set -euo pipefail

NR=/mnt/dietpi_userdata/node-red
PKG=$NR/local-packages/node-red-contrib-dietpi-gpiod
REPO=https://github.com/devifast/node-red-contrib-dietpi-gpiod.git
EXPECTED_VERSION=0.1.3
STAMP=$(date +%Y%m%d-%H%M%S)

if [ "$(id -u)" -ne 0 ]; then
    echo "ERROR: run as root"
    exit 1
fi

apt install -y gpiod python3-libgpiod git

systemctl stop node-red

install -d -o nodered -g nodered "$NR/local-packages"

if [ ! -e "$PKG" ]; then
    runuser -u nodered -- git clone --depth 1 "$REPO" "$PKG"
else
    echo "Using existing source: $PKG"
fi

VERSION=$(node -p "require('$PKG/package.json').version")
if [ "$VERSION" != "$EXPECTED_VERSION" ]; then
    echo "ERROR: expected v$EXPECTED_VERSION, found v$VERSION"
    echo "Node-RED remains stopped for safety."
    exit 1
fi

cd "$NR"

runuser -u nodered -- npm install --save \
    ./local-packages/node-red-contrib-dietpi-gpiod

echo
echo "=== npm dependency ==="
NPM_LIST=$(npm list node-red-contrib-dietpi-gpiod 2>&1 || true)
echo "$NPM_LIST"

if echo "$NPM_LIST" | grep -q extraneous; then
    echo "ERROR: package is still marked extraneous"
    echo "Node-RED remains stopped for safety."
    exit 1
fi

TARGET=$(readlink -f "$NR/node_modules/node-red-contrib-dietpi-gpiod" || true)
if [ "$TARGET" != "$PKG" ]; then
    echo "ERROR: node_modules link does not resolve to $PKG"
    echo "Resolved path: $TARGET"
    echo "Node-RED remains stopped for safety."
    exit 1
fi

echo
echo "=== package.json / package-lock.json ==="
grep -n 'node-red-contrib-dietpi-gpiod' package.json package-lock.json

# npm can leave a hidden temporary copy when replacing an older manual install.
# Move it out of node_modules only after the correct dependency and symlink
# have been verified.
install -d "$NR/old-packages/$STAMP"

for d in "$NR"/node_modules/.node-red-contrib-dietpi-gpiod-*; do
    if [ -e "$d" ]; then
        mv "$d" "$NR/old-packages/$STAMP/"
    fi
done

# Node-RED may have cached the old hidden npm path.
for f in "$NR/.config.nodes.json" "$NR/.config.nodes.json.backup"; do
    if [ -f "$f" ] && grep -q '/node_modules/.node-red-contrib-dietpi-gpiod-' "$f"; then
        mv "$f" "$f.old.$STAMP"
    fi
done

systemctl start node-red
sleep 10

echo
echo "=== Node-RED ==="
systemctl status node-red --no-pager -l

echo
echo "=== GPIO helper, if active GPIO nodes exist ==="
pgrep -af gpiod_helper.py || true
