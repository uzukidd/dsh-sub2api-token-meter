#!/bin/sh
set -eu
: "${DSH_INSTALL_DIR:?Run inside DSH}"
: "${DSH_NODE_EXECUTABLE:?Run inside DSH}"
sh "$(dirname "$0")/build.sh" --check
export ELECTRON_RUN_AS_NODE=1
for test in host-resolution auth transport store; do
  "$DSH_NODE_EXECUTABLE" "$(dirname "$0")/../tests/$test.mjs"
done
