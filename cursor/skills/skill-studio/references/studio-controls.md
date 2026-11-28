# Studio controls

Keep these in the editor, the live run, and the preview. Do not add a new card stack. The page stays English, on the dark gray theme.

## Diff

Save the previous text of each file before a follow-up write. The editor view is File, Side by side, or Inline. Side by side puts the previous text on the left and the current text on the right. Inline uses `-` for removals and `+` for additions. Leave the file unchanged when the reader is only looking.

## Failure

Next to the expected output, show one failure case:

- Failing step: the check command, or the first step of the flow.
- Rollback: stop later steps, leave files unchanged, and return to the previous version.
- Expected error output: the command, `error: step failed`, and `exit 1`.

## Test

Test runs the open skill’s dry-run in the browser. Append the command, the output, and Pass or Fail under the live run. Do not start a second log.

## History

Every write appends a version with the path and the full text. Opening a version shows that text in the editor and does not change the file. Restore writes that text back and appends a new version named Restored.

## Templates

| Template | Description to fill |
| --- | --- |
| Deploy | Create a deploy skill that reuses npm run build and npm run deploy. |
| Review | Create a review skill that runs the repo lint. |
| Test | Create a test skill that runs pytest -q. |
| Docs | Create a docs skill that updates the README. |
| Database | Create a database skill that creates a users table with a unique email. |

Filling the description and generating happen together.

## Batch

If the description names two or more of deploy, review, test, docs, and database, or it says 批量, write one tree root per skill in the same pass. `deploy/SKILL.md` and `review/SKILL.md` are siblings. Do not nest them under one parent unless the description is a coordinator sentence.

## Import and export

Import takes the pasted markdown. The `name:` field chooses the folder. Open that `SKILL.md` for edit. No disk path is required.

Export builds one zip of the current project files and downloads it. The archive starts with the zip signature and contains each path.

## Dependencies

The chart menu includes Dependencies. Draw an arrow from the parent skill to each child, in call order, using the same call-step label as the flow chart.

## Confirm

These actions ask twice. The first Confirm only asks again. The second Confirm records the log line. Cancel at either step leaves files unchanged.

- Delete the open file.
- Run or test a deploy command while the environment is prod.
- Run or test a database write (`CREATE`, `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, 建表, 插入, 删除表).

## Environment

| Environment | Host | Flags |
| --- | --- | --- |
| dev | dev.internal | `--env=dev --dry-run` |
| staging | staging.internal | `--env=staging` |
| prod | prod.internal | `--env=prod` |

Changing the switch updates only the preview. Confirm environment is what writes the host and flags into `SKILL.md`.
