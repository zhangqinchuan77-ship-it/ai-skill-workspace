export function skillSlug(name) {
  const slug = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return slug || "skill";
}

export function projectScaffold(name) {
  const title = String(name || "").trim() || "Skill";
  const slug = skillSlug(title);
  const command = "python3 scripts/run_skill.py --dry-run";
  const referencePath = `references/${slug}.md`;
  const files = {
    "SKILL.md": `---
name: ${slug}
description: "Runs the ${title} starter skill with ${command}. Use when the user asks to run or revise the ${title} skill."
---

# ${title}

Build the ${title} skill the agent can run. Start from this scaffold and edit only the files the next request names.

## Workflow

1. Read this skill and the current files.
2. Run \`${command}\` and read the output.
3. Run \`python3 scripts/run_skill.py\` without \`--dry-run\` only when the dry run matches the request.

## Commands

- \`${command}\`

Source: starter scaffold for ${title}.

## File layout

- \`SKILL.md\`
- \`scripts/run_skill.py\`
- \`${referencePath}\`
- \`assets/file-layout.txt\`
- \`package.json\`
`,
    "scripts/run_skill.py": `#!/usr/bin/env python3
"""Starter check for the ${title} skill. Standard library only."""
import argparse
import sys


def main():
    parser = argparse.ArgumentParser(description="${title} starter skill")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    print(${JSON.stringify(title)})
    print("dry-run" if args.dry_run else "run")
    return 0


if __name__ == "__main__":
    sys.exit(main())
`,
    [referencePath]: `# ${title}

Starter notes for the ${title} skill. Replace this with the longer reference the skill needs. Keep \`SKILL.md\` short.
`,
    "assets/file-layout.txt": `${slug}/
  SKILL.md
  scripts/run_skill.py
  ${referencePath}
  assets/file-layout.txt
  package.json
`,
    "package.json": `${JSON.stringify({ name: slug, private: true, scripts: { check: command } }, null, 2)}\n`,
  };
  return { slug, title, files };
}
