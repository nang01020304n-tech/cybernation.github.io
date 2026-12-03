(() => {
  const $ = (id) => document.getElementById(id);
  const world = $("world"),
    nodesEl = $("nodes"),
    edgesEl = $("edges"),
    canvas = $("canvas");
  const DEFAULT = {
    title: "Customer Purchase Flow",
    nodes: [
      {
        id: "s1",
        x: 60,
        y: 230,
        title: "Step 1: Browse & Select Product",
        handle: "CATALOG • ITEM SELECTION",
        subtitle: "Customer picks desired product, size, and color.",
        metric: "STEP 01 • START",
        color: "#10b981",
        icon: "🛍️",
        image: "",
      },
      {
        id: "s2",
        x: 440,
        y: 230,
        title: "Step 2: Confirm Details & Address",
        handle: "DELIVERY INFO",
        subtitle: "Verify phone number, delivery location and total.",
        metric: "STEP 02 • VERIFY",
        color: "#f59e0b",
        icon: "📍",
        image: "",
      },
      {
        id: "s3",
        x: 820,
        y: 230,
        title: "Step 3: Payment via ABA / KHQR",
        handle: "SECURE CHECKOUT",
        subtitle: "Scan KHQR code and send receipt screenshot.",
        metric: "$25.00 + $1.50 Ship",
        color: "#8b5cf6",
        icon: "💳",
        image: "",
      },
      {
        id: "s4",
        x: 1200,
        y: 230,
        title: "Step 4: Order Confirmed & Delivery",
        handle: "DISPATCHED",
        subtitle: "Package handed to courier.",
        metric: "COMPLETED ✓",
        color: "#38bdf8",
        icon: "🛵",
        image: "",
      },
    ],
    edges: [
      { id: "e1", from: "s1", to: "s2", label: "Add to Order" },
      { id: "e2", from: "s2", to: "s3", label: "Details Confirmed" },
      { id: "e3", from: "s3", to: "s4", label: "Receipt Verified" },
    ],
  };

  let title = DEFAULT.title,
    nodes = [],
    edges = [];
  let undoS = [],
    redoS = [],
    sel = null;
  let panX = 30,
    panY = 65,
    scale = 0.92;
  let panning = false,
    drag = null,
    wire = null,
    moved = false;
  let connectMode = false,
    connectSrc = null,
    wt = null,
    timer;

  const esc = (s) => {
    const d = document.createElement("div");
    d.textContent = s ?? "";
    return d.innerHTML;
  };
  const toast = (m) => {
    const t = $("toast");
    t.textContent = m;
    t.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove("show"), 2200);
  };
  const snap = () => JSON.stringify({ nodes, edges });
  const push = () => {
    undoS.push(snap());
    if (undoS.length > 30) undoS.shift();
    redoS = [];
    btns();
  };
  const btns = () => {
    $("undo").disabled = !undoS.length;
    $("redo").disabled = !redoS.length;
  };
  const restore = (s) => {
    ({ nodes, edges } = JSON.parse(s));
    render();
    autosave();
  };

  /* ---------- Persistence: Python server API, localStorage fallback ---------- */
  const setStatus = (t, warn) => {
    $("status").textContent = t;
    $("status").classList.toggle("warn", !!warn);
  };
  async function save(silent) {
    const data = { title, nodes, edges };
    localStorage.setItem("stepflow", JSON.stringify(data));
    try {
      const r = await fetch("/api/project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (r.status === 401) setStatus("Local only - login to sync", true);
      else if (!r.ok) throw 0;
      else setStatus("Saved to server");
    } catch {
      setStatus("Saved locally");
    }
    if (!silent) toast("Saved ✓");
  }
  const autosave = () => {
    setStatus("Unsaved...", true);
    clearTimeout(timer);
    timer = setTimeout(() => save(true), 1000);
  };
  async function load() {
    let data = null;
    try {
      const r = await fetch("/api/project");
      if (r.ok) data = await r.json();
    } catch {}
    if (!data || !data.nodes) {
      try {
        data = JSON.parse(localStorage.getItem("stepflow"));
      } catch {}
    }
    data = data && data.nodes ? data : DEFAULT;
    title = data.title;
    nodes = data.nodes;
    edges = data.edges;
    $("title").value = title;
    render();
  }

  /* ---------- Rendering ---------- */
  function render() {
    renderNodes();
    renderEdges();
  }
  function renderNodes() {
    nodesEl.innerHTML = "";
    nodes.forEach((n, i) => {
      const el = document.createElement("div");
      el.className =
        "node" +
        (sel === n.id ? " selected" : "") +
        (connectSrc === n.id ? " src" : "") +
        (wt === i ? " active" : "");
      el.style.left = n.x + "px";
      el.style.top = n.y + "px";
      el.dataset.id = n.id;
      el.innerHTML = `
        <div class="bar" style="background:${esc(n.color)};box-shadow:0 0 14px ${esc(n.color)}88"></div>
        <div class="port in"></div><div class="port out"></div>
        <div class="head"><h3>${esc(n.icon)} ${esc(n.title)}</h3>
          <div class="tools"><button data-a="dup">⧉</button><button data-a="edit">✎</button><button data-a="del">🗑</button></div></div>
        ${n.handle ? `<div class="handle">${esc(n.handle)}</div>` : ""}
        ${n.image ? `<img src="${esc(n.image)}" onerror="this.remove()">` : ""}
        ${n.subtitle ? `<p>${esc(n.subtitle)}</p>` : ""}
        ${n.metric ? `<div class="metric" style="color:${esc(n.color)}">${esc(n.metric)}</div>` : ""}`;
      el.addEventListener("pointerdown", (e) => nodeDown(e, n.id));
      el.addEventListener("click", (e) => {
        const a = e.target.closest("button")?.dataset.a;
        if (!a) return;
        e.stopPropagation();
        if (a === "edit") openModal(n);
        if (a === "del") {
          push();
          nodes = nodes.filter((x) => x.id !== n.id);
          edges = edges.filter((x) => x.from !== n.id && x.to !== n.id);
          render();
          autosave();
        }
        if (a === "dup") {
          push();
          nodes.push({
            ...n,
            id: "s" + Date.now(),
            title: n.title + " (Copy)",
            x: n.x + 40,
            y: n.y + 45,
          });
          render();
          autosave();
        }
      });
      nodesEl.appendChild(el);
    });
  }
  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  };
  function curve(sx, sy, ex, ey) {
    const d = Math.max(Math.abs(ex - sx) * 0.55, 65);
    return `M ${sx} ${sy} C ${sx + d} ${sy}, ${ex - d} ${ey}, ${ex} ${ey}`;
  }
  function renderEdges() {
    edgesEl.innerHTML = "";
    edges.forEach((ed) => {
      const a = nodes.find((n) => n.id === ed.from),
        b = nodes.find((n) => n.id === ed.to);
      if (!a || !b) return;
      const ae = nodesEl.querySelector(`[data-id="${a.id}"]`),
        be = nodesEl.querySelector(`[data-id="${b.id}"]`);
      const sx = a.x + 292,
        sy = a.y + (ae?.offsetHeight || 115) / 2,
        ex = b.x,
        ey = b.y + (be?.offsetHeight || 115) / 2;
      const d = curve(sx, sy, ex, ey),
        g = mk("g", {});
      g.append(
        mk("path", { d, fill: "none", stroke: "#334155", "stroke-width": 2 }),
        mk("path", {
          d,
          fill: "none",
          stroke: a.color,
          "stroke-width": 2.5,
          class: "flow",
        }),
      );
      const hit = mk("path", {
        d,
        fill: "none",
        stroke: "transparent",
        "stroke-width": 16,
      });
      hit.style.pointerEvents = "stroke";
      hit.style.cursor = "pointer";
      hit.addEventListener("dblclick", () => editEdge(ed));
      g.append(hit);
      if (ed.label) {
        const mx = (sx + ex) / 2,
          my = (sy + ey) / 2,
          w = ed.label.length * 6.8 + 18;
        const t = mk("text", {
          x: mx,
          y: my + 3.5,
          "text-anchor": "middle",
          fill: "#e2e8f0",
          "font-size": 10.5,
          "font-family": "monospace",
        });
        t.textContent = ed.label;
        g.append(
          mk("rect", {
            x: mx - w / 2,
            y: my - 11,
            width: w,
            height: 22,
            rx: 6,
            fill: "#10141f",
            stroke: "#334155",
          }),
          t,
        );
      }
      edgesEl.append(g);
    });
    if (wire) {
      const a = nodes.find((n) => n.id === wire.from);
      if (a)
        edgesEl.append(
          mk("path", {
            d: curve(a.x + 292, a.y + 55, wire.x, wire.y),
            fill: "none",
            stroke: "#10b981",
            "stroke-width": 2.5,
            "stroke-dasharray": "5 5",
          }),
        );
    }
  }
  function editEdge(ed) {
    const v = prompt(
      'Line label (leave empty and press OK to keep; type "-" to delete line):',
      ed.label || "",
    );
    if (v === null) return;
    push();
    if (v.trim() === "-") edges = edges.filter((x) => x.id !== ed.id);
    else ed.label = v.trim();
    render();
    autosave();
  }

  /* ---------- Camera ---------- */
  function transform() {
    world.style.transform = `translate(${panX}px,${panY}px) scale(${scale})`;
    $("zoom").textContent = Math.round(scale * 100) + "%";
  }
  function zoom(d, cx = innerWidth / 2, cy = innerHeight / 2) {
    const o = scale;
    scale = Math.min(1.8, Math.max(0.4, scale + d));
    panX = cx - ((cx - panX) * scale) / o;
    panY = cy - ((cy - panY) * scale) / o;
    transform();
  }
  function smooth() {
    world.classList.add("smooth");
    transform();
    setTimeout(() => world.classList.remove("smooth"), 700);
  }
  const fit = () => {
    scale = 0.92;
    panX = 30;
    panY = 65;
    smooth();
  };

  /* ---------- Pointer handling ---------- */
  const toWorld = (e) => ({
    x: (e.clientX - panX) / scale,
    y: (e.clientY - panY) / scale,
  });
  function nodeDown(e, id) {
    if (e.button > 0 || e.target.closest("button")) return;
    e.stopPropagation();
    const el = e.currentTarget;
    if (e.target.closest(".port.out")) {
      wire = { from: id, ...toWorld(e) };
      el.setPointerCapture(e.pointerId);
      return;
    }
    if (connectMode) return connectClick(id);
    sel = id;
    moved = false;
    const n = nodes.find((x) => x.id === id),
      p = toWorld(e);
    drag = { id, ox: p.x - n.x, oy: p.y - n.y, snap: snap(), el };
    nodesEl
      .querySelectorAll(".selected")
      .forEach((x) => x.classList.remove("selected"));
    el.classList.add("selected");
    el.setPointerCapture(e.pointerId);
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".node")) return;
    panning = true;
    canvas.setPointerCapture(e.pointerId);
    drag0 = { x: e.clientX - panX, y: e.clientY - panY };
    sel = null;
    renderNodes();
  });
  let drag0 = null;
  addEventListener("pointermove", (e) => {
    if (wire) {
      Object.assign(wire, toWorld(e));
      return renderEdges();
    }
    if (drag) {
      const n = nodes.find((x) => x.id === drag.id),
        p = toWorld(e);
      n.x = p.x - drag.ox;
      n.y = p.y - drag.oy;
      moved = true;
      const el = drag.el;
      el.style.left = n.x + "px";
      el.style.top = n.y + "px";
      renderEdges();
    } else if (panning) {
      panX = e.clientX - drag0.x;
      panY = e.clientY - drag0.y;
      transform();
    }
  });
  const up = (e) => {
    if (wire) {
      const t = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest(".node");
      if (t && t.dataset.id !== wire.from) link(wire.from, t.dataset.id);
      wire = null;
      renderEdges();
    }
    if (drag && moved) {
      undoS.push(drag.snap);
      btns();
      autosave();
    }
    drag = null;
    panning = false;
  };
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom(e.deltaY < 0 ? 0.08 : -0.08, e.clientX, e.clientY);
    },
    { passive: false },
  );
  canvas.addEventListener("dblclick", (e) => {
    if (e.target.closest(".node")) return;
    const p = toWorld(e);
    openModal(null, { x: p.x - 146, y: p.y - 55 });
  });

  /* ---------- Connections ---------- */
  function link(from, to) {
    if (edges.some((e) => e.from === from && e.to === to))
      return toast("Already connected");
    const label = prompt("Line label (optional):", "") ?? "";
    push();
    edges.push({ id: "e" + Date.now(), from, to, label: label.trim() });
    render();
    autosave();
    toast("Steps connected!");
  }
  function connectClick(id) {
    if (!connectSrc) {
      connectSrc = id;
      $("banner").textContent = "Step 2: click the NEXT step card...";
      renderNodes();
    } else if (connectSrc !== id) {
      link(connectSrc, id);
      toggleConnect(false);
    }
  }
  function toggleConnect(on = !connectMode) {
    connectMode = on;
    connectSrc = null;
    $("banner").classList.toggle("hidden", !on);
    $("banner").textContent = "Step 1: click the STARTING step card...";
    $("connect").textContent = on ? "Cancel" : "Connect";
    renderNodes();
  }

  /* ---------- Add / edit modal ---------- */
  let spawn = null;
  function openModal(n, pos) {
    spawn = pos || null;
    $("modal-title").textContent = n ? "Edit Step" : "Add Step";
    $("f-id").value = n?.id || "";
    $("f-title").value = n?.title || `Step ${nodes.length + 1}: `;
    $("f-handle").value = n?.handle || "";
    $("f-desc").value = n?.subtitle || "";
    $("f-image").value = n?.image || "";
    $("f-metric").value = n?.metric || `STEP 0${nodes.length + 1}`;
    $("f-color").value = n?.color || "#8b5cf6";
    $("f-icon").value = n?.icon ?? "📌";
    $("modal").classList.remove("hidden");
    $("f-title").focus();
  }
  const closeModal = () => $("modal").classList.add("hidden");
  $("f-cancel").onclick = closeModal;
  $("form").onsubmit = (e) => {
    e.preventDefault();
    push();
    const f = {
      title: $("f-title").value.trim(),
      handle: $("f-handle").value.trim(),
      subtitle: $("f-desc").value.trim(),
      image: $("f-image").value.trim(),
      metric: $("f-metric").value.trim(),
      color: $("f-color").value,
      icon: $("f-icon").value.trim(),
    };
    const id = $("f-id").value;
    if (id)
      Object.assign(
        nodes.find((n) => n.id === id),
        f,
      );
    else {
      const p = spawn || {
        x: (-panX + innerWidth / 2 - 146) / scale,
        y: (-panY + innerHeight / 2 - 60) / scale,
      };
      nodes.push({
        id: "s" + Date.now(),
        x: Math.max(40, p.x),
        y: Math.max(100, p.y),
        ...f,
      });
    }
    closeModal();
    render();
    autosave();
  };

  /* ---------- Auto-layout ---------- */
  function autoLayout() {
    if (!nodes.length) return;
    push();
    const indeg = {};
    nodes.forEach((n) => (indeg[n.id] = 0));
    edges.forEach((e) => indeg[e.to]++);
    let q = nodes
      .filter((n) => !indeg[n.id])
      .map((n) => ({ id: n.id, col: 0 }));
    if (!q.length) q = [{ id: nodes[0].id, col: 0 }];
    const seen = new Set(),
      cols = {};
    while (q.length) {
      const { id, col } = q.shift();
      if (seen.has(id)) continue;
      seen.add(id);
      (cols[col] ||= []).push(id);
      edges
        .filter((e) => e.from === id)
        .forEach((e) => q.push({ id: e.to, col: col + 1 }));
    }
    nodes.forEach((n) => {
      if (!seen.has(n.id)) (cols[0] ||= []).push(n.id);
    });
    Object.entries(cols).forEach(([c, ids]) =>
      ids.forEach((id, i) => {
        const n = nodes.find((x) => x.id === id);
        n.x = 70 + c * 380;
        n.y = Math.max(80, 300 - ids.length * 97) + i * 195;
      }),
    );
    fit();
    render();
    autosave();
  }

  /* ---------- Walkthrough ---------- */
  function focusStep(i) {
    const n = nodes[i];
    if (!n) return;
    wt = i;
    renderNodes();
    scale = 1.12;
    panX = innerWidth / 2 - (n.x + 146) * scale;
    panY = innerHeight * 0.42 - (n.y + 70) * scale;
    smooth();
    $("wt-counter").textContent = `STEP ${i + 1} OF ${nodes.length}`;
    $("wt-metric").textContent = n.metric || "";
    $("wt-title").textContent = `${n.icon || ""} ${n.title}`;
    $("wt-desc").textContent = n.subtitle || n.handle || "";
  }
  function play() {
    if (!nodes.length) return toast("Add a step first");
    $("hud").classList.remove("hidden");
    focusStep(0);
  }
  function stopPlay() {
    wt = null;
    $("hud").classList.add("hidden");
    renderNodes();
  }
  const step = (d) => {
    if (wt !== null) focusStep((wt + d + nodes.length) % nodes.length);
  };

  /* ---------- Buttons & keys ---------- */
  $("title").onchange = (e) => {
    title = e.target.value.trim() || "Untitled";
    autosave();
  };
  $("add").onclick = () => openModal(null);
  $("connect").onclick = () => toggleConnect();
  $("play").onclick = play;
  $("wt-close").onclick = stopPlay;
  $("wt-next").onclick = () => step(1);
  $("wt-prev").onclick = () => step(-1);
  $("layout").onclick = autoLayout;
  $("fit").onclick = fit;
  $("save").onclick = () => save(false);
  $("undo").onclick = () => {
    if (!undoS.length) return;
    redoS.push(snap());
    restore(undoS.pop());
    btns();
  };
  $("redo").onclick = () => {
    if (!redoS.length) return;
    undoS.push(snap());
    restore(redoS.pop());
    btns();
  };
  $("export").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ title, nodes, edges }, null, 2)], {
        type: "application/json",
      }),
    );
    a.download = title.toLowerCase().replace(/\s+/g, "-") + ".json";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $("import").onchange = (e) => {
    const r = new FileReader();
    r.onload = () => {
      try {
        const p = JSON.parse(r.result);
        if (!Array.isArray(p.nodes) || !Array.isArray(p.edges)) throw 0;
        push();
        title = p.title || "Imported";
        $("title").value = title;
        nodes = p.nodes;
        edges = p.edges;
        render();
        autosave();
      } catch {
        toast("Invalid JSON");
      }
    };
    r.readAsText(e.target.files[0]);
  };
  addEventListener("keydown", (e) => {
    const typing = e.target.matches("input,textarea");
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !typing) {
      e.preventDefault();
      $("undo").click();
    } else if (
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "y" &&
      !typing
    ) {
      e.preventDefault();
      $("redo").click();
    } else if (e.key === "Escape") {
      closeModal();
      $("auth-modal").classList.add("hidden");
      toggleConnect(false);
      stopPlay();
    } else if (wt !== null && e.key === "ArrowRight") step(1);
    else if (wt !== null && e.key === "ArrowLeft") step(-1);
  });

  /* ---------- Login ---------- */
  let user = null;
  async function me() {
    try {
      const r = await fetch("/api/me");
      user = r.ok ? (await r.json()).user : null;
    } catch {
      user = null;
    }
    $("auth").textContent = user ? "👤 " + user : "Login";
  }
  async function authCall(kind) {
    const username = $("a-user").value.trim(),
      password = $("a-pass").value;
    if (!username || password.length < 6)
      return toast("Enter username and 6+ char password");
    try {
      const r = await fetch("/api/" + kind, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const j = await r.json();
      if (!r.ok) return toast(j.error || "Failed");
      $("auth-modal").classList.add("hidden");
      $("a-pass").value = "";
      await me();
      await load();
      toast("Welcome " + j.user);
    } catch {
      toast("Server offline - run server.py");
    }
  }
  $("auth").onclick = async () => {
    if (!user) {
      $("auth-modal").classList.remove("hidden");
      return $("a-user").focus();
    }
    if (!confirm("Logout " + user + "?")) return;
    await fetch("/api/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => {});
    user = null;
    $("auth").textContent = "Login";
    toast("Logged out");
  };
  $("auth-form").onsubmit = (e) => {
    e.preventDefault();
    authCall("login");
  };
  $("a-signup").onclick = () => authCall("signup");
  $("a-cancel").onclick = () => $("auth-modal").classList.add("hidden");

  btns();
  transform();
  me().then(load);
})();
