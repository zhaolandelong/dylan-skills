#!/usr/bin/env python3
"""Read-only structural checks for project-initializer output; not semantic validation."""
import argparse
import re
import sys
from pathlib import Path

CORE_V1 = ('AGENTS.md', 'README.md', 'docs/PRODUCT.md', 'docs/ARCHITECTURE.md',
           'docs/CONVENTIONS.md', 'docs/WORKFLOW.md', 'docs/TASKS.md', 'docs/STATUS.md')
CORE_V2 = CORE_V1 + ('docs/REQUIREMENTS.md',)
STATES = {'BACKLOG', 'IN_PROGRESS', 'VERIFYING', 'BLOCKED', 'DONE', 'CANCELLED'}
REQUIREMENT_STATES = {'PROPOSED', 'DISCUSSING', 'CONFIRMED', 'IN_PROGRESS', 'DONE', 'DEFERRED', 'CANCELLED'}

def validate(root, draft=False):
    root = Path(root).resolve()
    errors, warnings, texts = [], [], {}
    workflow_path = root / 'docs/WORKFLOW.md'
    try:
        workflow = workflow_path.read_text(encoding='utf-8') if workflow_path.is_file() else ''
    except (OSError, UnicodeError) as e:
        workflow = ''
        errors.append(f'Cannot read docs/WORKFLOW.md: {e}')
    version = 2 if re.search(r'工作流\s+v?2\.0\.0|Workflow Version:\s*2\.0\.0', workflow) else 1
    core = CORE_V2 if version >= 2 else CORE_V1
    for name in core:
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
    if version >= 2:
        reqs = texts.get('docs/REQUIREMENTS.md', '')
        if not re.search(r'\|\s*ID\s*\|', reqs):
            errors.append('REQUIREMENTS missing ID table')
        for line in reqs.splitlines():
            if line.startswith('| REQ-'):
                cols = [x.strip() for x in line.strip('|').split('|')]
                if len(cols) < 4 or cols[3].strip('`') not in REQUIREMENT_STATES:
                    errors.append(f'Invalid requirement row/state: {line}')
        if 'PROPOSED' not in workflow or 'CONFIRMED' not in workflow:
            errors.append('Workflow missing requirement lifecycle states')
        architecture = texts.get('docs/ARCHITECTURE.md', '')
        section = re.search(r'^##\s+4\.\s+项目目录结构\s*$([\s\S]*?)(?=^##\s|\Z)', architecture, re.M)
        body = section.group(1) if section else ''
        if not re.search(r'^\s*```(?:text)?\s*$', body, re.M) and not re.search(r'^\|\s*(?:路径|Path)\s*\|', body, re.M):
            errors.append('Architecture directory structure must use a tree or table')
    tasks = texts.get('docs/TASKS.md', '')
    if version >= 2:
        for heading in ('## 当前任务', '## 下一任务', '## 当前阶段任务'):
            if heading not in tasks:
                errors.append(f'TASKS missing required section: {heading}')
        for match in re.finditer(r'\[[^\]]+\]\(([^)]+)\)', tasks):
            link = match.group(1)
            target = root / 'docs' / link.split('#')[0]
            if link.startswith(('tasks/', 'archive/tasks/')) and not target.is_file():
                errors.append(f'Task detail link missing: {link}')
        active_ids = set(re.findall(r'^\|\s*(TASK-\d+)\s*\|', tasks, re.M))
        all_tasks = {}
        for folder in ('tasks', 'archive/tasks'):
            directory = root / 'docs' / folder
            if directory.is_dir():
                for file in directory.glob('TASK-*.md'):
                    match = re.search(r'^(TASK-\d+)', file.stem)
                    if match:
                        if match.group(1) in all_tasks:
                            errors.append(f'Duplicate task detail: {match.group(1)}')
                        all_tasks[match.group(1)] = folder
        for tid in active_ids:
            if tid not in all_tasks:
                warnings.append(f'Active task detail not found: {tid}')
        for _, deps in re.findall(r'^\|\s*(TASK-\d+)\s*\|[^|]*\|[^|]*\|([^|]*)\|', tasks, re.M):
            for dep in re.findall(r'TASK-\d+', deps):
                if dep not in active_ids and dep not in all_tasks:
                    errors.append(f'Unknown task dependency: {dep}')
    ids = set()
    if version >= 2:
        for line in tasks.splitlines():
            if line.startswith('| TASK-'):
                cols = [x.strip() for x in line.strip('|').split('|')]
                if len(cols) < 5:
                    errors.append(f'Invalid task board row: {line}')
                    continue
                tid, state = cols[0], cols[2].strip('`')
                if tid in ids:
                    errors.append(f'Duplicate task: {tid}')
                ids.add(tid)
                if state not in STATES:
                    errors.append(f'Invalid task state: {tid}')
                for dep in re.findall(r'TASK-\d+', cols[3]):
                    if dep not in set(re.findall(r'^\|\s*(TASK-\d+)\s*\|', tasks, re.M)):
                        errors.append(f'Unknown task dependency: {dep}')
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
        if version >= 2 and 'REQUIREMENTS' not in texts['docs/WORKFLOW.md']:
            errors.append('Workflow missing requirements document rules')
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
