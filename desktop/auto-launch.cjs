"use strict";

const STARTUP_ARGUMENT = "--nebula-startup";
const LOGIN_ITEM_NAME = "Nebula Note";

function loginItemIdentity(electronApp) {
  const args = electronApp.isPackaged
    ? [STARTUP_ARGUMENT]
    : [electronApp.getAppPath(), STARTUP_ARGUMENT];

  return {
    name: LOGIN_ITEM_NAME,
    path: electronApp.getPath("exe"),
    args,
  };
}

function getAutoLaunchState(electronApp, platform = process.platform) {
  if (platform !== "win32") {
    return { supported: false, enabled: false };
  }

  const status = electronApp.getLoginItemSettings(loginItemIdentity(electronApp));
  return {
    supported: true,
    enabled: Boolean(status.openAtLogin && status.executableWillLaunchAtLogin !== false),
  };
}

function setAutoLaunchState(electronApp, enabled, platform = process.platform) {
  if (platform !== "win32") {
    return { supported: false, enabled: false };
  }

  electronApp.setLoginItemSettings({
    ...loginItemIdentity(electronApp),
    openAtLogin: Boolean(enabled),
    enabled: Boolean(enabled),
    // Restore after Windows sign-in without stealing focus.
    openAsHidden: Boolean(enabled),
  });
  return getAutoLaunchState(electronApp, platform);
}

module.exports = {
  LOGIN_ITEM_NAME,
  STARTUP_ARGUMENT,
  getAutoLaunchState,
  loginItemIdentity,
  setAutoLaunchState,
};
