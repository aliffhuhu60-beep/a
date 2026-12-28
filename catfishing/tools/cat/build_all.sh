#!/bin/sh
# Builds the three cats in parallel. usage: build_all.sh <python> <cat.npz> <source.glb> <public/assets>
cd "$(dirname "$0")"
for c in oyen hitam puteh; do CATS=$c "$1" build.py "$2" "$3" "$4/.tmp_$c" >/dev/null & done; wait
for c in oyen hitam puteh; do cp -r "$4/.tmp_$c/." "$4/"; rm -r "$4/.tmp_$c"; done
