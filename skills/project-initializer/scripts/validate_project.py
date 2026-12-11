#!/usr/bin/env python3
"""Read-only structural checks for project-initializer output; not semantic validation."""
import argparse
import re
import sys
from pathlib import Path

CORE = ('AGENTS.md', 'README.md', 'docs/PRODUCT.md', 'docs/ARCHITECTURE.md',
        'docs/CONVENTIONS.md', 'docs/WORKFLOW.md', 'docs/TASKS.md', 'docs/STATUS.md')
STATES = {'BACKLOG', 'IN_PROGRESS', 'VERIFYING', 'BLOCKED', 'DONE', 'CANCELLED'}

def validate(root, draft=False):
    root = Path(root).resolve()
    errors, warnings, texts = [], [], {}
    for name in CORE:
        p = root / name
        if not p.is_file() or not p.resolve().is_relative_to(root):
            errors.append(f'Missing or outside root: {name}')
            continue
        try:
            s = p.read_text(encoding='utf-8')
        except (OSError, UnicodeError) as e:
            errors.append(f'Cannot read {name}: {e}')
            continue
        texts[name] = s
        if len(s.strip()) < 40:
            errors.append(f'Empty or too short: {name}')
        if re.search(r'\{\{[^{}\n]+\}\}', s):
            errors.append(f'Unfilled placeholder: {name}')
    for name, s in texts.items():
        for link in re.findall(r'\[[^\]\n]+\]\(([^)\s]+)\)', s):
            if re.match(r'^[a-zA-Z][a-zA-Z0-9+.-]*:', link) or link.startswith('#'):
                continue
            path = (root / name).parent / link.split('#')[0]
            if not path.resolve().is_relative_to(root) or not path.exists():
                errors.append(f'Broken/outside link: {name}: {link}')
    tasks = texts.get('docs/TASKS.md', '')
    ids = set()
    for m in re.finditer(r'^#{2,6}\s+(TASK-\d+)\b([^\n]*)\n(.*?)(?=^#{1,3}\s|\Z)', tasks, re.M | re.S):
        tid, _, body = m.groups()
        if tid in ids:
            errors.append(f'Duplicate task: {tid}')
        ids.add(tid)
        state = re.search(r'^-\s*(?:状态|Status)\s*[:：]\s*`?([A-Z_]+)', body, re.M)
        if not state or state.group(1) not in STATES:
            errors.append(f'Invalid/missing task state: {tid}')
    if tasks and not ids:
        warnings.append('No standard task headings found; manually check initial tasks.')
    if 'docs/WORKFLOW.md' in texts:
        for token in ('AWAITING_AUTH', 'DISCUSSING', 'VERIFYING', 'R4', 'A4', 'DONE'):
            if token not in texts['docs/WORKFLOW.md']:
                errors.append(f'Workflow missing required marker: {token}')
    if not draft:
        if not re.search(r'初始化状态\s*[:：]\s*INITIALIZED\b', texts.get('docs/STATUS.md', '')):
            errors.append('STATUS initialization state is not INITIALIZED')
        archive = root / 'docs/archive/INITIALIZATION.md'
        if not archive.is_file() or not archive.resolve().is_relative_to(root):
            errors.append('Initialization archive missing or outside root')
        if (root / 'docs/INITIALIZATION.md').exists():
            errors.append('Active initialization record still exists')
    warnings.append('Semantic consistency, authorization, actual code/test facts, and agent behavior require manual review.')
    return errors, warnings

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project_root')
    parser.add_argument('--draft', action='store_true', help='Skip final handoff checks')
    args = parser.parse_args()
    errors, warnings = validate(args.project_root, args.draft)
    for item in errors:
        print('FAIL:', item)
    for item in warnings:
        print('NOTE:', item)
    print('Structural check:', 'FAIL' if errors else 'PASS')
    return int(bool(errors))

if __name__ == '__main__':
    sys.exit(main())
