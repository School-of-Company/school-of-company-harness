#!/bin/bash
# Format an edited .rs file with rustfmt. Exits 0 without acting when the file is not in a Cargo
# project or rustfmt is not installed, so installing this module in a non-Rust repo is harmless.
INPUT=$(cat)
TOOL_NAME=$(echo "$INPUT" | jq -r '.tool_name')
if [[ "$TOOL_NAME" == "Edit" ]] || [[ "$TOOL_NAME" == "Write" ]] || [[ "$TOOL_NAME" == "write_file" ]]; then
    FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // .tool_input.path // empty')
    CWD=$(echo "$INPUT" | jq -r '.cwd // empty')
    [[ "$FILE_PATH" == /* || -z "$CWD" ]] || FILE_PATH="$CWD/$FILE_PATH"
    [[ "$FILE_PATH" == *.rs && -f "$FILE_PATH" ]] || exit 0
    command -v rustfmt > /dev/null 2>&1 || exit 0

    # rustfmt on one file does not read Cargo.toml, so pass the crate's edition explicitly.
    DIR=$(dirname "$FILE_PATH")
    while [[ "$DIR" != "/" && "$DIR" != "." && ! -f "$DIR/Cargo.toml" ]]; do DIR=$(dirname "$DIR"); done
    [[ -f "$DIR/Cargo.toml" ]] || exit 0
    EDITION=$(grep -m1 -E '^\s*edition\s*=' "$DIR/Cargo.toml" | grep -oE '[0-9]{4}')

    echo "[Hook] Running rustfmt for $(basename "$FILE_PATH")" >&2
    if rustfmt --edition "${EDITION:-2021}" "$FILE_PATH" 2>&1; then
        echo "[Hook] rustfmt OK" >&2
    else
        echo "[Hook] rustfmt failed" >&2
    fi
fi
exit 0
