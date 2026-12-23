#!/usr/bin/env bash
set -euo pipefail

echo "[precheck] Scanning for Zone.Identifier sidecars..."
if find . -path './.git' -prune -o -path './.venv' -prune -o -path './web/node_modules' -prune -o -name '*:Zone.Identifier' -print | grep -q .; then
  echo "ERROR: Windows Zone.Identifier sidecar files detected."
  exit 1
fi

echo "[precheck] Scanning staged files for secrets or local databases..."
STAGED=$(git diff --cached --name-only || true)
if [ -n "$STAGED" ]; then
  if echo "$STAGED" | grep -E '(^|/)\.env($|\.)|\.sqlite$|\.db$|\.pem$|\.key$|id_ed25519|id_rsa' | grep -vq '\.env\.example$'; then
    echo "ERROR: Sensitive file or local database staged for commit."
    exit 1
  fi
fi

echo "[precheck] Validating XML manifests (feral_podcast_context.xml, patch_notes.xml)..."
python3 - <<'PY'
import xml.etree.ElementTree as ET
for path in ("feral_podcast_context.xml", "patch_notes.xml"):
    ET.parse(path)
    print(f"  OK: {path}")
PY

echo "[precheck] Syntax-checking root Python compilers..."
PYTHON_BIN="python3"
[ -x ".venv/bin/python" ] && PYTHON_BIN=".venv/bin/python"
"$PYTHON_BIN" -m py_compile fix_episodes.py generate_feed.py new_show.py

echo "[precheck] ALL GATES PASSED."
