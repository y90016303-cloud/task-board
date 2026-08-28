import assert from "node:assert/strict";
import test from "node:test";
import autoLaunch from "../desktop/auto-launch.cjs";

const { STARTUP_ARGUMENT, getAutoLaunchState, loginItemIdentity, setAutoLaunchState } = autoLaunch;

function fakeApp({ packaged = true, status = { openAtLogin: false, executableWillLaunchAtLogin: false } } = {}) {
  const calls = [];
  return {
    isPackaged: packaged,
    calls,
    getAppPath: () => "C:\\src\\nebula-note",
    getPath: (name) => {
      assert.equal(name, "exe");
      return "C:\\Program Files\\Nebula Note\\Nebula Note.exe";
    },
    getLoginItemSettings: (options) => {
      calls.push(["get", options]);
      return status;
    },
    setLoginItemSettings: (options) => calls.push(["set", options]),
  };
}

test("packaged app registers the executable with a stable startup argument", () => {
  const app = fakeApp();
  assert.deepEqual(loginItemIdentity(app), {
    name: "Nebula Note",
    path: "C:\\Program Files\\Nebula Note\\Nebula Note.exe",
    args: [STARTUP_ARGUMENT],
  });
});

test("development launch includes the app directory", () => {
  const app = fakeApp({ packaged: false });
  assert.deepEqual(loginItemIdentity(app).args, ["C:\\src\\nebula-note", STARTUP_ARGUMENT]);
});

test("auto launch toggle writes and then reads the Windows login item", () => {
  const status = { openAtLogin: true, executableWillLaunchAtLogin: true };
  const app = fakeApp({ status });
  assert.deepEqual(setAutoLaunchState(app, true, "win32"), { supported: true, enabled: true });
  assert.equal(app.calls[0][0], "set");
  assert.equal(app.calls[0][1].openAtLogin, true);
  assert.equal(app.calls[0][1].enabled, true);
  assert.equal(app.calls[0][1].openAsHidden, true);
  assert.equal(app.calls[1][0], "get");
});

test("unsupported platforms do not create a login item", () => {
  const app = fakeApp();
  assert.deepEqual(getAutoLaunchState(app, "linux"), { supported: false, enabled: false });
  assert.deepEqual(setAutoLaunchState(app, true, "linux"), { supported: false, enabled: false });
  assert.deepEqual(app.calls, []);
});
