#!/bin/bash
# Run clippy on the crate that owns an edited .rs file. Exits 0 without acting when the file is not
# in a Cargo project or clippy is not installed.
INPUT=$(cat)
TOOL_NAME=$(echo "$INPUT" | jq -r '.tool_name')
if [[ "$TOOL_NAME" == "Edit" ]] || [[ "$TOOL_NAME" == "Write" ]] || [[ "$TOOL_NAME" == "write_file" ]]; then
    FILE_PATH=$(echo "$INPUT" | jq -r '.tool_input.file_path // .tool_input.path // empty')
    CWD=$(echo "$INPUT" | jq -r '.cwd // empty')
    [[ "$FILE_PATH" == /* || -z "$CWD" ]] || FILE_PATH="$CWD/$FILE_PATH"
    [[ "$FILE_PATH" == *.rs ]] || exit 0

    DIR=$(dirname "$FILE_PATH")
    while [[ "$DIR" != "/" && "$DIR" != "." && ! -f "$DIR/Cargo.toml" ]]; do DIR=$(dirname "$DIR"); done
    [[ -f "$DIR/Cargo.toml" ]] || exit 0
    cd "$DIR" || exit 0
    cargo clippy --version > /dev/null 2>&1 || exit 0

    echo "[Hook] Running cargo clippy in $(basename "$DIR")" >&2
    OUTPUT=$(cargo clippy -q --message-format short 2>&1)
    STATUS=$?
    # clippy exits 0 on warnings, so "OK" also needs empty output.
    if [[ $STATUS -eq 0 && -z "$OUTPUT" ]]; then
        echo "[Hook] clippy OK" >&2
    else
        printf '%s\n' "$OUTPUT" | tail -n 40 >&2
        echo "[Hook] clippy reported issues" >&2
    fi
fi
exit 0
