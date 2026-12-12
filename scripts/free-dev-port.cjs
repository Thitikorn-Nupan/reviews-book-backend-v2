const fs = require("node:fs");
const path = require("node:path");
const { parseEnv } = require("node:util");
const { spawnSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");

const projectRoot = path.resolve(__dirname, "..");

function resolvePort(environment, fileEnvironment) {
  const value = String(environment.PORT ?? fileEnvironment.PORT ?? 1337);
  const port = Number(value);
  if (
    !/^\d+$/.test(value) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  return port;
}

function isProjectDevProcess(processInfo, root) {
  if (!processInfo || processInfo.name?.toLowerCase() !== "node.exe")
    return false;
  // npm's Windows shim and Strapi's watcher both launch an absolute CLI path.
  // Reject other Node scripts, other checkouts, and production `strapi start`.
  const match = processInfo.commandLine?.match(
    /^\s*(?:"[^"]+"|\S+)\s+(?:"([^"]+)"|(\S+))\s+develop(?:\s|$)/i,
  );
  const script = match?.[1] || match?.[2];
  if (!script || !path.win32.isAbsolute(script)) return false;
  const expected = path.win32.join(
    root,
    "node_modules",
    "@strapi",
    "strapi",
    "bin",
    "strapi.js",
  );
  return path.win32.normalize(script).toLowerCase() === expected.toLowerCase();
}

function rootsForListeners(snapshot, root) {
  const byId = new Map(snapshot.processes.map((info) => [info.id, info]));
  const roots = new Map();
  // Validate every listener before stopping anything (IPv4 and IPv6 may differ).
  for (const ownerId of snapshot.listeners) {
    let current = byId.get(ownerId);
    if (!isProjectDevProcess(current, root)) {
      throw new Error(
        `Port is used by PID ${ownerId} (${current?.name || "unknown process"}), which is not this project's Strapi development server. Nothing was stopped.`,
      );
    }
    const visited = new Set([current.id]);
    while (
      isProjectDevProcess(byId.get(current.parentId), root) &&
      !visited.has(current.parentId)
    ) {
      current = byId.get(current.parentId);
      visited.add(current.id);
    }
    roots.set(current.id, current);
  }
  return [...roots.values()];
}

function powershell(command, environment) {
  const result = spawnSync(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command],
    {
      cwd: projectRoot,
      env: { ...process.env, ...environment },
      encoding: "utf8",
      windowsHide: true,
      timeout: 15000,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      result.stderr.trim() ||
        "Could not inspect or stop the old development server.",
    );
  return result.stdout.trim();
}

const inspect = `
$ErrorActionPreference = 'Stop'
$portNumber = [int]$env:RB_DEV_PORT
$listeners = @(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq $portNumber | Select-Object -ExpandProperty OwningProcess -Unique)
$processes = @{}
foreach ($ownerId in $listeners) {
  $currentId = [int]$ownerId
  for ($depth = 0; $depth -lt 16 -and $currentId -gt 0; $depth++) {
    if ($processes.ContainsKey($currentId)) { break }
    $item = Get-CimInstance Win32_Process -Filter "ProcessId = $currentId"
    if (-not $item) { break }
    $processes[$currentId] = [pscustomobject]@{
      id = [int]$item.ProcessId
      parentId = [int]$item.ParentProcessId
      name = $item.Name
      commandLine = $item.CommandLine
      created = $item.CreationDate.ToFileTimeUtc().ToString()
    }
    if ($item.Name -ne 'node.exe') { break }
    $currentId = [int]$item.ParentProcessId
  }
}
# A watcher can temporarily release its socket while rebuilding. Include this
# checkout's Node processes so cleanup does not mistake that gap for a free port.
foreach ($item in (Get-CimInstance Win32_Process -Filter "Name = 'node.exe'")) {
  if ($item.CommandLine -and $item.CommandLine.IndexOf($env:RB_DEV_ROOT, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
    $processes[[int]$item.ProcessId] = [pscustomobject]@{
      id = [int]$item.ProcessId
      parentId = [int]$item.ParentProcessId
      name = $item.Name
      commandLine = $item.CommandLine
      created = $item.CreationDate.ToFileTimeUtc().ToString()
    }
  }
}
[pscustomobject]@{ listeners = @($listeners); processes = @($processes.Values) } | ConvertTo-Json -Depth 4 -Compress
`;

const stop = `
$ErrorActionPreference = 'Stop'
$targetId = [int]$env:RB_DEV_PID
$item = Get-CimInstance Win32_Process -Filter "ProcessId = $targetId"
if ($item) {
  if ($item.CreationDate.ToFileTimeUtc().ToString() -ne $env:RB_DEV_CREATED) {
    throw 'The process changed during cleanup. Retry npm run dev.'
  }
  $output = & taskkill.exe /PID $targetId /T /F 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Could not stop development process $targetId." }
}
`;

const waitForPort = `
$ErrorActionPreference = 'Stop'
$portNumber = [int]$env:RB_DEV_PORT
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  $listeners = @(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq $portNumber)
  if ($listeners.Count -eq 0) { exit 0 }
  Start-Sleep -Milliseconds 100
}
throw "Port $portNumber is still busy. Retry npm run dev."
`;

async function main() {
  const envFile = path.resolve(projectRoot, process.env.ENV_PATH || ".env");
  const fileEnvironment = fs.existsSync(envFile)
    ? parseEnv(fs.readFileSync(envFile, "utf8"))
    : {};
  const port = resolvePort(process.env, fileEnvironment);
  if (process.platform !== "win32") {
    console.log(
      "[dev] Automatic port cleanup is available on Windows; starting normally on this platform.",
    );
    return;
  }
  const environment = { RB_DEV_PORT: String(port), RB_DEV_ROOT: projectRoot };
  const deadline = Date.now() + 30000;
  let waiting = false;
  let roots;
  while (true) {
    const snapshot = JSON.parse(powershell(inspect, environment));
    roots = rootsForListeners(snapshot, projectRoot);
    if (
      roots.length ||
      !snapshot.processes.some((info) => isProjectDevProcess(info, projectRoot))
    )
      break;
    if (Date.now() >= deadline) {
      throw new Error(
        `This project's Strapi watcher is running but has not opened port ${port}. Stop it with Ctrl+C in its terminal, or use its original PORT with npm run dev:stop.`,
      );
    }
    if (!waiting) {
      console.log(
        "[dev] Waiting for the existing Strapi watcher to finish starting/reloading...",
      );
      waiting = true;
    }
    await delay(500);
  }
  if (!roots.length) {
    console.log(`[dev] Port ${port} is free.`);
    return;
  }
  for (const processInfo of roots) {
    console.log(
      `[dev] Stopping this project's old Strapi development server (PID ${processInfo.id}, port ${port})...`,
    );
    powershell(stop, {
      ...environment,
      RB_DEV_PID: String(processInfo.id),
      RB_DEV_CREATED: processInfo.created,
    });
  }
  powershell(waitForPort, environment);
  console.log(`[dev] Port ${port} is free.`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[dev] ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { resolvePort, isProjectDevProcess, rootsForListeners };
