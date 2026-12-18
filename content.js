(() => {
  if (window.__skyQuickTagLoaded) return;
  window.__skyQuickTagLoaded = true;

  const isTop = window === window.top;

  function isTargetPage() {
    try {
      const u = new URL(window.location.href);
      if (!u.pathname.includes('/corpora/labeling/sdk')) return false;
      const mt = (u.searchParams.get('missionType') || '').toLowerCase();
      return mt === 'label' || mt === 'check';
    } catch (_) {
      return false;
    }
  }

  const SPECIAL_SKIP_TEXT = "小语种无法核对，整题跳过";

  const tagMap = {
    "叙事合理性问题": ["空间关系不连续", "主体状态/事件不连续", "分镜/运镜/转场不合理"],
    "参考对齐问题": ["参考绑定不一致", "参考理解错误", "参考/复刻范围不符"],
    "表现生动性/完整性问题": ["动作呆板/交互失真"],
    "主体结构问题": ["主体结构崩坏"],
    "视觉质量问题": ["构图不佳、色彩／光影不佳、画面质感不佳"],
    "音频质量问题": ["破音／杂音", "无声音／声音缺失", "唇音不同步"],
    "其他问题": ["视觉瑕疵/运动崩坏", "安全合规", "UP问题"]
  };

  let lastEditable = null;
  let lastEditableRect = null;
  let activeFrameSource = null;
  let lastSentFirst = "";

  function isVisible(el) {
    if (!el || !el.getClientRects) return false;
    try {
      return el.getClientRects().length > 0;
    } catch (_) {
      return false;
    }
  }

  function rememberEditable(el) {
    if (!el) return;
    lastEditable = el;
    try {
      lastEditableRect = el.getBoundingClientRect();
    } catch (_) {
      lastEditableRect = null;
    }
  }

  function getEditableFromTarget(target) {
    if (!target) return null;

    let el = target;
    if (target.composedPath && target.composedPath().length) {
      el = target.composedPath()[0];
    }

    let cur = el;
    while (cur && cur !== document.body) {
      if (cur.tagName === "INPUT" || cur.tagName === "TEXTAREA") {
        const type = (cur.getAttribute("type") || "text").toLowerCase();
        const textTypes = ["text", "search", "url", "tel", "email", "password", ""];
        if (type === "" || textTypes.includes(type)) return cur;
      }
      if (cur.isContentEditable) return cur;
      if (cur.classList && (cur.classList.contains("inputarea") || cur.classList.contains("CodeMirror"))) {
        const ta = cur.querySelector && cur.querySelector("textarea");
        if (ta) return ta;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function isUsableEditable(el) {
    if (!el || !document.contains(el)) return false;
    if (el.disabled || el.readOnly) return false;
    if (!isVisible(el)) return false;
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return true;
    return !!el.isContentEditable;
  }

  function resolveEditable(preferred) {
    if (isUsableEditable(preferred)) return preferred;
    if (isUsableEditable(lastEditable)) return lastEditable;

    const active = document.activeElement;
    const activeEdit = getEditableFromTarget(active);
    if (isUsableEditable(activeEdit)) return activeEdit;

    const list = Array.from(document.querySelectorAll(
      'textarea, input[type="text"], input[type="search"], input:not([type]), [contenteditable="true"]'
    )).filter(isUsableEditable);

    if (!list.length) return null;

    if (lastEditableRect) {
      let best = list[0];
      let bestDist = Infinity;
      const cx = (lastEditableRect.left + lastEditableRect.right) / 2;
      const cy = (lastEditableRect.top + lastEditableRect.bottom) / 2;
      for (const cand of list) {
        const r = cand.getBoundingClientRect();
        const ccx = (r.left + r.right) / 2;
        const ccy = (r.top + r.bottom) / 2;
        const d = Math.abs(ccx - cx) + Math.abs(ccy - cy);
        if (d < bestDist) {
          bestDist = d;
          best = cand;
        }
      }
      return best;
    }

    return list[list.length - 1];
  }

  document.addEventListener(
    "focusin",
    (e) => {
      const el = getEditableFromTarget(e.target);
      if (!el) return;
      rememberEditable(el);

      if (!isTop) {
        try {
          window.top.postMessage({ type: "QT_FOCUS_IN" }, "*");
        } catch (_) {}
      } else {
        activeFrameSource = null;
      }
    },
    true
  );

  window.addEventListener("message", (e) => {
    if (!e.data || e.data.type !== "QUICK_TAG_INSERT") return;
    insertToEditable(lastEditable, e.data.text);
  });

  if (isTop) {
    window.addEventListener("message", (e) => {
      if (e.data && e.data.type === "QT_FOCUS_IN") {
        activeFrameSource = e.source;
      }
    });
  }

  function setNativeValue(el, value) {
    const proto =
      el.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) desc.set.call(el, value);
    else el.value = value;
  }

  function insertToEditable(el, text) {
    const targetEl = resolveEditable(el);
    if (!targetEl) return false;

    if (targetEl.tagName === "INPUT" || targetEl.tagName === "TEXTAREA") {
      if (targetEl.disabled || targetEl.readOnly) return false;

      targetEl.focus();
      const start = targetEl.selectionStart ?? targetEl.value.length;
      const end = targetEl.selectionEnd ?? targetEl.value.length;
      const value = targetEl.value;
      const newValue = value.slice(0, start) + text + value.slice(end);

      setNativeValue(targetEl, newValue);
      const pos = start + text.length;
      try {
        targetEl.selectionStart = targetEl.selectionEnd = pos;
      } catch (_) {}

      targetEl.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        composed: true,
        inputType: "insertText",
        data: text
      }));
      targetEl.dispatchEvent(new Event("change", { bubbles: true }));
      rememberEditable(targetEl);
      return true;
    }

    if (targetEl.isContentEditable) {
      targetEl.focus();
      const ok = document.execCommand("insertText", false, text);
      if (!ok) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          const node = document.createTextNode(text);
          range.insertNode(node);
          range.setStartAfter(node);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
      targetEl.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        composed: true,
        inputType: "insertText",
        data: text
      }));
      rememberEditable(targetEl);
      return true;
    }

    return false;
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      return false;
    }
  }

  if (!isTop) return;

  async function sendTextOnce(text) {
    if (activeFrameSource) {
      try {
        activeFrameSource.postMessage({ type: "QUICK_TAG_INSERT", text }, "*");
        return;
      } catch (_) {}
    }

    const ok = insertToEditable(lastEditable, text);
    if (ok) return;

    let sent = false;
    for (let i = 0; i < window.frames.length; i++) {
      try {
        window.frames[i].postMessage({ type: "QUICK_TAG_INSERT", text }, "*");
        sent = true;
      } catch (_) {}
    }

    if (!sent) {
      await copyToClipboard(text);
    }
  }

  const host = document.createElement("div");
  host.id = "__sky_quick_tag_host__";
  host.style.position = "fixed";
  host.style.top = "12px";
  host.style.right = "12px";
  host.style.zIndex = "2147483647";
  host.style.display = "none";
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: "open" });

  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      * {
        box-sizing: border-box;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
      }
      .panel {
        width: 780px;
        max-width: calc(100vw - 24px);
        background: #fff;
        border: 1px solid #e8e8e8;
        border-radius: 10px;
        font-size: 12px;
        color: #333;
        box-shadow: 0 8px 28px rgba(0,0,0,.18);
        user-select: none;
        overflow: hidden;
      }
      .top {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 7px 12px;
        border-bottom: 1px dashed #eee;
        cursor: move;
        font-size: 13px;
      }
      .top-title {
        font-weight: 600;
        color: #333;
        white-space: nowrap;
      }
      .level-bar {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin-left: 8px;
        padding-left: 10px;
        border-left: 1px solid #eee;
      }
      .level-title {
        color: #8c8c8c;
        font-size: 12px;
      }
      .level-btn {
        padding: 2px 8px;
        font-size: 12px;
        border-radius: 6px;
        border: 1px solid #d9d9d9;
        background: #fff;
        color: #333;
        cursor: pointer;
        transition: all .15s;
      }
      .level-btn:hover {
        color: #1677ff;
        border-color: #1677ff;
        background: #f0f7ff;
      }
      .level-btn[data-level="严重"]:hover {
        color: #cf1322;
        border-color: #ff4d4f;
        background: #fff1f0;
      }
      .collapse-btn {
        margin-left: auto;
        cursor: pointer;
        border: none;
        background: transparent;
        color: #999;
        font-size: 14px;
        line-height: 1;
        padding: 2px 4px;
        border-radius: 4px;
      }
      .collapse-btn:hover { color: #333; background: #f5f5f5; }
      .body.collapsed { display: none; }

      .tag-flow {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 12px;
        padding: 9px 12px 6px;
        line-height: 1.7;
      }
      .first-group {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 2px 4px;
      }
      .first-btn {
        border: 1px solid transparent;
        background: #f5f5f5;
        color: #333;
        font-size: 12px;
        font-weight: 600;
        padding: 2px 6px;
        border-radius: 4px;
        cursor: pointer;
        white-space: nowrap;
        transition: all .15s;
      }
      .first-btn:hover {
        color: #1677ff;
        background: #e6f4ff;
      }
      .second-paren {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 1px 2px;
        color: #999;
      }
      .paren {
        color: #bfbfbf;
        font-size: 12px;
      }
      .sep {
        color: #d9d9d9;
        font-size: 11px;
        margin: 0 1px;
      }
      .second-btn {
        border: none;
        background: transparent;
        color: #555;
        font-size: 12px;
        padding: 1px 3px;
        border-radius: 4px;
        cursor: pointer;
        white-space: nowrap;
        transition: all .15s;
      }
      .second-btn:hover {
        color: #1677ff;
        background: #f0f7ff;
      }
      .special-btn {
        border: 1px solid #ffd591;
        background: #fffbe6;
        color: #d46b08;
        font-size: 12px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 4px;
        cursor: pointer;
        white-space: nowrap;
        transition: all .15s;
      }
      .special-btn:hover {
        color: #ad4e00;
        border-color: #ffa940;
        background: #fff1b8;
      }
      .status {
        font-size: 11px;
        color: #8c8c8c;
        padding: 5px 12px 8px;
        border-top: 1px dashed #eee;
      }
    </style>

    <div class="panel" id="panel">
      <div class="top" id="dragBar">
        <span class="top-title">快捷文本模板库</span>
        <span class="level-bar">
          <span class="level-title">【程度】</span>
          <button class="level-btn" data-level="中等">中等</button>
          <button class="level-btn" data-level="严重">严重</button>
        </span>
        <button id="collapseBtn" class="collapse-btn" title="折叠/展开">—</button>
      </div>

      <div class="body" id="body">
        <div class="tag-flow" id="tagFlow"></div>
        <div class="status" id="status">先点一下页面里的输入框，再点标签</div>
      </div>
    </div>
  `;

  const panel = shadow.getElementById("panel");
  const dragBar = shadow.getElementById("dragBar");
  const tagFlow = shadow.getElementById("tagFlow");
  const collapseBtn = shadow.getElementById("collapseBtn");
  const bodyEl = shadow.getElementById("body");
  const statusEl = shadow.getElementById("status");

  panel.addEventListener("mousedown", (e) => {
    if (e.target && e.target.tagName === "BUTTON") e.preventDefault();
  });

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(["panelPos", "collapsed"], (res) => {
      if (res.panelPos) {
        host.style.left = res.panelPos.left + "px";
        host.style.top = res.panelPos.top + "px";
        host.style.right = "auto";
      }
      if (res.collapsed) {
        bodyEl.classList.add("collapsed");
        collapseBtn.textContent = "+";
      }
    });
  }

  collapseBtn.addEventListener("click", () => {
    const collapsed = bodyEl.classList.toggle("collapsed");
    collapseBtn.textContent = collapsed ? "+" : "—";
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ collapsed });
    }
  });

  let dragging = false, dx = 0, dy = 0;
  dragBar.addEventListener("mousedown", (e) => {
    if (e.target.tagName === "BUTTON") return;
    dragging = true;
    const rect = host.getBoundingClientRect();
    dx = e.clientX - rect.left;
    dy = e.clientY - rect.top;
    e.preventDefault();
  });
  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    host.style.left = Math.max(0, e.clientX - dx) + "px";
    host.style.top = Math.max(0, e.clientY - dy) + "px";
    host.style.right = "auto";
  });
  window.addEventListener("mouseup", () => {
    if (!dragging) return;
    dragging = false;
    const rect = host.getBoundingClientRect();
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ panelPos: { left: rect.left, top: rect.top } });
    }
  });

  function resetAllSelection() {
    tagFlow.querySelectorAll(".first-btn").forEach((b) => {
      b.disabled = false;
      b.classList.remove("active");
    });
    tagFlow.querySelectorAll(".second-btn").forEach((b) => {
      b.disabled = false;
      b.classList.remove("active");
    });
  }

  const specialBtn = document.createElement("button");
  specialBtn.className = "special-btn";
  specialBtn.textContent = SPECIAL_SKIP_TEXT;
  specialBtn.addEventListener("click", () => {
    resetAllSelection();
    lastSentFirst = SPECIAL_SKIP_TEXT;
    sendTextOnce(SPECIAL_SKIP_TEXT);
    statusEl.textContent = "已插入：" + SPECIAL_SKIP_TEXT;
  });
  tagFlow.appendChild(specialBtn);

  Object.entries(tagMap).forEach(([first, subs]) => {
    const groupEl = document.createElement("span");
    groupEl.className = "first-group";
    groupEl.dataset.first = first;

    const firstBtn = document.createElement("button");
    firstBtn.className = "first-btn";
    firstBtn.textContent = first;
    firstBtn.dataset.first = first;
    firstBtn.disabled = false;
    groupEl.appendChild(firstBtn);

    const parenWrap = document.createElement("span");
    parenWrap.className = "second-paren";

    const leftParen = document.createElement("span");
    leftParen.className = "paren";
    leftParen.textContent = "(";
    parenWrap.appendChild(leftParen);

    subs.forEach((second, idx) => {
      if (idx > 0) {
        const sep = document.createElement("span");
        sep.className = "sep";
        sep.textContent = "|";
        parenWrap.appendChild(sep);
      }

      const secondBtn = document.createElement("button");
      secondBtn.className = "second-btn";
      secondBtn.textContent = second;
      secondBtn.dataset.first = first;
      secondBtn.dataset.second = second;
      secondBtn.disabled = false;

      secondBtn.addEventListener("click", () => {
        resetAllSelection();

        let text;
        if (lastSentFirst !== first) {
          text = `${first}-${second}`;
          lastSentFirst = first;
        } else {
          text = "-" + second;
        }

        sendTextOnce(text);
        statusEl.textContent = "已插入二级：" + second;
      });

      parenWrap.appendChild(secondBtn);
    });

    const rightParen = document.createElement("span");
    rightParen.className = "paren";
    rightParen.textContent = ")";
    parenWrap.appendChild(rightParen);

    groupEl.appendChild(parenWrap);
    tagFlow.appendChild(groupEl);

    firstBtn.addEventListener("click", () => {
      resetAllSelection();

      lastSentFirst = first;
      sendTextOnce(first);
      statusEl.textContent = "已插入一级：" + first;
    });
  });

  shadow.querySelectorAll(".level-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const level = btn.dataset.level;
      sendTextOnce(`（${level}）:`);
      statusEl.textContent = "已插入程度：" + level;
    });
  });

  function updateVisibility() {
    if (!isTargetPage()) {
      host.style.display = "none";
      return;
    }
    host.style.display = "block";
  }

  updateVisibility();

  ["pushState", "replaceState"].forEach((fn) => {
    const orig = history[fn];
    if (typeof orig === "function" && !orig.__skyQuickTagHooked) {
      const wrapped = function () {
        const r = orig.apply(this, arguments);
        updateVisibility();
        return r;
      };
      wrapped.__skyQuickTagHooked = true;
      try { history[fn] = wrapped; } catch (_) {}
    }
  });
  window.addEventListener("popstate", updateVisibility);
  window.addEventListener("hashchange", updateVisibility);
  setInterval(updateVisibility, 1000);
})();
