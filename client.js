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
    const { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } = React;
    const useLayout = typeof useLayoutEffect === "function" ? useLayoutEffect : useEffect;

    const SLOT = "conversation.session.header.utilities";
    const STYLE_ID = "dsh-message-nav-style";
    const LOAD_OLDER_RE = /加载更早|load earlier/i;
    const RAIL_WIDTH = 44;
    const PANEL_MAX_WIDTH = 300;
    const DETAIL_MAX_WIDTH = 440;
    const MAX_MARKERS = 20;
    const RAIL_CHROME = 30;
    const EMPTY_ITEMS = [];

    /** 从正文容器上读取实际生效的主题变量（美化插件可能覆盖在容器而非 body 上）。 */
    const THEME_VARS = [
      "--dsw-alias-bg-base",
      "--dsw-alias-bg-layer-1",
      "--dsw-alias-bg-layer-2",
      "--dsw-alias-border-l1",
      "--dsw-alias-border-l2",
      "--dsw-alias-border-l3",
      "--dsw-alias-label-primary",
      "--dsw-alias-label-secondary",
      "--dsw-alias-label-tertiary",
      "--dsw-alias-label-caption",
      "--dsw-alias-brand-primary",
      "--dsw-alias-interactive-bg-hover",
      "--dsw-focus-ring-color",
      "--dsw-radius-lg",
      "--dsw-elevation-panel",
      "--dsw-alias-tooltip-bg",
      "--dsw-font-family",
    ];

    function resolvedColorLuminance(value) {
      if (!value) return null;
      try {
        const probe = document.createElement("span");
        probe.style.color = value;
        probe.style.display = "none";
        document.body.appendChild(probe);
        const rgb = window.getComputedStyle(probe).color;
        probe.remove();
        const m = rgb && rgb.match(/rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/);
        if (!m) return null;
        return (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
      } catch {
        return null;
      }
    }

    const selectNavigation = (snapshot) => (snapshot && snapshot.navigation ? snapshot.navigation.items() : EMPTY_ITEMS);

    function sleep(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function nextFrame() {
      return new Promise((resolve) => {
        if (typeof window.requestAnimationFrame === "function") {
          window.requestAnimationFrame(() => resolve());
        } else {
          setTimeout(resolve, 16);
        }
      });
    }

    function clamp(value, min, max) {
      if (max < min) return min;
      return Math.max(min, Math.min(max, value));
    }

    async function waitUntil(check, timeout) {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        try {
          if (check()) return true;
        } catch {
          /* keep polling */
        }
        await sleep(120);
      }
      return false;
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

    function promptPreview(text, limit) {
      const line = singleLine(text);
      if (limit && line.length > limit) return line.slice(0, limit - 1) + "…";
      return line;
    }

    function multilineText(text, limit) {
      let value = String(text || "").replace(/\r\n?/g, "\n");
      value = value
        .split("\n")
        .map((line) => line.replace(/[ \t]+$/g, ""))
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (limit && value.length > limit) return value.slice(0, limit - 1) + "…";
      return value;
    }

    function cssEscape(value) {
      if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
      return String(value).replace(/["\\]/g, "\\$&");
    }

    /* ------------------------------------------------------------------ */
    /* DOM geometry                                                        */
    /* ------------------------------------------------------------------ */

    function intersectArea(rect, viewportW, viewportH) {
      const w = Math.max(0, Math.min(rect.right, viewportW) - Math.max(rect.left, 0));
      const h = Math.max(0, Math.min(rect.bottom, viewportH) - Math.max(rect.top, 0));
      return w * h;
    }

    function flowElements() {
      try {
        return Array.from(document.querySelectorAll("[data-chat-flow]"));
      } catch {
        return [];
      }
    }

    /** The main visible transcript column (largest on-screen area). */
    function activeFlowEl() {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      let best = null;
      let bestArea = 0;
      for (const el of flowElements()) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 50 || rect.height < 40) continue;
        const area = intersectArea(rect, vw, vh);
        if (area > bestArea) {
          best = el;
          bestArea = area;
        }
      }
      if (best) return best;
      return flowElements().find((el) => el.getBoundingClientRect().width >= 50) || null;
    }

    /** The scrolling transcript container that owns `flow` (`.V4vHZW_scroll`). */
    function scrollerOf(flow) {
      let node = flow ? flow.parentElement : null;
      while (node && node !== document.documentElement && node !== document.body) {
        try {
          const oy = window.getComputedStyle(node).overflowY;
          if (oy === "auto" || oy === "scroll" || oy === "overlay") return node;
        } catch {
          /* ignore */
        }
        node = node.parentElement;
      }
      if (flow && typeof flow.closest === "function") {
        const outer = flow.closest("[data-conversation-scroll]");
        if (outer) return outer;
      }
      return document.scrollingElement || document.documentElement;
    }

    /** Nearest ancestor of `el` that actually scrolls vertically. */
    function nearestScroller(el) {
      let node = el ? el.parentElement : null;
      while (node && node !== document.documentElement && node !== document.body) {
        try {
          const oy = window.getComputedStyle(node).overflowY;
          if ((oy === "auto" || oy === "scroll" || oy === "overlay") && node.scrollHeight > node.clientHeight + 1) {
            return node;
          }
        } catch {
          /* ignore */
        }
        node = node.parentElement;
      }
      return null;
    }

    function findAnchorEl(flow, anchorKey) {
      if (!anchorKey) return null;
      const root = flow || activeFlowEl() || document;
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

    /** Locate the DOM row for one Turn; prefer the anchored user bubble. */
    function findTurnEl(turn, anchorKey) {
      const flow = activeFlowEl();
      const anchored = findAnchorEl(flow, anchorKey);
      if (anchored) return anchored;
      const root = flow || document;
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
      const flow = activeFlowEl() || document;
      let buttons = [];
      try {
        buttons = flow.querySelectorAll("button");
      } catch {
        buttons = [];
      }
      for (const button of buttons) {
        const text = (button.textContent || "").trim();
        if (LOAD_OLDER_RE.test(text)) return button;
      }
      try {
        const all = document.querySelectorAll("button");
        for (const button of all) {
          const text = (button.textContent || "").trim();
          if (text.length <= 16 && LOAD_OLDER_RE.test(text)) return button;
        }
      } catch {
        /* ignore */
      }
      return null;
    }

    function flashElement(el) {
      try {
        el.setAttribute("data-dsh-mn-flash", "1");
        setTimeout(() => {
          try {
            el.removeAttribute("data-dsh-mn-flash");
          } catch {
            /* ignore */
          }
        }, 900);
      } catch {
        /* ignore */
      }
    }

    /** Full user prompt of a Turn, straight from the rendered transcript (DSH previews are clipped). */
    function domUserText(turn, anchorKey) {
      const flow = activeFlowEl();
      if (!flow) return "";
      let el = findAnchorEl(flow, anchorKey);
      if (!el) {
        try {
          el = flow.querySelector('[data-chat-turn="' + Number(turn) + '"][data-chat-flow-kind="user"]');
        } catch {
          el = null;
        }
      }
      if (!el) return "";
      try {
        return String(el.innerText || el.textContent || "").trim();
      } catch {
        return "";
      }
    }

    const NOISE_SELECTOR = '[data-variant="think"], [data-step-process-body], [data-turn-trigger], [data-chat-flow-kind="tool-call"]';

    /** Full prompt + answer of a Turn from the transcript DOM; null when the Turn is not loaded/mounted. */
    function domTurnTexts(turn, anchorKey) {
      const flow = activeFlowEl();
      if (!flow) return null;
      const prompt = domUserText(turn, anchorKey);
      const parts = [];
      let steps = [];
      try {
        steps = flow.querySelectorAll('[data-chat-turn="' + Number(turn) + '"][data-chat-flow-kind="assistant-step"]');
      } catch {
        steps = [];
      }
      for (const step of steps) {
        let plain = "";
        try {
          plain = String(step.innerText || "").trim();
        } catch {
          plain = "";
        }
        if (!plain) continue; // collapsed reasoning / empty step
        if (step.querySelector(NOISE_SELECTOR)) {
          try {
            const clone = step.cloneNode(true);
            for (const noise of clone.querySelectorAll(NOISE_SELECTOR)) noise.remove();
            plain = String(clone.textContent || "").trim();
          } catch {
            /* keep plain */
          }
        }
        if (plain) parts.push(plain);
      }
      if (!prompt && !parts.length) return null;
      return { prompt, response: parts.join("\n\n") };
    }

    /** Fallback jump: scroll the transcript container to the turn element. */
    function scrollToTurnEl(el) {
      if (!el) return false;
      const scroller = nearestScroller(el) || scrollerOf(activeFlowEl());
      const reduce = typeof window.matchMedia === "function"
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const behavior = reduce ? "auto" : "smooth";
      if (scroller && typeof scroller.scrollTo === "function") {
        const sr = scroller.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        const top = Math.max(0, scroller.scrollTop + (er.top - sr.top) - Math.max(24, sr.height * 0.18));
        try {
          scroller.scrollTo({ top, behavior });
        } catch {
          scroller.scrollTop = top;
        }
      } else if (scroller) {
        const sr = scroller.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        scroller.scrollTop = Math.max(0, scroller.scrollTop + (er.top - sr.top) - Math.max(24, sr.height * 0.18));
      } else if (typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ block: "center", behavior });
      }
      flashElement(el);
      return true;
    }

    /* ------------------------------------------------------------------ */
    /* DSH's own TurnNavigator: hidden via CSS but still mounted           */
    /* ------------------------------------------------------------------ */

    /** The shipped `<nav>` that hosts the turn rail (hidden, kept alive for navigation). */
    function nativeNav() {
      try {
        const navs = document.querySelectorAll("nav");
        for (const nav of navs) {
          if (nav.querySelector("button[data-index]")) return nav;
        }
      } catch {
        /* ignore */
      }
      return null;
    }

    function markTurnNumber(button) {
      if (!button) return null;
      const label = button.getAttribute("aria-label") || "";
      const match = label.match(/(\d+)(?!.*\d)/);
      return match ? Number(match[1]) : null;
    }

    /** Active Turn as tracked by DSH's reading logic (`aria-current` on its rail). */
    function nativeActiveTurn() {
      const nav = nativeNav();
      if (!nav) return null;
      const current = nav.querySelector('button[data-index][aria-current="true"]');
      return current ? markTurnNumber(current) : null;
    }

    /**
     * Navigate through DSH's own rail button for `turn` (handles loading an
     * unloaded Turn and re-measuring the virtualized transcript for us).
     * The rail is virtualized, so scroll it until the wanted mark is rendered.
     */
    async function clickNativeMark(orderIndex, turn) {
      const nav = nativeNav();
      if (!nav) return false;
      const scroller = nav.firstElementChild;
      const pick = () => {
        const marks = Array.from(nav.querySelectorAll("button[data-index]"));
        for (const mark of marks) {
          if (markTurnNumber(mark) === turn) return mark;
        }
        if (typeof orderIndex === "number" && orderIndex >= 0) {
          const byIndex = marks.find((mark) => mark.getAttribute("data-index") === String(orderIndex));
          if (byIndex && markTurnNumber(byIndex) === null) return byIndex;
        }
        return null;
      };
      let mark = pick();
      if (!mark && scroller && typeof scroller.scrollTop === "number") {
        // Calibrate rail index from whatever mark is currently rendered.
        let delta = 0;
        const rendered = Array.from(nav.querySelectorAll("button[data-index]"));
        for (const candidate of rendered) {
          const value = markTurnNumber(candidate);
          const index = Number(candidate.getAttribute("data-index"));
          if (value !== null && Number.isFinite(index)) {
            delta = index - value;
            break;
          }
        }
        const targetIndex = Math.max(0, turn + delta);
        const view = scroller.clientHeight || 0;
        const deadline = Date.now() + 800;
        while (!mark && Date.now() < deadline) {
          scroller.scrollTop = Math.max(0, targetIndex * 10 - Math.max(0, view / 2 - 5));
          await nextFrame();
          mark = pick();
          if (!mark) await sleep(50);
        }
      }
      if (!mark) return false;
      try {
        mark.click();
        return true;
      } catch {
        return false;
      }
    }

    /* ------------------------------------------------------------------ */
    /* geometry hooks                                                      */
    /* ------------------------------------------------------------------ */

    function measureNav(count) {
      const flow = activeFlowEl();
      if (!flow) return null;
      const scroller = scrollerOf(flow);
      const fr = flow.getBoundingClientRect();
      const sr = scroller.getBoundingClientRect();
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const bounds = {
        left: Math.round(Math.max(0, sr.left)),
        right: Math.round(Math.min(vw, sr.right)),
        top: Math.round(Math.max(0, sr.top)),
        bottom: Math.round(Math.min(vh, sr.bottom)),
      };
      bounds.width = bounds.right - bounds.left;
      bounds.height = bounds.bottom - bounds.top;
      if (bounds.height < 140 || bounds.width < 320 || fr.width < 200) return null;
      const markerCount = Math.max(1, Math.min(MAX_MARKERS, count));
      const desired = Math.max(32, markerCount * 32 + RAIL_CHROME);
      const height = Math.round(Math.min(desired, bounds.height));
      const markerHeight = Math.max(1, Math.min(32, (height - RAIL_CHROME) / Math.max(1, markerCount)));
      // Hug the conversation pane's left edge, right beside the sidebar.
      const left = Math.round(bounds.left + 8);
      const top = Math.round(bounds.top + (bounds.height - height) / 2);
      return { left, top, height, markerHeight, bounds };
    }

    function sameGeo(a, b) {
      if (a === b) return true;
      if (!a || !b) return false;
      return a.left === b.left && a.top === b.top && a.height === b.height
        && a.markerHeight === b.markerHeight
        && a.bounds.top === b.bounds.top && a.bounds.bottom === b.bounds.bottom
        && a.bounds.left === b.bounds.left && a.bounds.right === b.bounds.right;
    }

    function useNavGeometry(active, count) {
      const [geo, setGeo] = useState(null);
      useEffect(() => {
        if (!active) {
          setGeo((prev) => (prev === null ? prev : null));
          return undefined;
        }
        let raf = 0;
        let disposed = false;
        const measure = () => {
          raf = 0;
          if (disposed) return;
          const next = measureNav(count);
          setGeo((prev) => (sameGeo(prev, next) ? prev : next));
        };
        const schedule = () => {
          if (!raf) raf = window.requestAnimationFrame(measure);
        };
        measure();
        const observer = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
        if (observer) {
          const flow = activeFlowEl();
          if (flow) {
            observer.observe(flow);
            const scroller = scrollerOf(flow);
            if (scroller && typeof scroller.getBoundingClientRect === "function") observer.observe(scroller);
          }
        }
        window.addEventListener("resize", schedule);
        const interval = window.setInterval(schedule, 1200);
        return () => {
          disposed = true;
          if (raf) window.cancelAnimationFrame(raf);
          if (observer) observer.disconnect();
          window.removeEventListener("resize", schedule);
          window.clearInterval(interval);
        };
      }, [active, count]);
      return geo;
    }

    function scrollSpyTurn(items) {
      const flow = activeFlowEl();
      if (!flow || !items.length) return null;
      const scroller = scrollerOf(flow);
      const sr = scroller.getBoundingClientRect();
      const line = sr.top + sr.height * 0.35;
      let active = null;
      for (const item of items) {
        if (!item.loaded) continue;
        const el = findTurnEl(item.turn, item.anchorKey);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= line) active = item.turn;
        else if (active === null) {
          active = item.turn;
          break;
        }
      }
      if (active === null) {
        const first = items.find((item) => item.loaded);
        active = first ? first.turn : items[0].turn;
      }
      return active;
    }

    /** Which Turn is being read: DSH's own rail state when available, else scroll-spy. */
    function useActiveTurn(items) {
      const [active, setActive] = useState(null);
      const itemsRef = useRef(items);
      itemsRef.current = items;
      const count = items.length;
      useEffect(() => {
        let raf = 0;
        const compute = () => {
          raf = 0;
          const list = itemsRef.current;
          if (!list.length) {
            setActive((prev) => (prev === null ? prev : null));
            return;
          }
          let next = nativeActiveTurn();
          if (next === null) next = scrollSpyTurn(list);
          if (next === null) next = list[0].turn;
          setActive((prev) => (prev === next ? prev : next));
        };
        const schedule = () => {
          if (!raf) raf = window.requestAnimationFrame(compute);
        };
        compute();
        const scroller = scrollerOf(activeFlowEl());
        if (scroller && typeof scroller.addEventListener === "function") {
          scroller.addEventListener("scroll", schedule, { passive: true });
        }
        window.addEventListener("resize", schedule);
        const interval = window.setInterval(schedule, 500);
        return () => {
          if (raf) window.cancelAnimationFrame(raf);
          if (scroller && typeof scroller.removeEventListener === "function") {
            scroller.removeEventListener("scroll", schedule);
          }
          window.removeEventListener("resize", schedule);
          window.clearInterval(interval);
        };
      }, [count]);
      return [active, setActive];
    }

    /* ------------------------------------------------------------------ */
    /* styles                                                              */
    /* ------------------------------------------------------------------ */

    function installStyles() {
      if (document.getElementById(STYLE_ID)) return () => {};
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = `
/* Replace DSH's shipped turn rail: hidden but still mounted so its
   navigation stays usable programmatically. */
nav:has(> div > div > button[data-index]){visibility:hidden!important;pointer-events:none!important}

/* Rail root: an invisible column pinned left of the transcript */
.dsh-mn{position:fixed;z-index:60;pointer-events:none;user-select:none;-webkit-user-select:none;font-family:var(--dsw-font-family,inherit);color:var(--dsw-alias-label-primary,#e8e8ea)}

/* Collapsed: transparent tick column (7px bars, 12px + accent when active) */
.dsh-mn-rail{display:flex;width:44px;height:100%;box-sizing:border-box;flex-direction:column;align-items:center;justify-content:flex-start;gap:0;overflow:hidden;padding:14px 0;border:1px solid transparent;border-radius:12px;background:transparent;box-shadow:none;pointer-events:auto;touch-action:none;cursor:pointer;scrollbar-width:none;transition:none}
.dsh-mn-rail::-webkit-scrollbar{display:none}
.dsh-mn-marker{display:flex;width:42px;height:var(--dsh-mn-marker-height,32px);min-height:var(--dsh-mn-marker-height,32px);box-sizing:border-box;flex:0 0 var(--dsh-mn-marker-height,32px);align-items:center;justify-content:flex-start;padding:0 0 0 6px;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#8a8b92);cursor:pointer;outline:none;transition:none}
.dsh-mn-marker:focus-visible{box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 55%,transparent)}
.dsh-mn-dot{display:block;width:7px;height:2px;border-radius:999px;background:currentColor;opacity:.34;transition:none}
.dsh-mn-marker:hover .dsh-mn-dot{opacity:.62}
.dsh-mn-marker.is-active .dsh-mn-dot{width:12px;height:2px;opacity:1;background:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsh-mn-marker.is-busy .dsh-mn-dot{animation:dsh-mn-busy 1s ease-in-out infinite}
@keyframes dsh-mn-busy{0%,to{opacity:.9}50%{opacity:.25}}

/* Expanded: prompt list opens in place, right of the tick column */
.dsh-mn-list{position:fixed;box-sizing:border-box;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:transparent transparent;padding:8px 0;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.26));border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-tooltip-bg,var(--dsw-alias-bg-layer-1,#1f1f23)) 84%,transparent);color:var(--dsw-alias-label-primary,#e8e8ea);box-shadow:0 12px 34px rgba(20,24,32,.18),inset 0 1px 0 rgba(255,255,255,.38);-webkit-backdrop-filter:blur(16px) saturate(1.24);backdrop-filter:blur(16px) saturate(1.24);pointer-events:auto}
.dsh-mn-list::-webkit-scrollbar{width:6px}
.dsh-mn-list::-webkit-scrollbar-track,.dsh-mn-list::-webkit-scrollbar-thumb{background:transparent;border-radius:6px}
.dsh-mn-list:hover::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l3,rgba(128,128,128,.4))}
.dsh-mn-loading{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:100%;height:28px;margin-bottom:4px;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.18));background:var(--dsw-alias-bg-layer-1,#1f1f23);color:var(--dsw-alias-label-secondary,#9a9aa2);font-size:11px;line-height:28px}
.dsh-mn-row{display:flex;width:100%;height:32px;box-sizing:border-box;align-items:center;justify-content:flex-start;gap:9px;padding:0 12px 0 6px;border:0;border-radius:0;background:transparent;color:var(--dsw-alias-label-secondary,#9a9aa2);font:inherit;font-size:12px;line-height:30px;text-align:right;cursor:pointer}
.dsh-mn-row-text{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:right}
.dsh-mn-row-indicator{position:relative;flex:0 0 20px;width:20px;height:3px}
.dsh-mn-row-indicator::before{content:"";position:absolute;left:0;top:50%;width:7px;height:2px;border-radius:999px;background:currentColor;opacity:.34;transform:translateY(-50%);transition:width .16s ease,opacity .16s ease}
.dsh-mn-row.is-unloaded{opacity:.62}
.dsh-mn-row:hover,.dsh-mn-row.is-preview,.dsh-mn-row:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));color:var(--dsw-alias-label-primary,#e8e8ea)}
.dsh-mn-row[aria-current="true"]{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsh-mn-row[aria-current="true"] .dsh-mn-row-indicator::before{width:12px;height:2px;opacity:1}
.dsh-mn-row:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 55%,transparent);outline-offset:-2px}

/* Detail card: prompt + response preview, opens right of the list */
.dsh-mn-detail{position:fixed;box-sizing:border-box;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:10px 11px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.26));border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-tooltip-bg,var(--dsw-alias-bg-layer-1,#1f1f23)) 84%,transparent);color:var(--dsw-alias-label-primary,#e8e8ea);box-shadow:0 12px 34px rgba(20,24,32,.18),inset 0 1px 0 rgba(255,255,255,.38);-webkit-backdrop-filter:blur(16px) saturate(1.24);backdrop-filter:blur(16px) saturate(1.24);pointer-events:auto;user-select:text;-webkit-user-select:text;z-index:1}
.dsh-mn-role{display:table;margin-bottom:4px;padding:1px 5px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.26));border-radius:4px;background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.12));color:var(--dsw-alias-label-secondary,#9a9aa2);font-size:10px;font-weight:600;line-height:1.4;white-space:nowrap}
.dsh-mn-prompt{display:block;word-break:break-word;white-space:pre-wrap;font-size:12px;font-weight:600;line-height:1.55;color:var(--dsw-alias-label-primary,#e8e8ea)}
.dsh-mn-answer{margin-top:8px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.18))}
.dsh-mn-response{display:block;min-width:0;overflow-wrap:anywhere;white-space:pre-wrap;font-size:11px;font-weight:400;line-height:1.55;color:var(--dsw-alias-label-secondary,#9a9aa2)}


/* 深色雾面玻璃：按覆盖层根节点的 is-dark（背景亮度 < 0.5）驱动，兼容美化插件强行换肤 */
.dsh-mn.is-dark .dsh-mn-list,.dsh-mn.is-dark .dsh-mn-detail{background:color-mix(in srgb,var(--dsw-alias-tooltip-bg,var(--dsw-alias-bg-layer-1,#202126)) 82%,transparent);border-color:var(--dsw-alias-border-l2,rgba(255,255,255,.14));box-shadow:0 14px 38px rgba(0,0,0,.42),inset 0 1px 0 rgba(255,255,255,.08)}

/* Jump target flash */
[data-dsh-mn-flash]{animation:dsh-mn-flash 1.1s ease-out 1;border-radius:10px}
@keyframes dsh-mn-flash{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 55%,transparent)}100%{box-shadow:0 0 0 10px transparent}}
@media (prefers-reduced-motion:reduce){.dsh-mn-row-indicator::before{transition:none!important}[data-dsh-mn-flash]{animation:none!important}}
`;
      document.head.appendChild(style);
      return () => {
        try {
          style.remove();
        } catch {
          /* ignore */
        }
      };
    }

    /* ------------------------------------------------------------------ */
    /* components                                                          */
    /* ------------------------------------------------------------------ */

    /** Sample up to `MAX_MARKERS` turn positions evenly across the full list. */
    function markerTurnIndices(count) {
      const size = Math.min(MAX_MARKERS, Math.max(0, count));
      const out = [];
      for (let i = 0; i < size; i += 1) {
        out.push(size === 1 ? 0 : Math.round((i * (count - 1)) / (size - 1)));
      }
      return out;
    }

    function nearestMarkerSlot(itemIndex, slots) {
      let nearest = 0;
      let best = Infinity;
      for (let i = 0; i < slots.length; i += 1) {
        const distance = Math.abs(slots[i] - itemIndex);
        if (distance < best) {
          best = distance;
          nearest = i;
        }
      }
      return nearest;
    }

    function MessageNavSession(props) {
      const useChat = props.useChat;
      const useProjection = props.useProjection;

      const loaded = typeof useChat === "function" ? useChat(selectNavigation) : EMPTY_ITEMS;
      const outline = typeof useProjection === "function" ? useProjection("turnOutline") : undefined;

      const items = useMemo(() => mergeTurnItems(loaded, outline), [loaded, outline]);
      const count = items.length;

      const [activeTurn, setActiveTurn] = useActiveTurn(items);
      const [expanded, setExpanded] = useState(false);
      const [detailTurn, setDetailTurn] = useState(null);
      const [detailPos, setDetailPos] = useState(null);
      const [listTop, setListTop] = useState(null);
      const [loadingTurn, setLoadingTurn] = useState(null);

      const expandedRef = useRef(false);
      expandedRef.current = expanded;
      const rootRef = useRef(null);
      const listRef = useRef(null);
      const detailRef = useRef(null);
      const timerRef = useRef(0);
      const idleRef = useRef(null);
      const suppressRef = useRef(0);
      const loadingRef = useRef(false);
      const centeredRef = useRef(false);

      const geo = useNavGeometry(count > 0, count);

      // 主题适配：美化插件（eva-skins 等）常把 --dsw-alias-* 覆盖在会话容器上，
      // 覆盖层挂在 body 下拿不到；这里直接从正文容器读值写到覆盖层根节点，
      // 并按背景亮度决定用亮色还是暗色的雾面玻璃投影。
      useEffect(() => {
        if (count === 0) return undefined;
        let raf = 0;
        const apply = () => {
          raf = 0;
          const root = rootRef.current;
          const flow = activeFlowEl();
          if (!root || !flow) return;
          let cs = null;
          try {
            cs = window.getComputedStyle(flow);
          } catch {
            return;
          }
          for (const name of THEME_VARS) {
            let value = "";
            try {
              value = String(cs.getPropertyValue(name) || "").trim();
            } catch {
              value = "";
            }
            if (!value) {
              // 容器上没定义时回退到 html（美化插件有时写在 documentElement 上）
              try {
                value = String(window.getComputedStyle(document.documentElement).getPropertyValue(name) || "").trim();
              } catch {
                value = "";
              }
            }
            if (value) root.style.setProperty(name, value);
          }
          let luminance = resolvedColorLuminance(cs.getPropertyValue("--dsw-alias-bg-layer-1").trim());
          if (luminance === null) {
            luminance = resolvedColorLuminance(root.style.getPropertyValue("--dsw-alias-bg-layer-1"));
          }
          if (luminance !== null) root.classList.toggle("is-dark", luminance < 0.5);
        };
        const schedule = () => {
          if (!raf) raf = window.requestAnimationFrame(apply);
        };
        apply();
        // 美化插件改主题的三条路径都盯住：html/body 属性与内联样式、head 里的 <style> 注入/修改
        const observer = typeof MutationObserver === "function" ? new MutationObserver(schedule) : null;
        if (observer) {
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "data-ds-theme-source", "data-ds-dark-theme", "class"] });
          if (document.body) observer.observe(document.body, { attributes: true, attributeFilter: ["style", "data-ds-dark-theme", "class"] });
          observer.observe(document.head, { childList: true, subtree: true, characterData: true });
        }
        const interval = window.setInterval(schedule, 2000);
        return () => {
          if (raf) window.cancelAnimationFrame(raf);
          if (observer) observer.disconnect();
          window.clearInterval(interval);
        };
      }, [count > 0]);

      const closePanel = useCallback(() => {
        if (timerRef.current) {
          window.clearTimeout(timerRef.current);
          timerRef.current = 0;
        }
        idleRef.current = null;
        setExpanded(false);
        setDetailTurn(null);
        setDetailPos(null);
      }, []);

      const scheduleCollapse = useCallback(() => {
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          timerRef.current = 0;
          idleRef.current = null;
          setExpanded(false);
          setDetailTurn(null);
        }, 120);
      }, []);

      useEffect(() => {
        if (expanded) {
          centeredRef.current = false;
        } else {
          idleRef.current = null;
        }
      }, [expanded]);

      useEffect(() => () => {
        if (timerRef.current) window.clearTimeout(timerRef.current);
      }, []);

      // Keep the list inside the conversation pane vertically.
      useLayout(() => {
        if (!expanded || !geo || !listRef.current) return;
        const height = listRef.current.getBoundingClientRect().height || 0;
        const min = geo.bounds.top + 8;
        const max = Math.max(min, geo.bounds.bottom - 8 - height);
        const want = Math.round(clamp(geo.top, min, max));
        setListTop((prev) => (prev === want ? prev : want));
      });

      // On open, scroll the active Turn row into the middle of the list.
      useLayout(() => {
        if (!expanded || !listRef.current || centeredRef.current) return;
        const list = listRef.current;
        if (activeTurn === null) return;
        let row = null;
        try {
          row = list.querySelector('.dsh-mn-row[data-turn="' + activeTurn + '"]');
        } catch {
          row = null;
        }
        if (row) {
          list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 2 + row.offsetHeight / 2);
        }
        centeredRef.current = true;
      });

      // Detail card follows the hovered row, clamped into the pane.
      useLayout(() => {
        if (!expanded || detailTurn === null || !geo) {
          setDetailPos((prev) => (prev === null ? prev : null));
          return;
        }
        const list = listRef.current;
        const detail = detailRef.current;
        if (!list || !detail) return;
        let row = null;
        try {
          row = list.querySelector('.dsh-mn-row[data-turn="' + detailTurn + '"]');
        } catch {
          row = null;
        }
        if (!row) {
          setDetailPos((prev) => (prev === null ? prev : null));
          return;
        }
        const b = geo.bounds;
        const margin = 8;
        const gap = 8;
        const left = geo.left + listWidthOf(geo) + gap;
        const width = Math.round(Math.min(DETAIL_MAX_WIDTH, Math.max(0, b.right - left - margin)));
        if (width < 120) {
          setDetailPos((prev) => (prev === null ? prev : null));
          return;
        }
        const maxHeight = Math.round(b.height - margin * 2);
        const measured = Math.min(detail.getBoundingClientRect().height || 0, maxHeight);
        const rowRect = row.getBoundingClientRect();
        const minTop = b.top + margin;
        const wantTop = Math.round(Math.max(minTop, Math.min(rowRect.top, Math.max(minTop, b.bottom - margin - measured))));
        setDetailPos((prev) => (
          prev && prev.left === left && prev.top === wantTop && prev.width === width && prev.maxHeight === maxHeight
            ? prev
            : { left, top: wantTop, width, maxHeight }
        ));
      });

      const jumpTo = useCallback(async (item, index) => {
        if (!item || loadingRef.current) return;
        loadingRef.current = true;
        suppressRef.current = Date.now() + 380;
        closePanel();
        setActiveTurn(item.turn);
        const needsLoad = item.loaded === false;
        if (needsLoad) setLoadingTurn(item.turn);
        try {
          // 1) Let DSH navigate (loads older pages, lands on the virtualized row).
          const viaNative = await clickNativeMark(index, item.turn);
          if (viaNative) {
            if (needsLoad) {
              await waitUntil(() => findTurnEl(item.turn, item.anchorKey) || nativeActiveTurn() === item.turn, 20000);
            }
            return;
          }
          // 2) Fallback when the shipped rail is absent: page history ourselves.
          let el = findTurnEl(item.turn, item.anchorKey);
          if (!el) {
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
            if (el) {
              await sleep(60);
              el = findTurnEl(item.turn, item.anchorKey) || el;
            }
          }
          if (el) scrollToTurnEl(el);
        } finally {
          loadingRef.current = false;
          setLoadingTurn(null);
        }
      }, [closePanel, setActiveTurn]);

      const handlePointerOver = useCallback((event) => {
        if (timerRef.current) {
          window.clearTimeout(timerRef.current);
          timerRef.current = 0;
        }
        if (!expandedRef.current) {
          if (Date.now() < suppressRef.current) return;
          idleRef.current = { x: event.clientX || 0, y: event.clientY || 0 };
          setExpanded(true);
          return;
        }
        const target = event.target;
        if (!target || typeof target.closest !== "function") return;
        const row = target.closest(".dsh-mn-row");
        if (!row) return;
        if (idleRef.current) {
          const dx = Math.abs((event.clientX || 0) - idleRef.current.x);
          const dy = Math.abs((event.clientY || 0) - idleRef.current.y);
          if (dx + dy < 4) return;
          idleRef.current = null;
        }
        const turn = Number(row.getAttribute("data-turn"));
        if (Number.isFinite(turn)) setDetailTurn((prev) => (prev === turn ? prev : turn));
      }, []);

      const handlePointerMove = useCallback((event) => {
        if (timerRef.current) {
          window.clearTimeout(timerRef.current);
          timerRef.current = 0;
        }
        if (!idleRef.current) return;
        const dx = Math.abs((event.clientX || 0) - idleRef.current.x);
        const dy = Math.abs((event.clientY || 0) - idleRef.current.y);
        if (dx + dy >= 4) idleRef.current = null;
      }, []);

      const handlePointerOut = useCallback((event) => {
        const next = event.relatedTarget;
        if (next && rootRef.current && rootRef.current.contains(next)) return;
        scheduleCollapse();
      }, [scheduleCollapse]);

      const handleKeyDown = useCallback((event) => {
        if (event.key === "Escape" && expandedRef.current) {
          try {
            event.stopPropagation();
          } catch {
            /* ignore */
          }
          closePanel();
        }
      }, [closePanel]);

      let overlay = null;
      if (geo && count > 0) {
        const bounds = geo.bounds;
        const listWidth = listWidthOf(geo);
        const listMaxHeight = Math.round(bounds.height - 16);
        const activeIndex = activeTurn === null ? -1 : items.findIndex((item) => item.turn === activeTurn);
        const slots = markerTurnIndices(count);
        const activeSlot = activeIndex >= 0 && slots.length ? nearestMarkerSlot(activeIndex, slots) : -1;
        const loadingIndex = loadingTurn === null ? -1 : items.findIndex((item) => item.turn === loadingTurn);
        const loadingSlot = loadingIndex >= 0 && slots.length ? nearestMarkerSlot(loadingIndex, slots) : -1;

        let railEl = null;
        if (!expanded) {
          const markers = slots.map((itemIndex, slotIndex) => {
            const item = items[itemIndex];
            const active = slotIndex === activeSlot;
            const busy = slotIndex === loadingSlot;
            const label = "定位到第 " + (itemIndex + 1) + " 条用户消息";
            return h("button", {
              type: "button",
              key: item.turn,
              className: "dsh-mn-marker" + (active ? " is-active" : "") + (busy ? " is-busy" : ""),
              "data-turn": item.turn,
              "aria-label": label,
              "aria-current": active ? "true" : undefined,
              "aria-busy": busy ? "true" : undefined,
              title: busy ? "正在加载更早消息…" : (promptPreview(item.prompt, 80) || ("第 " + (itemIndex + 1) + " 轮提问")),
              onClick: () => {
                void jumpTo(item, itemIndex);
              },
            }, h("span", { className: "dsh-mn-dot" }));
          });
          railEl = h("div", {
            className: "dsh-mn-rail",
            key: "rail",
            role: "navigation",
            "aria-label": "会话消息索引",
            style: { height: geo.height + "px" },
          }, markers);
        }

        let listEl = null;
        if (expanded) {
          const rows = [];
          if (loadingTurn !== null) {
            rows.push(h("div", { className: "dsh-mn-loading", key: "loading" }, "正在加载更早消息…"));
          }
          items.forEach((item, index) => {
            const fullPrompt = item.loaded ? domUserText(item.turn, item.anchorKey) : "";
            const label = promptPreview(fullPrompt || item.prompt, 240) || ("第 " + (index + 1) + " 轮");
            const active = item.turn === activeTurn;
            rows.push(h("button", {
              type: "button",
              key: item.turn,
              "data-turn": item.turn,
              "data-index": index,
              className: "dsh-mn-row"
                + (active ? " is-active" : "")
                + (item.loaded ? "" : " is-unloaded")
                + (item.turn === detailTurn ? " is-preview" : ""),
              "aria-current": active ? "true" : undefined,
              title: label,
              onClick: () => {
                void jumpTo(item, index);
              },
            }, [
              h("span", { className: "dsh-mn-row-indicator", key: "indicator", "aria-hidden": "true" }),
              h("span", { className: "dsh-mn-row-text", key: "text" }, label),
            ]));
          });
          listEl = h("div", {
            className: "dsh-mn-list",
            key: "list",
            ref: listRef,
            role: "navigation",
            "aria-label": "用户提示词列表",
            style: {
              left: geo.left + "px",
              top: (listTop === null ? geo.top : listTop) + "px",
              width: listWidth + "px",
              maxHeight: listMaxHeight + "px",
            },
          }, rows);
        }

        let detailEl = null;
        if (expanded && detailTurn !== null) {
          const detailIndex = items.findIndex((item) => item.turn === detailTurn);
          const detailItem = detailIndex >= 0 ? items[detailIndex] : null;
          if (detailItem) {
            const detailLeft = geo.left + listWidth + 8;
            const detailWidth = Math.round(Math.min(DETAIL_MAX_WIDTH, Math.max(0, bounds.right - detailLeft - 8)));
            if (detailWidth >= 120) {
              const domTexts = domTurnTexts(detailItem.turn, detailItem.anchorKey);
              const promptText = multilineText((domTexts && domTexts.prompt) || detailItem.prompt, 6000)
                || ("第 " + (detailIndex + 1) + " 轮提问");
              const responseText = multilineText((domTexts && domTexts.response) || detailItem.response, 20000);
              const pos = detailPos && detailPos.left === detailLeft && detailPos.width === detailWidth
                ? detailPos
                : null;
              detailEl = h("div", {
                className: "dsh-mn-detail",
                key: "detail",
                ref: detailRef,
                role: "tooltip",
                style: {
                  left: detailLeft + "px",
                  top: (pos ? pos.top : (listTop === null ? geo.top : listTop)) + "px",
                  width: detailWidth + "px",
                  maxHeight: listMaxHeight + "px",
                  visibility: pos ? "visible" : "hidden",
                },
              }, [
                h("span", { className: "dsh-mn-role", key: "role-user" }, "用户"),
                h("div", { className: "dsh-mn-prompt", key: "prompt" }, promptText),
                responseText
                  ? h("div", { className: "dsh-mn-answer", key: "answer" }, [
                      h("span", { className: "dsh-mn-role", key: "role-assistant" }, "助手"),
                      h("div", { className: "dsh-mn-response", key: "response" }, responseText),
                    ])
                  : null,
              ]);
            }
          }
        }

        const children = [];
        if (railEl) children.push(railEl);
        if (listEl) children.push(listEl);
        if (detailEl) children.push(detailEl);

        overlay = h("div", {
          className: "dsh-mn" + (expanded ? " is-expanded" : ""),
          key: "overlay",
          ref: rootRef,
          "data-dsh-message-nav": "",
          style: {
            left: geo.left + "px",
            top: geo.top + "px",
            width: RAIL_WIDTH + "px",
            height: geo.height + "px",
            "--dsh-mn-marker-height": geo.markerHeight.toFixed(2) + "px",
          },
          onPointerOver: handlePointerOver,
          onPointerOut: handlePointerOut,
          onPointerMove: handlePointerMove,
          onKeyDown: handleKeyDown,
        }, children);
      }

      const panel = overlay && ReactDOM && typeof ReactDOM.createPortal === "function"
        ? ReactDOM.createPortal(overlay, document.body)
        : null;

      return panel || null;
    }

    function listWidthOf(geo) {
      return Math.max(160, Math.min(PANEL_MAX_WIDTH, Math.round((geo.bounds.width - 32) * 0.44)));
    }

    /* ------------------------------------------------------------------ */
    /* client plugin entry                                                 */
    /* ------------------------------------------------------------------ */

    /** Cordis client services this plugin needs. */
    const inject = ["slots"];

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
    exports._internals = { mergeTurnItems, normalizeOutline, singleLine, markerTurnIndices };
    return module.exports;
  },
});
