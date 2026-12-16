"""Generates algorithms.js directly from src/core/ai/*.ts for browser execution."""
from __future__ import annotations

import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
AI_DIR = ROOT / "src" / "core" / "ai"
OUT_FILE = ROOT / "algorithms.js"


def find_matching(text: str, start: int, open_ch: str, close_ch: str) -> int:
    depth = 0
    in_str: str | None = None
    i = start
    while i < len(text):
        ch = text[i]
        if in_str:
            if ch == "\\" and i + 1 < len(text):
                i += 2
                continue
            if ch == in_str:
                in_str = None
        else:
            if ch in ("'", '"', "`"):
                in_str = ch
            elif ch == open_ch:
                depth += 1
            elif ch == close_ch:
                depth -= 1
                if depth == 0:
                    return i
        i += 1
    return -1


def remove_block_decls(text: str) -> str:
    """Remove top-level interface / type declarations safely using balanced braces."""
    out = []
    i = 0
    n = len(text)
    while i < n:
        # Check line start for interface or type
        if i == 0 or text[i - 1] == "\n":
            m_iface = re.match(r"(?:export\s+)?interface\s+\w+[^{]*\{", text[i:])
            if m_iface:
                brace_idx = i + m_iface.end() - 1
                end_idx = find_matching(text, brace_idx, "{", "}")
                if end_idx != -1:
                    i = end_idx + 1
                    while i < n and text[i] in " \t\r\n":
                        i += 1
                    continue
            m_type = re.match(r"(?:export\s+)?type\s+\w+\s*=[^;]*;", text[i:])
            if m_type:
                i += m_type.end()
                while i < n and text[i] in " \t\r\n":
                    i += 1
                continue
        out.append(text[i])
        i += 1
    return "".join(out)


def strip_param_list(params: str) -> str:
    if not params.strip():
        return ""
    parts: list[str] = []
    depth = 0
    cur: list[str] = []
    in_str: str | None = None
    i = 0
    while i < len(params):
        ch = params[i]
        if in_str:
            cur.append(ch)
            if ch == "\\" and i + 1 < len(params):
                cur.append(params[i + 1])
                i += 2
                continue
            if ch == in_str:
                in_str = None
        else:
            if ch in ("'", '"', "`"):
                in_str = ch
                cur.append(ch)
            elif ch in "(<[{":
                depth += 1
                cur.append(ch)
            elif ch in ")>]}":
                depth = max(0, depth - 1)
                cur.append(ch)
            elif ch == "," and depth == 0:
                parts.append("".join(cur))
                cur = []
            else:
                cur.append(ch)
        i += 1
    if cur:
        parts.append("".join(cur))

    cleaned: list[str] = []
    for p in parts:
        # Split default assignment `=` at depth 0
        depth = 0
        eq_idx = -1
        for idx, ch in enumerate(p):
            if ch in "(<[{":
                depth += 1
            elif ch in ")>]}":
                depth = max(0, depth - 1)
            elif ch == "=" and depth == 0 and (idx + 1 >= len(p) or p[idx + 1] != ">"):
                eq_idx = idx
                break
        if eq_idx != -1:
            lhs = p[:eq_idx]
            rhs = p[eq_idx + 1 :]
            colon_idx = lhs.find(":")
            if colon_idx != -1:
                lhs = lhs[:colon_idx]
            cleaned.append(f"{lhs.strip()} = {rhs.strip()}")
        else:
            colon_idx = p.find(":")
            name = p[:colon_idx] if colon_idx != -1 else p
            cleaned.append(name.strip())
    return ", ".join(cleaned)


def strip_ts_file(source: str) -> str:
    # 1. Remove imports
    source = re.sub(r"(?ms)^import\s+.*?\s+from\s+['\"][^'\"]+['\"];\s*\n?", "", source)
    # 2. Remove interface & type blocks
    source = remove_block_decls(source)
    # 3. Remove export keywords
    source = re.sub(r"(?m)^export\s+", "", source)
    # 4. Remove access & readonly modifiers
    source = re.sub(r"\b(?:private|public|protected|readonly)\s+", "", source)
    # 5. Clean MinHeap<T> class & new Map/Set/MinHeap<...>
    source = re.sub(r"\bclass\s+MinHeap<\w+>", "class MinHeap", source)
    for generic in ("Map", "Set", "MinHeap"):
        idx = 0
        while True:
            pos = source.find(f"new {generic}<", idx)
            if pos == -1:
                break
            lt = pos + len(f"new {generic}")
            gt = find_matching(source, lt, "<", ">")
            if gt == -1:
                break
            source = source[:lt] + source[gt + 1 :]
            idx = lt

    # 6. Clean class field declarations in MinHeap
    source = re.sub(r"(?m)^(\s+data):\s*[^=]+(\s*=\s*\[\];)", r"\1\2", source)
    source = re.sub(r"(?m)^(\s+compare):[^;]+;", r"\1;", source)

    # 7. Clean function/method declarations anchored at line start: `name(params): RetType {`
    sig_re = re.compile(
        r"(?m)^[ \t]*(function\s+\w+|constructor|get\s+\w+|push|pop|bubbleUp|sinkDown)\s*\("
    )
    pos = 0
    while True:
        m = sig_re.search(source, pos)
        if not m:
            break
        open_paren = m.end() - 1
        close_paren = find_matching(source, open_paren, "(", ")")
        if close_paren == -1:
            pos = m.end()
            continue
        raw_params = source[open_paren + 1 : close_paren]
        clean_params = strip_param_list(raw_params)

        # Find opening `{` of function body after optional `: ReturnType`
        brace_idx = close_paren + 1
        depth_angle = 0
        depth_paren = 0
        depth_brace_type = 0
        in_str: str | None = None
        found_body = -1
        while brace_idx < len(source):
            ch = source[brace_idx]
            if in_str:
                if ch == "\\" and brace_idx + 1 < len(source):
                    brace_idx += 2
                    continue
                if ch == in_str:
                    in_str = None
            else:
                if ch in ("'", '"', "`"):
                    in_str = ch
                elif ch == "<":
                    depth_angle += 1
                elif ch == ">":
                    depth_angle = max(0, depth_angle - 1)
                elif ch == "(":
                    depth_paren += 1
                elif ch == ")":
                    depth_paren = max(0, depth_paren - 1)
                elif ch == "{":
                    # If preceded by `: ` inside a return type object, check if next token after matching `}` is `{` or `|`
                    # In our codebase, return type `{ readonly key: string }` is inside `Array<...>` or followed by `|`.
                    if depth_angle == 0 and depth_paren == 0 and depth_brace_type == 0:
                        # Peek whether this `{` is the function body or an inline object return type
                        end_b = find_matching(source, brace_idx, "{", "}")
                        after = source[end_b + 1 :].lstrip() if end_b != -1 else ""
                        if after.startswith("{") or after.startswith("|") or after.startswith("&"):
                            depth_brace_type += 1
                        else:
                            found_body = brace_idx
                            break
                elif ch == "}":
                    depth_brace_type = max(0, depth_brace_type - 1)
            brace_idx += 1

        if found_body != -1:
            replacement = f"({clean_params}) "
            source = source[:open_paren] + replacement + source[found_body:]
            pos = open_paren + len(replacement) + 1
        else:
            pos = close_paren + 1

    # 8. Clean arrow callbacks `(a, b) => ...`
    source = re.sub(
        r"new MinHeap\(\(([^)]+)\)\s*=>",
        lambda m: f"new MinHeap(({strip_param_list(m.group(1))}) =>",
        source,
    )

    # 9. Clean variable type annotations `const/let name: Type =`
    var_re = re.compile(r"\b(const|let|var)\s+(\w+)\s*:")
    pos = 0
    while True:
        m = var_re.search(source, pos)
        if not m:
            break
        # Find top-level `=` before `;` or `\n`
        scan = m.end()
        d_angle = 0
        d_paren = 0
        d_brack = 0
        d_brace = 0
        eq_pos = -1
        while scan < len(source):
            ch = source[scan]
            if ch == "<":
                d_angle += 1
            elif ch == ">":
                d_angle = max(0, d_angle - 1)
            elif ch == "(":
                d_paren += 1
            elif ch == ")":
                d_paren = max(0, d_paren - 1)
            elif ch == "[":
                d_brack += 1
            elif ch == "]":
                d_brack = max(0, d_brack - 1)
            elif ch == "{":
                d_brace += 1
            elif ch == "}":
                d_brace = max(0, d_brace - 1)
            elif ch == "=" and d_angle == 0 and d_paren == 0 and d_brack == 0 and d_brace == 0:
                if scan + 1 < len(source) and source[scan + 1] != ">":
                    eq_pos = scan
                    break
            elif ch == ";" and d_angle == 0 and d_paren == 0 and d_brack == 0 and d_brace == 0:
                break
            scan += 1
        if eq_pos != -1:
            source = source[: m.start(2) + len(m.group(2))] + " " + source[eq_pos:]
            pos = m.start(2) + len(m.group(2)) + 2
        elif scan < len(source) and source[scan] == ";":
            source = source[: m.start(2) + len(m.group(2))] + source[scan:]
            pos = m.start(2) + len(m.group(2)) + 1
        else:
            pos = m.end()

    # 10. Clean `as Record<...>`
    source = re.sub(r"\s+as\s+Record<[^>]+>", "", source)
    source = re.sub(r"\n{3,}", "\n\n", source)
    return source.strip()


def main() -> None:
    parts = [
        strip_ts_file((AI_DIR / "minHeap.ts").read_text(encoding="utf-8")),
        strip_ts_file((AI_DIR / "problem.ts").read_text(encoding="utf-8")),
        strip_ts_file((AI_DIR / "search.ts").read_text(encoding="utf-8")),
    ]
    bundle = (
        "// AUTO-GENERATED FROM src/core/ai/*.ts via scripts/build_ai_browser.py\n"
        "(function (global) {\n"
        "  'use strict';\n\n"
        + "\n\n".join(parts)
        + "\n\n"
        "  global.AeroAlgorithms = {\n"
        "    ALGORITHM_META,\n"
        "    ACTION_DELTAS,\n"
        "    ACTION_ORDER,\n"
        "    cellKey,\n"
        "    stateKey,\n"
        "    manhattanDistance,\n"
        "    isCellPassable,\n"
        "    createWarehouseProblem,\n"
        "    runSearch,\n"
        "    compareAllAlgorithms,\n"
        "  };\n"
        "})(window);\n"
    )
    OUT_FILE.write_text(bundle, encoding="utf-8")
    print(f"Wrote {OUT_FILE} ({len(bundle)} bytes)")


if __name__ == "__main__":
    main()
