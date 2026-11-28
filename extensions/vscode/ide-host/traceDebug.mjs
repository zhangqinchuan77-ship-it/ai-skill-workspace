import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const sessions = new Map();
const workRoot = "/tmp/skill-studio-trace";

function quote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function realOf(file) {
  try {
    return fs.realpathSync(file);
  } catch {
    return file;
  }
}

function bashProgram(source, points, file) {
  const lines = String(source || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const body = lines.map((line, index) => `__studio_dbg ${index + 1}\n${line}`).join("\n");
  const list = points.filter((line) => line > 0).join(",");
  return [
    "set +e",
    '__studio_before=" $(compgen -v | tr $\'\\n\' \' \') "',
    "stepping=0",
    `points=",${list},"`,
    `target=${quote(file)}`,
    "__studio_dbg() {",
    '  local n="$1"',
    "  local hit=0",
    "  local name value cmd expr result shown",
    '  case "$points" in',
    '    *",$n,"*) hit=1 ;;',
    "  esac",
    '  if [ "$hit" != 1 ] && [ "$stepping" != 1 ]; then',
    "    return 0",
    "  fi",
    "  stepping=0",
    '  echo "DEBUG_PAUSED $n" >&2',
    '  echo "DEBUG_FILE $target" >&2',
    '  echo "DEBUG_LOCALS" >&2',
    "  shown=0",
    "  while IFS= read -r name; do",
    '    case "$name" in',
    "      BASH*|COMP*|FUNCNAME|GROUPS|DIRSTACK|PIPESTATUS|_|points|stepping|target|cmd|expr|result|n|hit|name|shown|__studio_before) continue ;;",
    "    esac",
    '    case "$__studio_before" in',
    '      *" $name "*) continue ;;',
    "    esac",
    '    value="${!name}"',
    "    value=${value//$'\\n'/ }",
    '    printf \'%s = %s\\n\' "$name" "${value:0:120}" >&2',
    "    shown=$((shown + 1))",
    '    [ "$shown" -ge 20 ] && break',
    "  done < <(compgen -v)",
    '  echo "DEBUG_WAIT" >&2',
    "  while IFS= read -r cmd; do",
    '    case "$cmd" in',
    "      step) stepping=1; return 0 ;;",
    "      continue) stepping=0; return 0 ;;",
    '      stop|"") exit 0 ;;',
    "      eval\\ *)",
    '        expr="${cmd#eval }"',
    '        if [[ "$expr" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then',
    '          result="${!expr}"',
    "        else",
    '          result=$(eval "$expr" 2>&1) || true',
    "        fi",
    '        result=${result//$\'\\n\'/ }',
    '        echo "DEBUG_VALUE ${result}" >&2',
    '        echo "DEBUG_WAIT" >&2',
    "        ;;",
    "    esac",
    "  done",
    "}",
    body,
    'echo DEBUG_DONE >&2',
    "",
  ].join("\n");
}

function rubyProgram(file, points) {
  const list = points.filter((line) => line > 0).join(", ");
  return [
    `target = ${JSON.stringify(file)}`,
    "real = File.realpath(target) rescue target",
    `points = [${list}]`,
    "stepping = false",
    "trace = TracePoint.new(:line) do |event|",
    "  path = event.path",
    "  resolved = File.realpath(path) rescue path",
    "  next unless path == target || path == real || resolved == real",
    "  line = event.lineno",
    "  next unless stepping || points.include?(line)",
    "  stepping = false",
    "  trace.disable",
    '  names = event.binding.local_variables.reject { |name| name.to_s.start_with?("_") }.first(20)',
    "  locals = names.map { |name|",
    "    begin",
    "      value = event.binding.local_variable_get(name).inspect",
    "    rescue",
    '      value = "?"',
    "    end",
    '    "#{name} = #{value}"[0, 160]',
    '  }.join("\\n")',
    '  $stderr.puts "DEBUG_PAUSED #{line}"',
    '  $stderr.puts "DEBUG_FILE #{real}"',
    '  $stderr.puts "DEBUG_LOCALS"',
    "  $stderr.puts locals unless locals.empty?",
    '  $stderr.puts "DEBUG_WAIT"',
    "  while (cmd = $stdin.gets)",
    "    cmd = cmd.chomp",
    '    if cmd == "step"',
    "      stepping = true",
    "      break",
    '    elsif cmd == "continue"',
    "      stepping = false",
    "      break",
    '    elsif cmd == "stop" || cmd.empty?',
    "      exit 0",
    '    elsif cmd.start_with?("eval ")',
    '      expr = cmd.sub(/\\Aeval /, "")',
    "      begin",
    "        text = event.binding.eval(expr).inspect",
    "      rescue => error",
    "        text = error.message",
    "      end",
      '      $stderr.puts "DEBUG_VALUE #{text.to_s.gsub(/\\s+/, \' \')[0, 180]}"',
    '      $stderr.puts "DEBUG_WAIT"',
    "    end",
    "  end",
    "  trace.enable",
    "end",
    "trace.enable",
    "begin",
    "  load target",
    "rescue => error",
    "  $stderr.puts error.message",
    "end",
    '$stderr.puts "DEBUG_DONE"',
    "",
  ].join("\n");
}

function perlProgram() {
  return [
    "package DB;",
    "BEGIN { $^P |= 2; $DB::single = 1; }",
    'my $want = $ENV{STUDIO_FILE} || "";',
    'my %points = map { $_ => 1 } grep { /^\\d+$/ } split /,/, ($ENV{STUDIO_POINTS} || "");',
    "my $step = 0;",
    "my $busy = 0;",
    "sub DB {",
    "  my (undef, $file, $line) = caller;",
    "  $DB::single = 1;",
    "  return if $busy;",
    "  return unless defined $file && defined $line;",
    "  my $abs = eval { require Cwd; Cwd::abs_path($file) } || $file;",
    "  return unless $file eq $want || $abs eq $want;",
    "  return unless $step || $points{$line};",
    "  $step = 0;",
    "  $busy = 1;",
    '  print STDERR "DEBUG_PAUSED $line\\n";',
    '  print STDERR "DEBUG_FILE $abs\\n";',
    '  print STDERR "DEBUG_LOCALS\\n";',
    '  print STDERR "DEBUG_WAIT\\n";',
    "  while (defined(my $cmd = <STDIN>)) {",
    "    chomp $cmd;",
    '    if ($cmd eq "step") { $step = 1; last; }',
    '    if ($cmd eq "continue") { $step = 0; last; }',
    '    if ($cmd eq "stop" || $cmd eq "") { exit 0; }',
    '    if ($cmd =~ /^eval (.+)$/) {',
    "      my $expr = $1;",
    "      my $value = eval $expr;",
    "      $value = $@ if $@;",
    '      $value = "" unless defined $value;',
    "      $value =~ s/\\s+/ /g;",
    "      $value = substr($value, 0, 180);",
    '      print STDERR "DEBUG_VALUE $value\\nDEBUG_WAIT\\n";',
    "    }",
    "  }",
    "  $busy = 0;",
    "  $DB::single = 1;",
    "}",
    "1;",
    "",
  ].join("\n");
}

function describe(session) {
  const paused = session.err.match(/DEBUG_PAUSED (\d+)/);
  if (!paused) {
    const note = session.err.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("DEBUG_")).slice(-1)[0];
    return { ok: true, done: true, output: session.out.slice(-4000), message: note || "Debug finished" };
  }
  const file = (session.err.match(/DEBUG_FILE (\S+)/) || [])[1] || session.file;
  const locals = ((session.err.match(/DEBUG_LOCALS\n([\s\S]*?)DEBUG_WAIT/) || [])[1] || "").split("\n").map((line) => line.trim()).filter((line) => line && !line.includes("DEBUG_")).slice(0, 20).join("\n");
  return { ok: true, line: Number(paused[1]), file, locals, output: session.out.slice(-4000), message: `Paused at line ${paused[1]}` };
}

function waitFor(session, marker) {
  return new Promise((resolve) => {
    const finish = () => {
      if (session.err.includes(marker) || session.err.includes("DEBUG_DONE") || session.child.exitCode != null || session.child.signalCode) {
        clearTimeout(timer);
        session.notify = null;
        resolve();
      }
    };
    const timer = setTimeout(() => {
      try { session.child.kill("SIGTERM"); } catch { /* already gone */ }
      session.notify = null;
      resolve();
    }, 8000);
    session.notify = finish;
    finish();
  });
}

function attach(session) {
  session.child.stdout.on("data", (chunk) => {
    session.out = (session.out + chunk.toString("utf8")).slice(-20000);
  });
  session.child.stderr.on("data", (chunk) => {
    session.err += chunk.toString("utf8");
    session.notify?.();
  });
  session.child.on("exit", () => session.notify?.());
}

function stop(id) {
  const session = sessions.get(id);
  if (!session) return;
  sessions.delete(id);
  try { session.child.stdin.write("stop\n"); } catch { /* closed */ }
  try { session.child.kill("SIGTERM"); } catch { /* closed */ }
  for (const file of session.files || []) {
    try { fs.unlinkSync(file); } catch { /* already removed */ }
  }
}

export function createTraceDebug() {
  return {
    has(id) { return sessions.has(id); },
    stop,
    async start(id, runtime, root, file, points) {
      stop(id);
      fs.mkdirSync(workRoot, { recursive: true });
      const lines = (points || []).map((line) => Number(line)).filter((line) => line > 0);
      if (!lines.length) lines.push(1);
      const real = realOf(file);
      const stamp = `${id}-${Date.now()}`;
      let child;
      const files = [];
      if (runtime === "shell") {
        const script = path.join(workRoot, `${stamp}.sh`);
        let source = "";
        try { source = fs.readFileSync(file, "utf8"); } catch { source = ""; }
        fs.writeFileSync(script, bashProgram(source.slice(0, 200000), lines, real));
        files.push(script);
        child = spawn("bash", ["--noprofile", "--norc", script], { cwd: root, stdio: ["pipe", "pipe", "pipe"] });
      } else if (runtime === "ruby") {
        const script = path.join(workRoot, `${stamp}.rb`);
        fs.writeFileSync(script, rubyProgram(real, lines));
        files.push(script);
        child = spawn("ruby", [script], { cwd: root, stdio: ["pipe", "pipe", "pipe"] });
      } else {
        const script = path.join(workRoot, `${stamp}.pl`);
        fs.writeFileSync(script, perlProgram(real));
        files.push(script);
        child = spawn("perl", ["-d", real], {
          cwd: root,
          stdio: ["pipe", "pipe", "pipe"],
          env: { ...process.env, PERL5DB: `BEGIN { require ${JSON.stringify(script)} }`, STUDIO_FILE: real, STUDIO_POINTS: lines.join(",") },
        });
      }
      const session = { id, child, file: real, out: "", err: "", files };
      attach(session);
      sessions.set(id, session);
      await waitFor(session, "DEBUG_WAIT");
      const result = describe(session);
      if (result.done) stop(id);
      return result;
    },
    async step(id) {
      const session = sessions.get(id);
      if (!session || session.child.exitCode != null) return { ok: false, done: true, message: "No debug session." };
      session.err = "";
      session.child.stdin.write("step\n");
      await waitFor(session, "DEBUG_WAIT");
      const result = describe(session);
      if (result.done) stop(id);
      return result;
    },
    async resume(id) {
      const session = sessions.get(id);
      if (!session || session.child.exitCode != null) return { ok: false, done: true, message: "No debug session." };
      session.err = "";
      session.child.stdin.write("continue\n");
      await waitFor(session, "DEBUG_WAIT");
      const result = describe(session);
      if (result.done) stop(id);
      return result;
    },
    async evaluate(id, expression) {
      const session = sessions.get(id);
      if (!session || session.child.exitCode != null) return { ok: false, value: "No debug session." };
      session.err = "";
      session.child.stdin.write(`eval ${expression}\n`);
      await waitFor(session, "DEBUG_VALUE");
      const match = session.err.match(/DEBUG_VALUE (.*)/);
      if (!match) return { ok: false, value: "The expression did not return." };
      return { ok: true, value: match[1].trim().slice(0, 180) || "—" };
    },
  };
}
