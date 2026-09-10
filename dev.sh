#!/usr/bin/env bash
set -euo pipefail
npx nodemon --watch . --ext go --exec "go run main.go"

