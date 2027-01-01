#!/bin/sh
# Halbiert alle Texturen für Handys: public/assets -> public/assets-m
cd "$(dirname "$0")/../public" || exit 1
find assets -name '*.jpg' | while read -r f; do o="assets-m/${f#assets/}"; mkdir -p "$(dirname "$o")"; w=$(sips -g pixelWidth "$f" | awk 'END{print $2}'); sips -Z $((w / 2)) -s formatOptions 82 "$f" --out "$o" >/dev/null; done
