// Interactive Router SVG Map for Public Road User

document.addEventListener('DOMContentLoaded', () => {
  const svg = document.getElementById('tms-user-network-svg');
  if (!svg) return;

  const form = document.getElementById('tms-routing-form');
  const sourceSelect = document.getElementById('tms-source-select');
  const destinationSelect = document.getElementById('tms-destination-select');
  const routeDetails = document.getElementById('tms-route-details');

  let cachedIntersections = [];
  let cachedRoads = [];
  
  let selectedSourceId = null;
  let selectedDestinationId = null;
  let activePathSegments = []; // holds segment IDs in the active calculated path

  // Fetch initial state
  async function loadInitialNetwork() {
    try {
      const res = await fetch('/api/traffic/network-state').then(r => r.json());
      if (res.success) {
        cachedIntersections = res.intersections;
        cachedRoads = res.roads;
        renderMap();
      }
    } catch (err) {
      console.error('Failed to load traffic network state:', err);
    }
  }

  // Draw Map
  function renderMap() {
    svg.innerHTML = '';

    // Arrow markers for directed graphs
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    defs.innerHTML = `
      <marker id="arrow" viewBox="0 0 10 10" refX="28" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
      </marker>
    `;
    svg.appendChild(defs);

    const roadsGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    svg.appendChild(roadsGroup);

    const nodesGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    svg.appendChild(nodesGroup);

    const nodeMap = {};
    cachedIntersections.forEach(node => {
      nodeMap[node.id] = node;
    });

    // 1. Draw Road Segments (Edges)
    cachedRoads.forEach(road => {
      const fromNode = nodeMap[road.from_intersection_id];
      const toNode = nodeMap[road.to_intersection_id];

      if (!fromNode || !toNode) return;

      const x1 = parseFloat(fromNode.x_coord);
      const y1 = parseFloat(fromNode.y_coord);
      const x2 = parseFloat(toNode.x_coord);
      const y2 = parseFloat(toNode.y_coord);

      // Lane offsetting for dual pathways
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.sqrt(dx * dx + dy * dy);
      const offsetX = len > 0 ? (dy / len) * 6 : 0;
      const offsetY = len > 0 ? (-dx / len) * 6 : 0;

      const lx1 = x1 + offsetX;
      const ly1 = y1 + offsetY;
      const lx2 = x2 + offsetX;
      const ly2 = y2 + offsetY;

      // Base Track
      const track = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      track.setAttribute('x1', lx1);
      track.setAttribute('y1', ly1);
      track.setAttribute('x2', lx2);
      track.setAttribute('y2', ly2);
      track.setAttribute('class', 'tms-svg-edge-bg');
      roadsGroup.appendChild(track);

      // Congestion Color Overlay
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', lx1);
      line.setAttribute('y1', ly1);
      line.setAttribute('x2', lx2);
      line.setAttribute('y2', ly2);
      
      const level = (road.congestion_level || 'Low').toLowerCase();
      
      // Determine if this road is part of the highlighted route path
      const isHighlighted = activePathSegments.includes(road.id);
      
      line.setAttribute('class', `tms-svg-edge tms-${level} ${isHighlighted ? 'tms-path-highlight' : ''}`);
      line.setAttribute('marker-end', 'url(#arrow)');
      roadsGroup.appendChild(line);
    });

    // 2. Draw Intersections (Nodes)
    cachedIntersections.forEach(node => {
      const nx = parseFloat(node.x_coord);
      const ny = parseFloat(node.y_coord);

      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', nx);
      circle.setAttribute('cy', ny);
      circle.setAttribute('r', 13);
      
      // Class matching current selection
      let selectionClass = 'tms-svg-node';
      if (parseInt(node.id) === parseInt(selectedSourceId)) {
        selectionClass += ' tms-source';
      } else if (parseInt(node.id) === parseInt(selectedDestinationId)) {
        selectionClass += ' tms-destination';
      }
      circle.setAttribute('class', selectionClass);

      // Click to choose coordinates
      circle.addEventListener('click', () => {
        handleNodeClick(node.id);
      });

      nodesGroup.appendChild(circle);

      // Label Text
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', nx);
      text.setAttribute('y', ny - 20);
      text.setAttribute('class', 'tms-svg-node-text text-center');
      text.textContent = node.name.split(' (')[0];
      nodesGroup.appendChild(text);
    });
  }

  // Handle map node selections
  function handleNodeClick(nodeId) {
    if (!selectedSourceId) {
      selectedSourceId = nodeId;
      sourceSelect.value = nodeId;
    } else if (!selectedDestinationId && nodeId !== selectedSourceId) {
      selectedDestinationId = nodeId;
      destinationSelect.value = nodeId;
      // Auto submit query when both are filled
      calculateRoute();
    } else {
      // Reset choices
      selectedSourceId = nodeId;
      selectedDestinationId = null;
      activePathSegments = [];
      sourceSelect.value = nodeId;
      destinationSelect.value = '';
      routeDetails.innerHTML = `<p class="tms-text-muted">Origin selected. Click another intersection to set destination.</p>`;
    }
    renderMap();
  }

  // Update inputs if dropdown form changes manually
  sourceSelect.addEventListener('change', (e) => {
    selectedSourceId = e.target.value ? parseInt(e.target.value) : null;
    activePathSegments = [];
    renderMap();
  });

  destinationSelect.addEventListener('change', (e) => {
    selectedDestinationId = e.target.value ? parseInt(e.target.value) : null;
    activePathSegments = [];
    renderMap();
    if (selectedSourceId && selectedDestinationId) {
      calculateRoute();
    }
  });

  // Calculate route handler
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    calculateRoute();
  });

  async function calculateRoute() {
    const src = sourceSelect.value;
    const dest = destinationSelect.value;

    if (!src || !dest) {
      routeDetails.innerHTML = `<p class="tms-alert tms-alert-danger">Please choose both start and endpoint intersections.</p>`;
      return;
    }

    if (src === dest) {
      routeDetails.innerHTML = `<p class="tms-alert tms-alert-danger">Source and destination cannot be the same intersection.</p>`;
      return;
    }

    try {
      routeDetails.innerHTML = `<p class="tms-text-center">Calculating optimized Dijkstra pathway...</p>`;
      
      const res = await fetch('/api/traffic/route-query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: src, destination: dest })
      }).then(r => r.json());

      if (res.success) {
        const { result } = res;
        activePathSegments = result.segments.map(s => s.segmentId);
        renderMap();

        // Print details
        let listHtml = '';
        result.segments.forEach(s => {
          const fromName = cachedIntersections.find(n => n.id === s.from).name.split(' (')[0];
          const toName = cachedIntersections.find(n => n.id === s.to).name.split(' (')[0];
          
          listHtml += `
            <div class="tms-flex-row tms-justify-between tms-align-center tms-pb-sm" style="border-bottom: 1px solid var(--tms-color-border); padding: 8px 0;">
              <div>
                <p style="font-weight:600; font-size:0.85rem;">${fromName} &rarr; ${toName}</p>
                <p class="tms-text-muted" style="font-size:0.75rem;">Capacity: ${s.capacity} vehicles | Count: ${s.vehicleCount}</p>
              </div>
              <span class="tms-badge tms-badge-${s.congestionLevel.toLowerCase()}">${s.congestionLevel}</span>
            </div>
          `;
        });

        routeDetails.innerHTML = `
          <div class="tms-flex-column tms-gap-sm">
            <h4 style="color:var(--tms-color-primary);">Optimal Route Generated</h4>
            <div class="tms-flex-row tms-gap-md tms-mt-sm">
              <div class="tms-card" style="padding: 10px; flex: 1; text-align: center;">
                <span style="font-size: 0.75rem; font-weight:600; color:var(--tms-color-text-muted);">TRAVEL TIME</span>
                <strong style="font-size: 1.25rem;">${result.total_cost}s</strong>
              </div>
              <div class="tms-card" style="padding: 10px; flex: 1; text-align: center;">
                <span style="font-size: 0.75rem; font-weight:600; color:var(--tms-color-text-muted);">DELAY</span>
                <strong style="font-size: 1.25rem; color:${result.delay > 0 ? 'var(--tms-color-high)' : 'var(--tms-color-low)'};">+${result.delay}s</strong>
              </div>
            </div>
            
            <p class="tms-mt-sm" style="font-size:0.85rem;">
              <strong>Path:</strong> ${result.pathNames.join(' &rarr; ')}
            </p>
            
            <h5 class="tms-mt-md" style="font-size: 0.85rem; font-weight:700;">SEGMENT DETAILS</h5>
            <div class="tms-flex-column">${listHtml}</div>
          </div>
        `;
      } else {
        routeDetails.innerHTML = `<p class="tms-alert tms-alert-danger">${res.error}</p>`;
      }
    } catch (err) {
      console.error('Routing query failed:', err);
      routeDetails.innerHTML = `<p class="tms-alert tms-alert-danger">Connection to calculation node lost.</p>`;
    }
  }

  // Load network diagram
  loadInitialNetwork();
});
