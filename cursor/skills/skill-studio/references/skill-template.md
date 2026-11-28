# Skill template

Copy this into `SKILL.md` and replace every slot. Keep the description specific: name the command and the moment to run it. Do not set `disable-model-invocation`.

```markdown
---
name: {{skill-name}}
description: "{{Third person. What command runs, and when. Under 1024 characters.}}"
---

# {{title}}

## Classify

{{type}}. {{why this type won}}.

## Workflow

1. Reuse {{commands}}. Do not add a second entrypoint.
2. Run `{{dry-run-command}}` and read the output.
3. Run the same command without `--dry-run` only when the dry run matches the request.

## Commands

{{one bullet per reused command}}

Source: {{request text, or the repo file that already defines the script}}.

## Database operation

{{Omit this section when the skill does not touch a database.}}

{{create table | alter table | create index | seed rows | drop table, with table and columns.}}

## File layout

- `SKILL.md`
- `scripts/{{script}}.py`
- `references/{{note}}.md`
- `assets/{{asset}}.txt`
- `package.json` only when Node dependencies or npm scripts are required

## Example

Input: {{user request, one line}}

Expected: `{{dry-run-command}}` exits 0.

## Test hints

- {{one check that proves the command ran}}
- {{one check that the description names that command}}

## Revisions

None yet. Later turns edit only the files the new request names.
```

Long checklists stay in `references/`. `SKILL.md` keeps the workflow, the file layout, and one example.
