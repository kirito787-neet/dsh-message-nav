window.__ModuleLoader__.load({
  id: "dsh-message-nav",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    const reactModule = require("react");
    const React = reactModule && reactModule.default && reactModule.default.useState ? reactModule.default : reactModule;
    const reactDomModule = require("react-dom");
    const ReactDOM = reactDomModule && reactDomModule.default && reactDomModule.default.createPortal ? reactDomModule.default : reactDomModule;
    const h = React.createElement;
    const { useState, useEffect, useRef, useMemo, useCallback } = React;

    const SLOT = "conversation.session.header.utilities";
    const STYLE_ID = "dsh-message-nav-style";
    const STORAGE_KEY = "dsh-message-nav:v1";
    const LOAD_OLDER_RE = /加载更早|load earlier/i;

    /* ------------------------------------------------------------------ */
    /* small helpers                                                       */
    /* ------------------------------------------------------------------ */

    const EMPTY_ITEMS = [];
    const selectNavigation = (snapshot) => snapshot && snapshot.navigation ? snapshot.navigation.items() : EMPTY_ITEMS;

    function sleep(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function readPrefs() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return { hidden: parsed.hidden === true, pinned: parsed.pinned === true };
      } catch {
        return { hidden: false, pinned: false };
      }
    }

    function writePrefs(prefs) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      } catch {
        /* localStorage unavailable */
      }
    }

    function normalizeOutline(outline) {
      if (!Array.isArray(outline)) return [];
      const out = [];
      for (const entry of outline) {
        if (!entry || typeof entry !== "object") continue;
        const turn = entry.turn;
        if (!Number.isInteger(turn) || turn < 0) continue;
        out.push({
          turn,
          seq: Number.isInteger(entry.seq) ? entry.seq : null,
          prompt: typeof entry.prompt === "string" ? entry.prompt : "",
          response: typeof entry.response === "string" ? entry.response : "",
        });
      }
      return out;
    }

    /** Merge the loaded-window navigation items with the whole-log outline. */
    function mergeTurnItems(loaded, outline) {
      const map = new Map();
      for (const entry of normalizeOutline(outline)) {
        map.set(entry.turn, { ...entry, anchorKey: null, loaded: false });
      }
      for (const item of Array.isArray(loaded) ? loaded : EMPTY_ITEMS) {
        if (!item || !Number.isInteger(item.turn)) continue;
        const prev = map.get(item.turn);
        map.set(item.turn, {
          turn: item.turn,
          seq: prev ? prev.seq : null,
          prompt: typeof item.prompt === "string" && item.prompt ? item.prompt : (prev ? prev.prompt : ""),
          response: typeof item.response === "string" && item.response ? item.response : (prev ? prev.response : ""),
          anchorKey: typeof item.anchorKey === "string" ? item.anchorKey : null,
          loaded: true,
        });
      }
      return [...map.values()].sort((left, right) => left.turn - right.turn);
    }

    function singleLine(text) {
      return String(text || "").replace(/\s+/g, " ").trim();
    }

    function scrollerEl() {
      return document.querySelector("[data-conversation-scroll]")
        || document.scrollingElement
        || document.documentElement;
    }

    function flowEl() {
      return document.querySelector("[data-chat-flow]");
    }

    function cssEscape(value) {
      if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
      return String(value).replace(/["\\]/g, "\\$&");
    }

    function findAnchorEl(anchorKey) {
      if (!anchorKey) return null;
      const root = flowEl() || document;
      try {
        const el = root.querySelector('[data-chat-anchor-key="' + cssEscape(anchorKey) + '"]');
        if (el) return el;
      } catch {
        /* invalid selector */
      }
      try {
        return root.querySelector('[data-chat-node-key="' + cssEscape(anchorKey) + '"]');
      } catch {
        return null;
      }
    }

    /** Locate the DOM row for one Turn; prefer the user bubble. */
    function findTurnEl(turn, anchorKey) {
      const anchored = findAnchorEl(anchorKey);
      if (anchored) return anchored;
      const root = flowEl() || document;
      let rows = [];
      try {
        rows = root.querySelectorAll('[data-chat-turn="' + Number(turn) + '"]');
      } catch {
        rows = [];
      }
      if (!rows.length) return null;
      for (const row of rows) {
        if (row.getAttribute("data-chat-flow-kind") === "user") return row;
      }
      return rows[0];
    }

    function findLoadOlderButton() {
      const root = flowEl() || document;
      let buttons = [];
      try {
        buttons = root.querySelectorAll("button");
      } catch {
        buttons = [];
      }
      for (const button of buttons) {
        const text = (button.textContent || "").trim();
        if (LOAD_OLDER_RE.test(text)) return button;
      }
      return null;
    }

    function scrollToTurnEl(el) {
      if (!el) return false;
      const scroller = el.closest("[data-conversation-scroll]") || scrollerEl();
      const reduce = typeof window.matchMedia === "function"
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const behavior = reduce ? "auto" : "smooth";
      if (scroller && typeof scroller.scrollTo === "function") {
        const sr = scroller.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        const top = Math.max(0, scroller.scrollTop + (er.top - sr.top) - Math.max(20, sr.height * 0.16));
        try {
          scroller.scrollTo({ top, behavior });
        } catch {
          scroller.scrollTop = top;
        }
      } else if (typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ block: "center", behavior });
      }
      try {
        el.setAttribute("data-dsh-mn-flash", "1");
        setTimeout(() => {
          try { el.removeAttribute("data-dsh-mn-flash"); } catch { /* ignore */ }
        }, 900);
      } catch {
        /* ignore */
      }
      return true;
    }

    /* ------------------------------------------------------------------ */
    /* hooks                                                               */
    /* ------------------------------------------------------------------ */

    /** Track the left rail anchor: hug the transcript column's left gutter. */
    function useGeometry(active) {
      const [geo, setGeo] = useState(null);
      useEffect(() => {
        if (!active) {
          setGeo(null);
          return undefined;
        }
        let raf = 0;
        let disposed = false;
        const measure = () => {
          raf = 0;
          if (disposed) return;
          const flow = flowEl();
          const scroller = scrollerEl();
          if (!flow || !scroller) {
            setGeo((prev) => (prev === null ? prev : null));
            return;
          }
          const fr = flow.getBoundingClientRect();
          const sr = scroller.getBoundingClientRect();
          if (fr.width < 50 || sr.height < 120) {
            setGeo((prev) => (prev === null ? prev : null));
            return;
          }
          const left = Math.max(8, Math.round(fr.left - 26));
          const centerY = Math.round(sr.top + Math.min(sr.height, window.innerHeight - sr.top) * 0.46);
          const maxHeight = Math.max(180, Math.min(580, Math.round(sr.height - 150)));
          setGeo((prev) => (prev && prev.left === left && prev.top === centerY && prev.maxHeight === maxHeight
            ? prev
            : { left, top: centerY, maxHeight }));
        };
        const schedule = () => {
          if (!raf) raf = window.requestAnimationFrame(measure);
        };
        measure();
        const observer = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
        const flow = flowEl();
        const scroller = scrollerEl();
        if (observer) {
          if (flow) observer.observe(flow);
          if (scroller && scroller !== flow && typeof scroller.getBoundingClientRect === "function") {
            observer.observe(scroller);
          }
        }
        window.addEventListener("resize", schedule);
        const interval = window.setInterval(schedule, 1500);
        return () => {
          disposed = true;
          if (raf) window.cancelAnimationFrame(raf);
          if (observer) observer.disconnect();
          window.removeEventListener("resize", schedule);
          window.clearInterval(interval);
        };
      }, [active]);
      return geo;
    }

    /** Scroll-spy over the transcript: which loaded Turn sits at the reading line. */
    function useActiveTurn(loadedItems) {
      const [activeTurn, setActiveTurn] = useState(null);
      useEffect(() => {
        let raf = 0;
        const compute = () => {
          raf = 0;
          if (!loadedItems.length) {
            setActiveTurn((prev) => (prev === null ? prev : null));
            return;
          }
          const scroller = scrollerEl();
          const sr = scroller.getBoundingClientRect();
          const line = sr.top + sr.height * 0.35;
          let active = null;
          for (const item of loadedItems) {
            const el = findTurnEl(item.turn, item.anchorKey);
            if (!el) continue;
            const r = el.getBoundingClientRect();
            if (r.top <= line) active = item.turn;
            else if (active === null) {
              active = item.turn;
              break;
            }
          }
          if (active === null) active = loadedItems[0].turn;
          setActiveTurn((prev) => (prev === active ? prev : active));
        };
        const schedule = () => {
          if (!raf) raf = window.requestAnimationFrame(compute);
        };
        compute();
        const scroller = scrollerEl();
        scroller.addEventListener("scroll", schedule, { passive: true });
        window.addEventListener("resize", schedule);
        const interval = window.setInterval(schedule, 1200);
        return () => {
          if (raf) window.cancelAnimationFrame(raf);
          scroller.removeEventListener("scroll", schedule);
          window.removeEventListener("resize", schedule);
          window.clearInterval(interval);
        };
      }, [loadedItems]);
      return [activeTurn, setActiveTurn];
    }

    /** Keep the active row/ticks visible inside their own scroller. */
    function keepActiveVisible(container, activeTurn, expanded) {
      if (!container || activeTurn === null) return;
      const selector = expanded ? '[data-turn="' + activeTurn + '"]' : '[data-tick-turn="' + activeTurn + '"]';
      let el = null;
      try {
        el = container.querySelector(selector);
      } catch {
        el = null;
      }
      if (!el) return;
      const top = el.offsetTop;
      const bottom = top + el.offsetHeight;
      if (top < container.scrollTop + 8 || bottom > container.scrollTop + container.clientHeight - 8) {
        container.scrollTop = Math.max(0, top - container.clientHeight / 2 + el.offsetHeight / 2);
      }
    }

    /* ------------------------------------------------------------------ */
    /* styles                                                              */
    /* ------------------------------------------------------------------ */

    function installStyles() {
      if (document.getElementById(STYLE_ID)) return () => {};
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = `
.dsh-mn-header-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#666);cursor:pointer;flex:0 0 auto}
.dsh-mn-header-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));color:var(--dsw-alias-label-primary,#1f1f1f)}
.dsh-mn-header-btn:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#4d6bfe);outline-offset:1px}
.dsh-mn-header-btn.is-on{color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsh-mn-header-btn svg{width:16px;height:16px;display:block}
.dsh-mn{position:fixed;z-index:45;transform:translateY(-50%);display:flex;align-items:stretch;box-sizing:border-box;font-family:inherit;color:var(--dsw-alias-label-primary,#1f1f1f);pointer-events:auto}
.dsh-mn.is-expanded{width:340px;max-width:min(340px,calc(100vw - 24px))}
.dsh-mn-rail{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:5px;width:18px;flex:0 0 18px;max-height:inherit;overflow-y:auto;overflow-x:hidden;padding:8px 0;box-sizing:border-box;scrollbar-width:none;cursor:default}
.dsh-mn-rail::-webkit-scrollbar{display:none}
.dsh-mn-tick{display:block;width:6px;height:6px;flex:0 0 auto;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-label-tertiary,#999) 60%,transparent);opacity:.55}
.dsh-mn-tick.is-active{width:10px;height:10px;background:var(--dsw-alias-brand-primary,#4d6bfe);opacity:1;box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 22%,transparent)}
.dsh-mn.is-expanded .dsh-mn-rail{padding-top:10px}
.dsh-mn-panel{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;margin-left:2px;max-height:inherit;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));border-radius:var(--dsw-radius-lg,12px);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#fff)) 94%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);box-shadow:var(--dsw-elevation-panel,0 10px 30px rgba(0,0,0,.22));overflow:hidden}
.dsh-mn-head{display:flex;align-items:center;gap:8px;padding:8px 8px 6px 12px;flex:0 0 auto}
.dsh-mn-title{font-size:12px;font-weight:600;letter-spacing:.02em;white-space:nowrap}
.dsh-mn-count{font-size:11px;color:var(--dsw-alias-label-tertiary,#888);margin-right:auto;white-space:nowrap}
.dsh-mn-pin{border:0;background:transparent;color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:11px;line-height:1;padding:5px 8px;border-radius:6px;cursor:pointer;white-space:nowrap}
.dsh-mn-pin:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12))}
.dsh-mn-pin:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#4d6bfe);outline-offset:1px}
.dsh-mn-pin.is-on{color:var(--dsw-alias-brand-primary,#4d6bfe);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 12%,transparent)}
.dsh-mn-loading{padding:0 12px 6px;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-secondary,#666);flex:0 0 auto}
.dsh-mn-list{display:flex;flex-direction:column;gap:1px;overflow-y:auto;overscroll-behavior:contain;padding:2px 6px 8px;scrollbar-width:thin}
.dsh-mn-item{position:relative;display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;border:0;background:transparent;color:inherit;text-align:left;font:inherit;font-size:12.5px;line-height:1.45;padding:7px 8px;border-radius:8px;cursor:pointer}
.dsh-mn-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12))}
.dsh-mn-item:focus-visible{outline:2px solid var(--dsw-focus-ring-color,#4d6bfe);outline-offset:-2px}
.dsh-mn-item.is-active{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 12%,transparent);font-weight:600}
.dsh-mn-item.is-active::before{content:"";position:absolute;left:2px;top:8px;bottom:8px;width:2.5px;border-radius:2px;background:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsh-mn-idx{flex:0 0 18px;width:18px;text-align:right;font-size:10px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#999)}
.dsh-mn-text{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-mn-item.is-loading .dsh-mn-text{opacity:.55}
.dsh-mn-dot{flex:0 0 5px;width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#999);opacity:.5}
[data-dsh-mn-flash]{animation:dsh-mn-flash 1.1s ease-out 1}
@keyframes dsh-mn-flash{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 42%,transparent)}100%{box-shadow:0 0 0 12px transparent}}
`;
      document.head.appendChild(style);
      return () => {
        try { style.remove(); } catch { /* ignore */ }
      };
    }

    /* ------------------------------------------------------------------ */
    /* components                                                          */
    /* ------------------------------------------------------------------ */

    function ListIcon() {
      return h("svg", {
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.4,
        strokeLinecap: "round",
        "aria-hidden": "true",
      }, [
        h("path", { key: "l1", d: "M2.5 4h11" }),
        h("path", { key: "l2", d: "M2.5 8h11" }),
        h("path", { key: "l3", d: "M2.5 12h7" }),
      ]);
    }

    function MessageNavSession(props) {
      const useChat = props.useChat;
      const useProjection = props.useProjection;

      const loaded = typeof useChat === "function" ? useChat(selectNavigation) : EMPTY_ITEMS;
      const outline = typeof useProjection === "function" ? useProjection("turnOutline") : undefined;

      const items = useMemo(() => mergeTurnItems(loaded, outline), [loaded, outline]);
      const loadedItems = useMemo(() => (Array.isArray(loaded) ? loaded : EMPTY_ITEMS), [loaded]);

      const [prefs, setPrefs] = useState(readPrefs);
      const [hovered, setHovered] = useState(false);
      const [loadingTurn, setLoadingTurn] = useState(null);
      const [activeTurn, setActiveTurn] = useActiveTurn(loadedItems);

      const listRef = useRef(null);
      const railRef = useRef(null);
      const loadingRef = useRef(false);

      const visible = !prefs.hidden;
      const geo = useGeometry(visible && items.length > 0);
      const expanded = hovered || prefs.pinned;

      const updatePrefs = useCallback((patch) => {
        setPrefs((prev) => {
          const next = { ...prev, ...patch };
          writePrefs(next);
          return next;
        });
      }, []);

      useEffect(() => {
        keepActiveVisible(expanded ? listRef.current : railRef.current, activeTurn, expanded);
      }, [expanded, activeTurn, items.length]);

      const jumpTo = useCallback(async (item) => {
        if (!item || loadingRef.current) return;
        setActiveTurn(item.turn);
        let el = findTurnEl(item.turn, item.anchorKey);
        if (el) {
          scrollToTurnEl(el);
          return;
        }
        // An unloaded (older) Turn: page history through the built-in load-older button.
        loadingRef.current = true;
        setLoadingTurn(item.turn);
        try {
          const deadline = Date.now() + 30000;
          while (!el && Date.now() < deadline) {
            const button = findLoadOlderButton();
            if (button && !button.disabled) {
              button.click();
              await sleep(320);
            } else {
              await sleep(240);
            }
            el = findTurnEl(item.turn, item.anchorKey);
          }
        } finally {
          loadingRef.current = false;
          setLoadingTurn(null);
        }
        if (el) {
          await sleep(60);
          el = findTurnEl(item.turn, item.anchorKey) || el;
          scrollToTurnEl(el);
        }
      }, [setActiveTurn]);

      const headerButton = h("button", {
        type: "button",
        key: "toggle",
        className: "dsh-mn-header-btn" + (visible ? " is-on" : ""),
        title: visible ? "隐藏左侧上下文预览" : "显示左侧上下文预览",
        "aria-label": visible ? "隐藏左侧上下文预览" : "显示左侧上下文预览",
        "aria-pressed": visible ? "true" : "false",
        onClick: () => updatePrefs({ hidden: !prefs.hidden }),
      }, h(ListIcon));

      let panel = null;
      if (visible && geo && items.length > 0) {
        const railTicks = h("div", {
          className: "dsh-mn-rail",
          key: "rail",
          ref: railRef,
          "aria-hidden": expanded ? "true" : undefined,
        }, items.map((item) => h("span", {
          key: item.turn,
          "data-tick-turn": item.turn,
          className: "dsh-mn-tick"
            + (item.turn === activeTurn ? " is-active" : "")
            + (item.turn === loadingTurn ? " is-loading" : ""),
        })));

        const expandedPanel = expanded ? h("div", { className: "dsh-mn-panel", key: "panel" }, [
          h("div", { className: "dsh-mn-head", key: "head" }, [
            h("span", { className: "dsh-mn-title", key: "title" }, "上下文预览"),
            h("span", { className: "dsh-mn-count", key: "count" }, items.length + " 条"),
            h("button", {
              type: "button",
              key: "pin",
              className: "dsh-mn-pin" + (prefs.pinned ? " is-on" : ""),
              title: prefs.pinned ? "取消固定" : "固定展开",
              "aria-pressed": prefs.pinned ? "true" : "false",
              onClick: () => updatePrefs({ pinned: !prefs.pinned }),
            }, prefs.pinned ? "已固定" : "固定"),
          ]),
          loadingTurn !== null
            ? h("div", { className: "dsh-mn-loading", key: "loading" }, "正在加载更早消息…")
            : null,
          h("div", { className: "dsh-mn-list", key: "list", ref: listRef }, items.map((item, index) => {
            const label = singleLine(item.prompt) || ("第 " + (index + 1) + " 轮提问");
            return h("button", {
              type: "button",
              key: item.turn,
              "data-turn": item.turn,
              className: "dsh-mn-item"
                + (item.turn === activeTurn ? " is-active" : "")
                + (item.turn === loadingTurn ? " is-loading" : ""),
              title: label,
              onClick: () => { void jumpTo(item); },
            }, [
              h("span", { className: "dsh-mn-idx", key: "idx" }, String(index + 1).padStart(2, "0")),
              h("span", { className: "dsh-mn-text", key: "text" }, label),
              item.loaded ? null : h("span", { className: "dsh-mn-dot", key: "dot", title: "更早历史，点击加载" }),
            ]);
          })),
        ]) : null;

        const root = h("div", {
          className: "dsh-mn" + (expanded ? " is-expanded" : "") + (prefs.pinned ? " is-pinned" : ""),
          style: { left: geo.left + "px", top: geo.top + "px", maxHeight: geo.maxHeight + "px" },
          onPointerEnter: () => setHovered(true),
          onPointerLeave: () => setHovered(false),
        }, expanded ? [railTicks, expandedPanel] : [railTicks]);

        panel = typeof createPortal === "function"
          ? createPortal(root, document.body, "dsh-mn")
          : root;
      }

      return h(React.Fragment, null, headerButton, panel);
    }

    /* ------------------------------------------------------------------ */
    /* client plugin entry                                                 */
    /* ------------------------------------------------------------------ */

    /** Cordis client services this plugin needs. */
    const inject = ["slots"];

    /**
     * Register the message-nav header entry; the floating rail/panel is ported
     * from that session-scoped component so it always sees the current session.
     */
    function apply(ctx) {
      ctx.effect(() => installStyles(), "dsh-message-nav: styles");
      if (!ctx.slots || typeof ctx.slots.inject !== "function") return;
      ctx.effect(() => ctx.slots.inject(SLOT, () => ctx.slots.register({
        name: SLOT,
        id: "dsh-message-nav",
        order: 40,
      }, MessageNavSession)), "dsh-message-nav: header entry");
    }

    exports.apply = apply;
    exports.inject = inject;
    exports._internals = { mergeTurnItems, normalizeOutline, singleLine };
    return module.exports;
  },
});
