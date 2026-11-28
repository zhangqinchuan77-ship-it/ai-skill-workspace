# Python dependencies

From the skill directory:

```bash
python3 scripts/detect_python_deps.py .
```

The script prints JSON:

```json
{"packages": ["sqlalchemy"], "command": "pip install sqlalchemy", "note": "install when the network allows; if pip cannot run, keep this command"}
```

When `packages` is empty, do not run pip. Say that the scripts use the standard library.

When `packages` is not empty:

1. Show the package list and the `command` value in the preview.
2. Run that command when the network works.
3. If pip cannot run, still show the package list and the exact command. Do not hide the install step.

Import names that are not the pip distribution name:

| Import | pip package |
| --- | --- |
| yaml | pyyaml |
| dotenv | python-dotenv |
| cv2 | opencv-python |
| sklearn | scikit-learn |
| PIL | pillow |
| bs4 | beautifulsoup4 |
| psycopg2 | psycopg2-binary |
| psycopg | psycopg[binary] |
| sqlalchemy | sqlalchemy |
| alembic | alembic |
| requests | requests |
| httpx | httpx |
| rich | rich |
| click | click |
| jinja2 | Jinja2 |
| pytest | pytest |

Other third-party top-level modules are reported under their import name. Standard-library modules and modules defined in the skill directory are ignored.

Run the detector again after a follow-up edit that adds or removes an import.
