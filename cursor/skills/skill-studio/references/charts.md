# Charts

Show these after a nested skill has been written. Keep the page on the dark gray theme. Do not put API keys, tokens, or passwords in a chart.

## Flow

Boxes for the parent and each child. Draw an arrow from the parent to each child, in call order. Label the arrow with the call step, such as `1. Payment` or `2. Shipping`. Clicking a box opens that level's `SKILL.md` in the editor and highlights the log lines whose path is that file.

## Architecture

The same nodes, indented so the parent contains its children. Use it to see the directory shape.

## Data

One chart. Choose the kind from the request:

- pie, proportion, or share: a pie
- line, trend, or over time: a line
- otherwise: a bar

The series is the file count at each level unless the request gives numbers of its own. Title the chart with what the numbers are.

## Sequence

One lifeline per level that is the parent or a direct child. A message is a call from the parent to that child.

## Dependencies

Nodes are the skill files. An edge is a call from one `SKILL.md` to a child `SKILL.md`. A third-party Python import is also a dependency and appears as the `pip install` line in the run log.

## Stats

A bar chart with the number of levels, the number of files, and the number of calls.

## Controls

- Switch: one control selects Flow, Architecture, Data, Sequence, Dependencies, or Stats.
- Zoom: scale the visible chart, then return to the original size.
- Export SVG: download the visible `<svg>` only. Do not export hidden charts.
