(function () {
    const svg = document.getElementById("graph");
    const form = document.getElementById("filter-form");
    const toastEl = document.getElementById("mv-toast");
    const appCountEl = document.getElementById("meta-app-count");
    const migrationCountEl = document.getElementById("meta-migration-count");
    const edgeCountEl = document.getElementById("meta-edge-count");
    const detailsEl = document.getElementById("migration-details");


    if (!svg || !form) {
        console.error("Required elements not found.");
        return;
    }

    const SVG_NS = "http://www.w3.org/2000/svg";

    const CONFIG = {
        boxWidth: 320,
        headerHeight: 50,
        rowHeight: 18,
        rowGap: 6,
        boxPadding: 12,
        groupGapX: 120,
        colGap: 60,
        rowGapY: 70,
        appGapY: 120,
        canvasPadding: 80,
        zoomMin: 0.35,
        zoomMax: 8.2,
        colsPerApp: 3,
    };

    let state = {
        payload: null,
        positions: {},
        scale: 1,
        panX: 0,
        panY: 0,
        draggingNodeId: null,
        dragOffsetX: 0,
        dragOffsetY: 0,
        panning: false,
        panStartX: 0,
        panStartY: 0,
        hoveredNodeId: null,
        selectedNodeId: null,
    };

    let viewportGroup = null;
    let edgesLayer = null;
    let nodesLayer = null;
    let toastTimer = null;

    function escapeHtml(value) {
        return String(value)
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    function createSvgElement(tag, attrs = {}) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [key, value] of Object.entries(attrs)) {
            el.setAttribute(key, value);
        }
        return el;
    }

    function clearSvg() {
        while (svg.firstChild) {
            svg.removeChild(svg.firstChild);
        }
    }

    function showToast(message, level = "error") {
        if (!toastEl) return;
        toastEl.textContent = message;
        toastEl.hidden = false;
        toastEl.className = "mv-toast";
        if (level === "warning") toastEl.classList.add("mv-toast-warning");
        if (level === "success") toastEl.classList.add("mv-toast-success");

        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toastEl.hidden = true;
        }, 3500);
    }

    function buildQueryString(formEl) {
        const params = new URLSearchParams();
        const data = new FormData(formEl);

        for (const [key, value] of data.entries()) {
            if (value !== "") params.set(key, value);
        }

        for (const checkbox of formEl.querySelectorAll('input[type="checkbox"]')) {
            if (!checkbox.checked) params.delete(checkbox.name);
        }

        return params.toString();
    }

    function getCardHeight(node) {
        const contentRows = 3 + Math.max(0, node.operation_count);
        return CONFIG.headerHeight + (contentRows * (CONFIG.rowHeight + CONFIG.rowGap)) + (CONFIG.boxPadding * 2);
    }

    function groupByApp(nodes) {
        const grouped = {};
        nodes.forEach((node) => {
            if (!grouped[node.app_label]) grouped[node.app_label] = [];
            grouped[node.app_label].push(node);
        });

        return Object.keys(grouped).sort().map((appLabel) => ({
            appLabel,
            nodes: grouped[appLabel].sort((a, b) => a.name.localeCompare(b.name)),
        }));
    }

    function computeInitialLayout(nodes) {
        const groups = groupByApp(nodes);
        const positions = {};
        let currentY = CONFIG.canvasPadding;
        let maxWidth = 0;

        groups.forEach((group) => {
            let rowMaxHeight = 0;
            let groupBottom = currentY;

            group.nodes.forEach((node, index) => {
                const col = index % CONFIG.colsPerApp;
                const row = Math.floor(index / CONFIG.colsPerApp);

                const x = CONFIG.canvasPadding + col * (CONFIG.boxWidth + CONFIG.colGap);
                let y = currentY;

                for (let r = 0; r < row; r++) {
                    const previousRowNodes = group.nodes.slice(
                        r * CONFIG.colsPerApp,
                        (r + 1) * CONFIG.colsPerApp
                    );
                    const prevHeight = Math.max(...previousRowNodes.map(getCardHeight));
                    y += prevHeight + CONFIG.rowGapY;
                }

                const height = getCardHeight(node);

                positions[node.id] = {
                    x,
                    y,
                    width: CONFIG.boxWidth,
                    height,
                };

                rowMaxHeight = Math.max(rowMaxHeight, height);
                groupBottom = Math.max(groupBottom, y + height);
                maxWidth = Math.max(maxWidth, x + CONFIG.boxWidth);
            });

            currentY = groupBottom + CONFIG.appGapY;
        });

        return {
            positions,
            totalWidth: maxWidth + CONFIG.canvasPadding,
            totalHeight: currentY + CONFIG.canvasPadding,
        };
    }

    function enrichPositions() {
        Object.values(state.positions).forEach((pos) => {
            pos.leftX = pos.x;
            pos.rightX = pos.x + pos.width;
            pos.topY = pos.y;
            pos.bottomY = pos.y + pos.height;
            pos.centerX = pos.x + pos.width / 2;
            pos.centerY = pos.y + pos.height / 2;
        });
    }

    function buildCanvasSkeleton() {
        const defs = createSvgElement("defs");

        const marker = createSvgElement("marker", {
            id: "edge-arrow",
            markerWidth: "10",
            markerHeight: "10",
            refX: "8",
            refY: "5",
            orient: "auto",
            markerUnits: "strokeWidth",
        });
        marker.appendChild(createSvgElement("path", {
            d: "M 0 0 L 10 5 L 0 10 z",
            fill: "#94a3b8",
        }));
        defs.appendChild(marker);

        const gridPattern = createSvgElement("pattern", {
            id: "grid-pattern",
            width: "30",
            height: "30",
            patternUnits: "userSpaceOnUse",
        });
        gridPattern.appendChild(createSvgElement("path", {
            d: "M 30 0 L 0 0 0 30",
            fill: "none",
            stroke: "#ebeff5",
            "stroke-width": "1",
        }));
        defs.appendChild(gridPattern);

        svg.appendChild(defs);

        svg.appendChild(createSvgElement("rect", {
            x: "-10000",
            y: "-10000",
            width: "20000",
            height: "20000",
            fill: "url(#grid-pattern)",
            class: "mv-grid",
        }));

        viewportGroup = createSvgElement("g", { class: "viewport" });
        edgesLayer = createSvgElement("g", { class: "edges-layer" });
        nodesLayer = createSvgElement("g", { class: "nodes-layer" });

        viewportGroup.appendChild(edgesLayer);
        viewportGroup.appendChild(nodesLayer);
        svg.appendChild(viewportGroup);
    }

    function applyViewportTransform() {
        viewportGroup.setAttribute(
            "transform",
            `translate(${state.panX} ${state.panY}) scale(${state.scale})`
        );
    }

    function chooseAnchors(from, to) {
        const dx = to.centerX - from.centerX;
        const dy = to.centerY - from.centerY;

        if (Math.abs(dx) > Math.abs(dy)) {
            if (dx >= 0) {
                return { startX: from.rightX, startY: from.centerY, endX: to.leftX, endY: to.centerY, horizontal: true };
            }
            return { startX: from.leftX, startY: from.centerY, endX: to.rightX, endY: to.centerY, horizontal: true };
        }

        if (dy >= 0) {
            return { startX: from.centerX, startY: from.bottomY, endX: to.centerX, endY: to.topY, horizontal: false };
        }

        return { startX: from.centerX, startY: from.topY, endX: to.centerX, endY: to.bottomY, horizontal: false };
    }

    function edgePath(from, to) {
        const p = chooseAnchors(from, to);

        if (p.horizontal) {
            const bend = Math.max(40, Math.abs(p.endX - p.startX) * 0.35);
            return `M ${p.startX} ${p.startY}
                    C ${p.startX + (p.endX > p.startX ? bend : -bend)} ${p.startY},
                      ${p.endX - (p.endX > p.startX ? bend : -bend)} ${p.endY},
                      ${p.endX} ${p.endY}`;
        }

        const bend = Math.max(40, Math.abs(p.endY - p.startY) * 0.35);
        return `M ${p.startX} ${p.startY}
                C ${p.startX} ${p.startY + (p.endY > p.startY ? bend : -bend)},
                  ${p.endX} ${p.endY - (p.endY > p.startY ? bend : -bend)},
                  ${p.endX} ${p.endY}`;
    }

    function edgeRelated(edge, nodeId) {
        return edge.from === nodeId || edge.to === nodeId;
    }

    function renderDetailsPanel() {
        if (!detailsEl) return;

        if (!state.selectedNodeId) {
            detailsEl.classList.add("is-empty");
            detailsEl.innerHTML = `
                <div class="mv-details-inner">
                    <h2>Migration details</h2>
                    <p class="mv-details-placeholder">Click a migration node to inspect its operations.</p>
                </div>
            `;
            return;
        }

        const node = state.payload.nodes.find((item) => item.id === state.selectedNodeId);
        if (!node) {
            detailsEl.classList.add("is-empty");
            detailsEl.innerHTML = `
                <div class="mv-details-inner">
                    <h2>Migration details</h2>
                    <p class="mv-details-placeholder">No details available.</p>
                </div>
            `;
            return;
        }

        const operationsHtml = node.operations.length
        ? node.operations.map((op, index) => `
            <div class="mv-operation-card">
                <div class="mv-operation-title">${index + 1}. ${escapeHtml(op.type)}</div>
                <div class="mv-operation-description">
                    ${escapeHtml(op.description || "No description available.")}
                </div>
            </div>
        `).join("")
        : `<p class="mv-details-placeholder">This migration has no operations.</p>`;

        const dependencies = node.dependencies.length
            ? `<div class="mv-badge-row">${node.dependencies.map(dep => `<span class="mv-badge">${escapeHtml(dep)}</span>`).join("")}</div>`
            : `<p class="mv-details-placeholder">No dependencies.</p>`;

        const runBefore = node.run_before.length
            ? `<div class="mv-badge-row">${node.run_before.map(item => `<span class="mv-badge">${escapeHtml(item)}</span>`).join("")}</div>`
            : `<p class="mv-details-placeholder">None.</p>`;

        const replaces = node.replaces.length
            ? `<div class="mv-badge-row">${node.replaces.map(item => `<span class="mv-badge">${escapeHtml(item)}</span>`).join("")}</div>`
            : `<p class="mv-details-placeholder">None.</p>`;

        detailsEl.classList.remove("is-empty");
        detailsEl.innerHTML = `
            <div class="mv-details-inner">
                <h2>${escapeHtml(node.name)}</h2>
                <div class="mv-details-meta">
                    <div class="mv-details-meta-item"><strong>App:</strong> ${escapeHtml(node.app_label)}</div>
                    <div class="mv-details-meta-item"><strong>Initial:</strong> ${node.initial ? "Yes" : "No"}</div>
                    <div class="mv-details-meta-item"><strong>Operation count:</strong> ${node.operation_count}</div>
                    <div class="mv-details-meta-item"><strong>ID:</strong> ${escapeHtml(node.id)}</div>
                </div>

                <h3>Dependencies</h3>
                ${dependencies}

                <h3>Run before</h3>
                ${runBefore}

                <h3>Replaces</h3>
                ${replaces}

                <h3>Operations</h3>
                <div class="mv-operation-list">
                    ${operationsHtml}
                </div>
            </div>
        `;
    }



    function renderEdges() {
        edgesLayer.innerHTML = "";

        state.payload.edges.forEach((edge) => {
            const from = state.positions[edge.from];
            const to = state.positions[edge.to];
            if (!from || !to) return;

            const path = createSvgElement("path", {
                d: edgePath(from, to),
                class: `edge edge-${edge.type}`,
                "marker-end": "url(#edge-arrow)",
            });

            const active =
                (state.hoveredNodeId && edgeRelated(edge, state.hoveredNodeId)) ||
                (state.selectedNodeId && edgeRelated(edge, state.selectedNodeId));

            if (active) path.classList.add("edge-active");
            else if (state.hoveredNodeId || state.selectedNodeId) path.classList.add("edge-dim");

            edgesLayer.appendChild(path);
        });
    }

    function operationLabel(op, index) {
        return `${index + 1}. ${op.type}`;
    }

    function createText(x, y, className, text) {
        const el = createSvgElement("text", { x, y, class: className });
        el.textContent = text;
        return el;
    }

    function renderNodes() {
        nodesLayer.innerHTML = "";

        state.payload.nodes.forEach((node) => {
            const pos = state.positions[node.id];
            if (!pos) return;

            const group = createSvgElement("g", {
                class: "node",
                "data-node-id": node.id,
                transform: `translate(${pos.x} ${pos.y})`,
            });

            if (state.selectedNodeId === node.id) {
                group.classList.add("node-selected");
            } else if (state.selectedNodeId) {
                const connected = state.payload.edges.some(
                    (edge) =>
                        (edge.from === node.id && edge.to === state.selectedNodeId) ||
                        (edge.to === node.id && edge.from === state.selectedNodeId)
                );
                if (connected) group.classList.add("node-connected");
                else group.classList.add("node-dim");
            }

            group.appendChild(createSvgElement("rect", {
                x: 0,
                y: 0,
                width: pos.width,
                height: pos.height,
                rx: 16,
                ry: 16,
                class: "node-card",
            }));

            group.appendChild(createSvgElement("rect", {
                x: 0,
                y: 0,
                width: pos.width,
                height: CONFIG.headerHeight,
                rx: 16,
                ry: 16,
                class: "node-header",
                fill: "#334155",
            }));

            group.appendChild(createText(CONFIG.boxPadding, 22, "title", node.name));
            group.appendChild(createText(CONFIG.boxPadding, 40, "subtitle", node.app_label));

            let y = CONFIG.headerHeight + CONFIG.boxPadding + 12;
            group.appendChild(createText(CONFIG.boxPadding, y, "meta-line", `Initial: ${node.initial ? "Yes" : "No"}`));
            y += CONFIG.rowHeight + CONFIG.rowGap;
            group.appendChild(createText(CONFIG.boxPadding, y, "meta-line", `Dependencies: ${node.dependencies.length}`));
            y += CONFIG.rowHeight + CONFIG.rowGap;
            group.appendChild(createText(CONFIG.boxPadding, y, "meta-line", `Operations: ${node.operation_count}`));
            y += CONFIG.rowHeight + CONFIG.rowGap;

            node.operations.forEach((op, index) => {
                group.appendChild(createSvgElement("rect", {
                    x: 8,
                    y: y - 12,
                    width: pos.width - 16,
                    height: CONFIG.rowHeight,
                    rx: 6,
                    ry: 6,
                    class: "operation-row",
                }));
                group.appendChild(createText(CONFIG.boxPadding, y, "operation-line", operationLabel(op, index)));
                y += CONFIG.rowHeight + CONFIG.rowGap;
            });

            group.addEventListener("mouseenter", () => {
                state.hoveredNodeId = node.id;
                renderEdges();
            });

            group.addEventListener("mouseleave", () => {
                state.hoveredNodeId = null;
                renderEdges();
            });

            group.addEventListener("click", (event) => {
                event.stopPropagation();
                state.selectedNodeId = state.selectedNodeId === node.id ? null : node.id;
                renderAll();
            });

            group.addEventListener("mousedown", (event) => {
                if (event.button !== 0) return;

                const point = screenToSvg(event.clientX, event.clientY);
                state.draggingNodeId = node.id;
                state.dragOffsetX = point.x - pos.x;
                state.dragOffsetY = point.y - pos.y;
                group.classList.add("dragging");
                event.stopPropagation();
                event.preventDefault();
            });

            nodesLayer.appendChild(group);
        });
    }

    function renderAll() {
        enrichPositions();
        renderEdges();
        renderNodes();
        renderDetailsPanel();
    }

    function screenToSvg(clientX, clientY) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const transformed = pt.matrixTransform(svg.getScreenCTM().inverse());
        return {
            x: (transformed.x - state.panX) / state.scale,
            y: (transformed.y - state.panY) / state.scale,
        };
    }

    function fitCanvas(totalWidth, totalHeight) {
        svg.setAttribute("viewBox", `0 0 ${Math.max(1800, totalWidth)} ${Math.max(1200, totalHeight)}`);
        svg.setAttribute("width", "100%");
        svg.setAttribute("height", "100%");
    }

    function extractErrorMessage(payload) {
        const nonFieldErrors = payload.errors?.__all__;
        if (Array.isArray(nonFieldErrors) && nonFieldErrors.length > 0) {
            return nonFieldErrors[0].message;
        }
        return payload.message || "Unable to load migration graph.";
    }

    function renderGraph(payload) {

        if (payload.nodes.length === 0) {
            showToast("No migrations found for the selected filter.", "warning");
        }


        state.payload = payload;
        state.selectedNodeId = null;
        state.hoveredNodeId = null;

        if (appCountEl) appCountEl.textContent = payload.meta.app_count;
        if (migrationCountEl) migrationCountEl.textContent = payload.meta.migration_count;
        if (edgeCountEl) edgeCountEl.textContent = payload.meta.edge_count;

        clearSvg();
        buildCanvasSkeleton();

        const layout = computeInitialLayout(payload.nodes);
        state.positions = layout.positions;
        state.scale = 1;
        state.panX = 0;
        state.panY = 0;

        fitCanvas(layout.totalWidth, layout.totalHeight);
        applyViewportTransform();
        renderAll();
    }

    function fetchGraph() {
        const qs = buildQueryString(form);
        const url = qs ? `${window.MIGRATION_GRAPH_API_URL}?${qs}` : window.MIGRATION_GRAPH_API_URL;

        fetch(url)
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw { status: response.status, data };
                return data;
            })
            .then(renderGraph)
            .catch((error) => {
                console.error("Failed to fetch graph:", error);
                if (error.status === 400) showToast(extractErrorMessage(error.data), "warning");
                else showToast("Unable to load migration graph.");
            });
    }

    svg.addEventListener("mousedown", (event) => {
        if (event.button !== 0) return;
        if (event.target.closest(".node")) return;

        state.panning = true;
        state.panStartX = event.clientX - state.panX;
        state.panStartY = event.clientY - state.panY;
        svg.classList.add("is-panning");
    });

    window.addEventListener("mousemove", (event) => {
        if (state.draggingNodeId) {
            const point = screenToSvg(event.clientX, event.clientY);
            const pos = state.positions[state.draggingNodeId];
            pos.x = point.x - state.dragOffsetX;
            pos.y = point.y - state.dragOffsetY;
            renderAll();
            return;
        }

        if (state.panning) {
            state.panX = event.clientX - state.panStartX;
            state.panY = event.clientY - state.panStartY;
            applyViewportTransform();
        }
    });

    window.addEventListener("mouseup", () => {
        state.draggingNodeId = null;
        state.panning = false;
        svg.classList.remove("is-panning");
        document.querySelectorAll(".node.dragging").forEach((el) => el.classList.remove("dragging"));
    });

    svg.addEventListener("wheel", (event) => {
        event.preventDefault();

        const direction = event.deltaY > 0 ? -0.1 : 0.1;
        const nextScale = Math.min(CONFIG.zoomMax, Math.max(CONFIG.zoomMin, state.scale + direction));
        if (nextScale === state.scale) return;

        state.scale = nextScale;
        applyViewportTransform();
    }, { passive: false });

    svg.addEventListener("click", (event) => {
        if (!event.target.closest(".node")) {
            state.selectedNodeId = null;
            renderAll();
        }
    });

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const qs = buildQueryString(form);
        const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
        window.history.replaceState({}, "", newUrl);
        fetchGraph();
    });

    const toolbar = document.getElementById("viz-toolbar");
    if (toolbar) {
        toolbar.addEventListener("click", (event) => {
            const action = event.target.dataset.action;
            if (!action || !state.payload) return;

            if (action === "zoom-in") {
                state.scale = Math.min(CONFIG.zoomMax, state.scale + 0.1);
                applyViewportTransform();
            }

            if (action === "zoom-out") {
                state.scale = Math.max(CONFIG.zoomMin, state.scale - 0.1);
                applyViewportTransform();
            }

            if (action === "reset-layout") {
                const layout = computeInitialLayout(state.payload.nodes);
                state.positions = layout.positions;
                state.scale = 1;
                state.panX = 0;
                state.panY = 0;
                applyViewportTransform();
                renderAll();
            }
        });
    }

    fetchGraph();
})();