const assert = require("node:assert/strict");
const { test } = require("node:test");
const { spawn, spawnSync } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const {
  resolvePort,
  isProjectDevProcess,
  rootsForListeners,
} = require("../scripts/free-dev-port.cjs");

const root = String.raw`C:\Apps\reviews-book-backend`;
const info = (
  id,
  parentId,
  script = root + String.raw`\node_modules\@strapi\strapi\bin\strapi.js`,
  mode = "develop",
) => ({
  id,
  parentId,
  name: "node.exe",
  commandLine: `"C:\\Program Files\\nodejs\\node.exe" "${script}" ${mode}`,
});

test("PORT follows the shell, the selected env file, then the server default", () => {
  assert.equal(resolvePort({ PORT: "14337" }, { PORT: "1337" }), 14337);
  assert.equal(resolvePort({}, { PORT: "1338" }), 1338);
  assert.equal(resolvePort({}, {}), 1337);
  for (const PORT of ["", "1337abc", "0", "65536", "-1", "1.5"]) {
    assert.throws(() => resolvePort({ PORT }, {}));
  }
});

test("recognizes the npm shim and the watcher CLI paths", () => {
  assert.equal(isProjectDevProcess(info(10, 1), root), true);
  assert.equal(
    isProjectDevProcess(
      info(
        10,
        1,
        root + String.raw`\node_modules\.bin\\..\@strapi\strapi\bin\strapi.js`,
      ),
      root,
    ),
    true,
  );
});

test("rejects other projects, production servers, relative paths and arbitrary Node code", () => {
  assert.equal(
    isProjectDevProcess(
      info(
        10,
        1,
        String.raw`C:\Apps\another-backend\node_modules\@strapi\strapi\bin\strapi.js`,
      ),
      root,
    ),
    false,
  );
  assert.equal(
    isProjectDevProcess(info(10, 1, undefined, "start"), root),
    false,
  );
  assert.equal(
    isProjectDevProcess(
      info(10, 1, String.raw`node_modules\@strapi\strapi\bin\strapi.js`),
      root,
    ),
    false,
  );
  assert.equal(
    isProjectDevProcess(
      { name: "node.exe", commandLine: `node -e "console.log('${root}')"` },
      root,
    ),
    false,
  );
});

test("stops the matching watcher root once without choosing its npm/terminal parent", () => {
  const parent = info(10, 1);
  const child = info(11, 10);
  const terminal = {
    id: 1,
    parentId: 0,
    name: "cmd.exe",
    commandLine: "cmd /c npm run dev",
  };
  assert.deepEqual(
    rootsForListeners(
      { listeners: [11, 10], processes: [parent, child, terminal] },
      root,
    ),
    [parent],
  );
});

test("refuses all cleanup if any listener is unrelated or cannot be identified", () => {
  assert.throws(
    () =>
      rootsForListeners(
        {
          listeners: [10, 20],
          processes: [info(10, 1), { id: 20, name: "other.exe" }],
        },
        root,
      ),
    /Nothing was stopped/,
  );
  assert.throws(
    () => rootsForListeners({ listeners: [99], processes: [] }, root),
    /Nothing was stopped/,
  );
  assert.deepEqual(
    rootsForListeners({ listeners: [], processes: [] }, root),
    [],
  );
});

test(
  "a real unrelated port listener is left running on Windows",
  { skip: process.platform !== "win32", timeout: 25000 },
  async () => {
    const fixture = spawn(
      process.execPath,
      [
        "-e",
        `require('node:net').createServer().listen(0, '127.0.0.1', function () { console.log(this.address().port); });`,
      ],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    try {
      const port = await new Promise((resolve, reject) => {
        fixture.once("error", reject);
        fixture.stdout.once("data", (chunk) =>
          resolve(Number(String(chunk).trim())),
        );
      });
      const result = spawnSync(
        process.execPath,
        [path.resolve(__dirname, "../scripts/free-dev-port.cjs")],
        {
          env: { ...process.env, PORT: String(port) },
          encoding: "utf8",
          timeout: 20000,
          windowsHide: true,
        },
      );
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Nothing was stopped/);
      assert.equal(fixture.exitCode, null);
      await new Promise((resolve, reject) => {
        const socket = net.connect(port, "127.0.0.1", () => {
          socket.end();
          resolve();
        });
        socket.once("error", reject);
      });
    } finally {
      fixture.kill();
    }
  },
);
