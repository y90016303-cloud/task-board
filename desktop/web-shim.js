(() => {
  if (window.nebula) return;
  const token = new URLSearchParams(location.search).get("token") || "";
  const call = async (action, payload = {}) => {
    const response = await fetch(`/api/rpc?token=${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, payload }) });
    const result = await response.json();
    if (!response.ok || result.error) throw new Error(result.error || `HTTP ${response.status}`);
    return result.data;
  };
  window.nebula = {
    getSettings: () => call("settings:get"), setSettings: (patch) => call("settings:set", patch),
    getAutoLaunch: () => call("auto-launch:get"), setAutoLaunch: (enabled) => call("auto-launch:set", { enabled }),
    chooseVault: async () => { alert("请在 Nebula Windows App 的连接中心选择本地 Vault，内嵌页将读取同一设置。"); return null; }, chooseCodexFolder: async () => null,
    chooseWallpaper: async () => null, scanVault: (vaultPath) => call("vault:scan", { vaultPath }), scanCodexTasks: (codexPath) => call("codex:scan", { codexPath }), generateTodayTasks: (options) => call("tasks:generate", options),
    listReviewItems: () => call("review:list"), replaceReviewItems: (items) => call("review:replace", { items }),
    fetchFeed: (options) => call("feed:fetch", options), refreshResearchRadar: (options) => call("research:refresh", options), getResearchRadar: (options) => call("research:get", options), fetchPapers: (options) => call("papers:fetch", options), fetchMarket: (options) => call("market:fetch", options), getMarketSnapshot: (options) => call("market:snapshot", options), fetchMarketHistory: (options) => call("market:history", options), searchMarket: (options) => call("market:search", options), setMarketWatchlist: (symbols) => call("market:watchlist:set", { symbols }), onMarketChanged: () => {}, onMarketWatchlistChanged: () => {},
    openPet: () => call("pet:open"), openPetSettings: () => call("pet:settings"), getPetState: () => call("pet:state"), petAction: async () => false, beginPetDrag: async () => null, movePet: () => {}, onPetStateChanged: () => {}, onPetOpenSettings: () => {},
    captureToVault: (payload) => call("vault:capture", payload), listWidgets: () => call("widget:list"), openWidget: (id) => call("widget:open", { id }), pinWidgetToDesktop: (id) => call("widget:desktop", { id }), pinWidgetToWorkerW: (id) => call("widget:workerw", { id }), openAllWidgets: () => call("widget:open-all"),
    getWidgetState: async () => ({}), widgetAction: async () => false, syncSelected: async () => { throw new Error("请在 Windows App 中完成人工审核写入"); },
    openExternal: async (url) => window.open(url, "_blank", "noopener"), openMiniWeb: async (url) => window.open(url, "_blank", "noopener"),
    getConnectorStatus: async () => ({ signedIn: false, dataConnected: false }), onConnectorChanged: () => {}, onReviewChanged: () => {}, onSettingsChanged: () => {}, onVaultChanged: () => {}, copyText: async (text) => navigator.clipboard.writeText(text),
    minimize: () => {}, maximize: async () => false, close: () => {},
  };
})();
