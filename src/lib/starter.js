import skillMd from "../../cursor/skills/skill-studio/SKILL.md?raw";
import classifyPy from "../../cursor/skills/skill-studio/scripts/classify_request.py?raw";
import detectPy from "../../cursor/skills/skill-studio/scripts/detect_python_deps.py?raw";
import templateMd from "../../cursor/skills/skill-studio/references/skill-template.md?raw";
import typeNotes from "../../cursor/skills/skill-studio/references/type-notes.md?raw";
import pythonDeps from "../../cursor/skills/skill-studio/references/python-deps.md?raw";
import chartsMd from "../../cursor/skills/skill-studio/references/charts.md?raw";
import layoutTxt from "../../cursor/skills/skill-studio/assets/file-layout.txt?raw";
import pkg from "../../package.json?raw";

export const STARTER_FILES = {
  "SKILL.md": skillMd,
  "scripts/classify_request.py": classifyPy,
  "scripts/detect_python_deps.py": detectPy,
  "references/skill-template.md": templateMd,
  "references/type-notes.md": typeNotes,
  "references/python-deps.md": pythonDeps,
  "references/charts.md": chartsMd,
  "assets/file-layout.txt": layoutTxt,
  "package.json": pkg.endsWith("\n") ? pkg : `${pkg}\n`,
};
