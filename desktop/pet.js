(() => {
  const api = window.nebula;
  const frames = [
    "./pet-assets/lumpa-rabbit/talk_closed.png",
    "./pet-assets/lumpa-rabbit/talk_tiny.png",
    "./pet-assets/lumpa-rabbit/talk_medium.png",
    "./pet-assets/lumpa-rabbit/talk_wide.png",
    "./pet-assets/lumpa-rabbit/talk_closed_loop.png",
  ];
  const root = document.querySelector("#petRoot");
  const sprite = document.querySelector("#petSprite");
  const name = document.querySelector("#petName");
  const speech = document.querySelector("#speechBubble");
  const fullness = document.querySelector("#fullness");
  const settings = document.querySelector("#settingsPanel");
  const scaleInput = document.querySelector("#scaleInput");
  const opacityInput = document.querySelector("#opacityInput");
  const scaleValue = document.querySelector("#scaleValue");
  const opacityValue = document.querySelector("#opacityValue");
  const heart = document.querySelector("#heartBurst");
  const lockButton = document.querySelector("#toggleLock");
  const compactButton = document.querySelector("#toggleCompact");
  const petButton = document.querySelector("#petButton");
  let state = { scale: 1, opacity: 1, fullness: 72, compact: false, locked: false, name: "Lumpa" };
  let talkTimer;
  let frameTimer;
  let dragState;
  let pendingPetPosition;
  let dragFrame;
  let suppressPetClick = false;

  function applyState(next) {
    state = { ...state, ...(next || {}) };
    root.style.setProperty("--pet-scale", String(state.scale || 1));
    root.style.setProperty("--pet-opacity", String(state.opacity || 1));
    root.classList.toggle("compact", Boolean(state.compact));
    root.classList.toggle("locked", Boolean(state.locked));
    name.textContent = state.name || "Lumpa";
    fullness.textContent = `${Math.round(state.fullness || 0)}%`;
    scaleInput.value = String(Math.round((state.scale || 1) * 100));
    opacityInput.value = String(Math.round((state.opacity || 1) * 100));
    scaleValue.textContent = `${scaleInput.value}%`;
    opacityValue.textContent = `${opacityInput.value}%`;
    lockButton.textContent = state.locked ? "🔒 解锁" : "⌖ 锁定";
    lockButton.title = state.locked ? "解锁位置" : "锁定位置";
    compactButton.textContent = state.compact ? "+ 展开" : "− 紧凑";
    compactButton.title = state.compact ? "展开桌宠" : "紧凑模式";
  }

  function stopTalking() {
    clearTimeout(talkTimer);
    clearInterval(frameTimer);
    root.classList.remove("speaking");
    sprite.src = frames[0];
  }

  function say(message, duration = 3900) {
    if (!message) return;
    speech.textContent = message;
    stopTalking();
    root.classList.add("speaking");
    let index = 0;
    frameTimer = setInterval(() => {
      index = (index + 1) % frames.length;
      sprite.src = frames[index];
    }, 150);
    talkTimer = setTimeout(stopTalking, duration);
  }

  function showHeart() {
    heart.classList.remove("show");
    void heart.offsetWidth;
    heart.classList.add("show");
    root.classList.add("just-fed");
    setTimeout(() => root.classList.remove("just-fed"), 620);
  }

  async function action(payload) {
    try {
      const result = await api.petAction(payload);
      if (result?.state) applyState(result.state);
      return result;
    } catch (error) {
      say("抱歉，刚刚没有完成这个动作。", 3000);
      console.error("Lumpa action failed:", error);
      return null;
    }
  }

  function previewDisplay() {
    root.style.setProperty("--pet-scale", String(Number(scaleInput.value) / 100));
    root.style.setProperty("--pet-opacity", String(Number(opacityInput.value) / 100));
    scaleValue.textContent = `${scaleInput.value}%`;
    opacityValue.textContent = `${opacityInput.value}%`;
  }

  function queuePetMove(position) {
    pendingPetPosition = position;
    if (dragFrame) return;
    dragFrame = requestAnimationFrame(() => {
      dragFrame = 0;
      if (pendingPetPosition) api.movePet(pendingPetPosition);
      pendingPetPosition = undefined;
    });
  }

  function endPetDrag(event) {
    const drag = dragState;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (petButton.hasPointerCapture?.(event.pointerId)) petButton.releasePointerCapture(event.pointerId);
    suppressPetClick = drag.moved;
    if (drag.moved) window.setTimeout(() => { suppressPetClick = false; }, 0);
    dragState = undefined;
    pendingPetPosition = undefined;
    if (dragFrame) cancelAnimationFrame(dragFrame);
    dragFrame = 0;
    petButton.classList.remove("dragging");
  }

  petButton.addEventListener("pointerdown", async (event) => {
    if (event.button !== 0 || state.locked || !api.beginPetDrag) return;
    const drag = {
      pointerId: event.pointerId,
      startScreenX: event.screenX,
      startScreenY: event.screenY,
      bounds: null,
      moved: false,
    };
    dragState = drag;
    petButton.setPointerCapture?.(event.pointerId);
    petButton.classList.add("dragging");
    try {
      const bounds = await api.beginPetDrag();
      if (dragState === drag && bounds) drag.bounds = bounds;
    } catch (error) {
      console.error("Lumpa drag start failed:", error);
      endPetDrag(event);
    }
  });
  petButton.addEventListener("pointermove", (event) => {
    const drag = dragState;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const deltaX = event.screenX - drag.startScreenX;
    const deltaY = event.screenY - drag.startScreenY;
    if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) drag.moved = true;
    if (drag.moved && drag.bounds) queuePetMove({ x: drag.bounds.x + deltaX, y: drag.bounds.y + deltaY });
  });
  petButton.addEventListener("pointerup", endPetDrag);
  petButton.addEventListener("pointercancel", endPetDrag);
  petButton.addEventListener("click", async (event) => {
    if (suppressPetClick) {
      suppressPetClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const result = await action({ type: "talk" });
    if (result?.message) say(result.message);
  });
  document.querySelector("#talkButton").addEventListener("click", async () => {
    const result = await action({ type: "talk" });
    if (result?.message) say(result.message);
  });
  document.querySelector("#feedButton").addEventListener("click", async () => {
    const result = await action({ type: "feed" });
    if (result?.message) say(result.message);
    if (result) showHeart();
  });
  document.querySelector("#toggleSettings").addEventListener("click", () => {
    settings.hidden = !settings.hidden;
  });
  lockButton.addEventListener("click", async () => {
    const result = await action({ type: "toggle-lock" });
    if (result?.state?.locked) say("位置锁好啦。", 2200);
  });
  compactButton.addEventListener("click", () => action({ type: "toggle-compact" }));
  document.querySelector("#closePet").addEventListener("click", () => action({ type: "close" }));
  scaleInput.addEventListener("input", previewDisplay);
  opacityInput.addEventListener("input", previewDisplay);
  const persistDisplay = () => action({ type: "set-display", scale: Number(scaleInput.value) / 100, opacity: Number(opacityInput.value) / 100 });
  scaleInput.addEventListener("change", persistDisplay);
  opacityInput.addEventListener("change", persistDisplay);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") settings.hidden = true;
  });

  api.onPetStateChanged?.(applyState);
  api.onPetOpenSettings?.(() => { settings.hidden = false; });
  api.getPetState()
    .then(applyState)
    .catch(() => say("桌宠状态暂时无法读取。", 3000));
})();
