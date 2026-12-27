#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
root=$(realpath "${RATTLE_ROOT:-$HOME/rattle}")
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/src"
cp specs/Lib.antt "$tmp/src/"
ln -s "$root/antt/lib" "$tmp/std"
echo '{"name":"seat_claim","mounts":{"std":"std"},"native-extensions":["nat"]}' > "$tmp/antt-project.json"
(cd "$tmp" && "${ANTT:-$root/antt/target/debug/antt}" check --no-cache src)
if [[ ${1:-} == --rattle ]]; then
  mkdir "$tmp/model"
  cp -r src specs proofs BUILD.bazel "$tmp/model/"
  cd "$tmp/model"
  printf 'bazel_dep(name = "rattle")\nlocal_path_override(module_name = "rattle", path = "%s/rattle")\n' "$root" > MODULE.bazel
  cp "$root/rattle/tests/outside/.bazelversion" .
  printf 'try-import %s/rattle/user.bazelrc\n' "$root" > .bazelrc
  bazel build //:seat_claim
fi
