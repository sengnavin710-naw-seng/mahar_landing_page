/* =========================================================
   SIDEBAR — vanilla port of shadcn/ui <Sidebar collapsible="icon">
   ---------------------------------------------------------
   shadcn piece            → here
   SidebarProvider         → createSidebar() state (expanded/collapsed,
                             persisted, Ctrl/⌘+B, mobile sheet)
   SidebarHeader           → brand + workspace dropdown (TeamSwitcher)
   SidebarGroup/Label      → groups[] with labels
   SidebarMenuButton       → .sb-btn (icon + label + tooltip when collapsed)
   SidebarMenuBadge        → .sb-badge
   SidebarMenuSub          → collapsible sub-items (cards of the section)
   SidebarFooter / NavUser → user button + account dropdown
   SidebarRail             → .sb-rail (click edge to toggle)
   SidebarTrigger          → any [data-sidebar-trigger] button
   DropdownMenu            → dropdown() (outside click / Esc / ↑↓)
   ========================================================= */
import { h } from "./ui.js";
import { icon } from "./icons.js";

const STORE_KEY = "mm-ad-sidebar";
const mqMobile = window.matchMedia("(max-width: 860px)");

/* ---------------------------------------------------------
   DropdownMenu
   items: [{ label, icon, onSelect, href, shortcut, danger } | "sep" | { header: Node }]
   --------------------------------------------------------- */
let openMenu = null;
function closeMenu() {
  if (!openMenu) return;
  openMenu.menu.remove();
  openMenu.trigger.setAttribute("aria-expanded", "false");
  openMenu.trigger.classList.remove("is-open");
  openMenu.trigger.focus({ preventScroll: true });
  openMenu = null;
}
document.addEventListener("pointerdown", (e) => {
  if (openMenu && !openMenu.menu.contains(e.target) && !openMenu.trigger.contains(e.target)) closeMenu();
});
// close on real width changes only (mobile browsers fire resize while scrolling)
let lastW = innerWidth;
window.addEventListener("resize", () => {
  if (innerWidth !== lastW) closeMenu();
  lastW = innerWidth;
});

export function dropdown(trigger, getItems, { side = "right", align = "end", minWidth = 224 } = {}) {
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");
  trigger.addEventListener("click", () => {
    if (openMenu && openMenu.trigger === trigger) return closeMenu();
    closeMenu();
    const menu = h("div", { class: "sb-menu", role: "menu" });
    getItems().forEach((it) => {
      if (it === "sep") return menu.append(h("div", { class: "sb-menu-sep", role: "separator" }));
      if (it.header) return menu.append(h("div", { class: "sb-menu-header" }, it.header));
      if (it.label && it.group) return menu.append(h("div", { class: "sb-menu-label" }, it.label));
      const tag = it.href ? "a" : "button";
      const el = h(
        tag,
        {
          class: "sb-menu-item" + (it.danger ? " is-danger" : ""),
          role: "menuitem",
          tabindex: "-1",
          type: it.href ? null : "button",
          href: it.href,
          target: it.href ? "_blank" : null,
          rel: it.href ? "noopener" : null,
        },
        it.icon && icon(it.icon),
        h("span", {}, it.label),
        it.shortcut && h("kbd", { class: "sb-kbd" }, it.shortcut)
      );
      el.addEventListener("click", () => {
        closeMenu();
        it.onSelect && it.onSelect();
      });
      menu.append(el);
    });
    document.body.append(menu);

    /* position: to the right of the trigger (desktop) or below (mobile) */
    const r = trigger.getBoundingClientRect();
    const mobile = mqMobile.matches;
    const s = mobile ? "bottom" : side;
    menu.style.minWidth = Math.max(minWidth, s === "bottom" ? r.width : 0) + "px";
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    let left, top;
    if (s === "right") {
      left = r.right + 6;
      top = align === "end" ? r.bottom - mh : r.top;
    } else {
      left = r.left;
      top = r.bottom + 6;
      if (top + mh > innerHeight - 8) top = r.top - mh - 6; // flip up
    }
    menu.style.left = Math.max(8, Math.min(left, innerWidth - mw - 8)) + "px";
    menu.style.top = Math.max(8, Math.min(top, innerHeight - mh - 8)) + "px";

    trigger.setAttribute("aria-expanded", "true");
    trigger.classList.add("is-open");
    openMenu = { menu, trigger };
    const items = [...menu.querySelectorAll(".sb-menu-item")];
    items[0] && items[0].focus({ preventScroll: true });
    menu.addEventListener("keydown", (e) => {
      const i = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown") items[(i + 1) % items.length].focus();
      else if (e.key === "ArrowUp") items[(i - 1 + items.length) % items.length].focus();
      else if (e.key === "Escape" || e.key === "Tab") closeMenu();
      else return;
      e.preventDefault();
    });
  });
}

/* ---------------------------------------------------------
   Tooltip (only while collapsed to icons)
   --------------------------------------------------------- */
const tip = h("div", { class: "sb-tooltip", role: "tooltip" });
function showTip(el) {
  if (!document.querySelector(".ad-app")?.classList.contains("is-collapsed") || mqMobile.matches) return;
  tip.textContent = el.dataset.tooltip;
  document.body.append(tip);
  const r = el.getBoundingClientRect();
  tip.style.left = r.right + 10 + "px";
  tip.style.top = r.top + r.height / 2 - tip.offsetHeight / 2 + "px";
  tip.classList.add("is-in");
}
const hideTip = () => {
  tip.classList.remove("is-in");
  tip.remove();
};

/* ---------------------------------------------------------
   Sidebar
   --------------------------------------------------------- */
export function createSidebar({ app, side, onNavigate, onSubNavigate }) {
  const nav = side.querySelector("#adNav");
  const expandedSubs = new Set();

  /* ---------- state (SidebarProvider) ---------- */
  const isCollapsed = () => app.classList.contains("is-collapsed");
  function setCollapsed(v) {
    app.classList.toggle("is-collapsed", v);
    side.dataset.state = v ? "collapsed" : "expanded";
    localStorage.setItem(STORE_KEY, v ? "collapsed" : "expanded");
    hideTip();
  }
  function toggle() {
    if (mqMobile.matches) document.body.classList.toggle("ad-side-open");
    else setCollapsed(!isCollapsed());
  }
  const closeMobile = () => document.body.classList.remove("ad-side-open");
  setCollapsed(localStorage.getItem(STORE_KEY) === "collapsed");

  document.querySelectorAll("[data-sidebar-trigger]").forEach((b) => b.addEventListener("click", toggle));
  side.querySelector(".sb-rail")?.addEventListener("click", toggle);
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      toggle();
    }
    if (e.key === "Escape") closeMobile();
  });

  /* tooltips for anything with data-tooltip inside the sidebar */
  side.addEventListener("mouseover", (e) => {
    const el = e.target.closest("[data-tooltip]");
    if (el) showTip(el);
  });
  side.addEventListener("mouseout", (e) => {
    if (e.target.closest("[data-tooltip]")) hideTip();
  });
  side.addEventListener("focusin", (e) => {
    const el = e.target.closest("[data-tooltip]");
    if (el) showTip(el);
  });
  side.addEventListener("focusout", hideTip);

  /* ---------- header: brand + workspace dropdown (TeamSwitcher) ---------- */
  function renderHeader({ title, subtitle, logo, items }) {
    const box = side.querySelector("#sbHeader");
    box.innerHTML = "";
    const btn = h(
      "button",
      { type: "button", class: "sb-btn sb-btn--lg", "data-tooltip": title },
      h("img", { class: "sb-logo", src: logo, alt: "" }),
      h("span", { class: "sb-text" }, h("strong", {}, title), h("small", {}, subtitle)),
      icon("chevronsUpDown", "sb-trail")
    );
    dropdown(btn, items, { side: "right", align: "start" });
    box.append(btn);
  }

  /* ---------- footer: NavUser ---------- */
  function renderUser({ name, email, role, items }) {
    const box = side.querySelector("#sbUser");
    box.innerHTML = "";
    const initials = (name || email || "?")
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join("");
    const avatar = () => h("span", { class: "sb-avatar" }, initials);
    const btn = h(
      "button",
      { type: "button", class: "sb-btn sb-btn--lg", "data-tooltip": email },
      avatar(),
      h("span", { class: "sb-text" }, h("strong", {}, name || email), h("small", {}, email)),
      icon("chevronsUpDown", "sb-trail")
    );
    dropdown(btn, () => [
      {
        header: h(
          "div",
          { class: "sb-user-card" },
          avatar(),
          h("span", { class: "sb-text" }, h("strong", {}, name || email), h("small", {}, email))
        ),
      },
      "sep",
      { label: `Role: ${role}`, group: true },
      ...items(),
    ]);
    box.append(btn);
  }

  /* ---------- content: groups + menu ---------- */
  function render({ groups, active, subs }) {
    nav.innerHTML = "";
    if (active) expandedSubs.add(active);
    groups.forEach((g) => {
      if (!g.items.length) return;
      const menu = h("ul", { class: "sb-menu-list", role: "list" });
      g.items.forEach((it) => {
        const isActive = it.id === active;
        const children = isActive ? subs || [] : [];
        const open = isActive && expandedSubs.has(it.id) && children.length > 0;
        const li = h("li", { class: "sb-item" + (open ? " is-open" : "") });
        const btn = h(
          "button",
          {
            type: "button",
            class: "sb-btn" + (isActive ? " is-active" : ""),
            "aria-current": isActive ? "page" : null,
            "data-tooltip": it.title,
          },
          icon(it.icon),
          h("span", { class: "sb-label" }, it.title),
          it.badge != null && it.badge !== "" && h("span", { class: "sb-badge" }, it.badge),
          children.length > 0 && icon("chevronRight", "sb-chevron")
        );
        btn.addEventListener("click", () => {
          if (isActive && children.length) {
            // click the active item again → collapse / expand its sub menu
            expandedSubs.has(it.id) ? expandedSubs.delete(it.id) : expandedSubs.add(it.id);
            li.classList.toggle("is-open");
            return;
          }
          expandedSubs.add(it.id);
          closeMobile();
          onNavigate(it.id);
        });
        li.append(btn);
        if (children.length) {
          li.append(
            h(
              "ul",
              { class: "sb-sub", role: "list" },
              children.map((c, i) =>
                h(
                  "li",
                  {},
                  h("button", {
                    type: "button",
                    class: "sb-sub-btn",
                    onclick: () => {
                      closeMobile();
                      onSubNavigate(i);
                    },
                  }, c)
                )
              )
            )
          );
        }
        menu.append(li);
      });
      nav.append(h("div", { class: "sb-group" }, h("div", { class: "sb-group-label" }, g.label), menu));
    });
  }

  return { render, renderHeader, renderUser, toggle, setCollapsed, isCollapsed };
}
