// Live Road Network SVG Visualizer for Admin Dashboard - Dark Console Theme

document.addEventListener('DOMContentLoaded', () => {
  const svg = document.getElementById('tms-network-svg');
  if (!svg) return;

  const infoPanel = document.getElementById('tms-info-panel-content');

  // HUD element bindings
  const hudVehicles = document.getElementById('hud-active-vehicles');
  const hudCongestionPct = document.getElementById('hud-congestion-pct');
  const hudCongestionBadge = document.getElementById('hud-congestion-badge');
  const hudAlertsFeed = document.getElementById('hud-alerts-feed');
  const hudFlowBars = document.getElementById('hud-traffic-flow-bars');
  
  // Donut chart elements
  const donutHigh = document.getElementById('donut-high');
  const donutMod = document.getElementById('donut-mod');
  const donutLow = document.getElementById('donut-low');
  const donutCenterText = document.getElementById('donut-center-text');
  
  const lblLow = document.getElementById('hud-donut-low-lbl');
  const lblMod = document.getElementById('hud-donut-mod-lbl');
  const lblHigh = document.getElementById('hud-donut-high-lbl');

  // Cache network elements
  let cachedIntersections = [];
  let cachedRoads = [];
  let cachedSignals = [];

  // Polling fetch helper
  async function fetchNetworkState() {
    try {
      const [netRes, sigRes] = await Promise.all([
        fetch('/api/traffic/network-state').then(r => r.json()),
        fetch('/api/traffic/signals').then(r => r.json())
      ]);

      if (netRes.success && sigRes.success) {
        cachedIntersections = netRes.intersections;
        cachedRoads = netRes.roads;
        cachedSignals = sigRes.signals;
        
        renderMap();
        updateHUDWidgets();
      }
    } catch (err) {
      console.error('Error fetching live map state:', err);
    }
  }

  function renderMap() {
    // Clear SVG
    svg.innerHTML = '';

    // Create defs for arrow heads
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    defs.innerHTML = `
      <marker id="arrow" viewBox="0 0 10 10" refX="28" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
      </marker>
    `;
    svg.appendChild(defs);

    // Group for roads (rendered first)
    const roadsGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    roadsGroup.setAttribute('id', 'roads-group');
    svg.appendChild(roadsGroup);

    // Group for nodes
    const nodesGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    nodesGroup.setAttribute('id', 'nodes-group');
    svg.appendChild(nodesGroup);

    // Helper map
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

      // Slightly offset parallel lanes to prevent overlap
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.sqrt(dx * dx + dy * dy);
      const offsetX = len > 0 ? (dy / len) * 7 : 0;
      const offsetY = len > 0 ? (-dx / len) * 7 : 0;

      const lx1 = x1 + offsetX;
      const ly1 = y1 + offsetY;
      const lx2 = x2 + offsetX;
      const ly2 = y2 + offsetY;

      // Draw background segment track (dark grey lane)
      const track = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      track.setAttribute('x1', lx1);
      track.setAttribute('y1', ly1);
      track.setAttribute('x2', lx2);
      track.setAttribute('y2', ly2);
      track.setAttribute('class', 'tms-svg-edge-bg');
      roadsGroup.appendChild(track);

      // Draw live congestion lane overlay
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', lx1);
      line.setAttribute('y1', ly1);
      line.setAttribute('x2', lx2);
      line.setAttribute('y2', ly2);
      
      const level = (road.congestion_level || 'Low').toLowerCase();
      line.setAttribute('class', `tms-svg-edge tms-${level}`);
      line.setAttribute('marker-end', 'url(#arrow)');
      
      // Hover properties
      line.style.cursor = 'pointer';
      line.addEventListener('click', () => {
        showRoadInfo(road, fromNode, toNode);
      });
      roadsGroup.appendChild(line);

      // Value label bubble
      const mx = (lx1 + lx2) / 2;
      const my = (ly1 + ly2) / 2;

      const labelRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      labelRect.setAttribute('x', mx - 18);
      labelRect.setAttribute('y', my - 8);
      labelRect.setAttribute('width', 36);
      labelRect.setAttribute('height', 15);
      labelRect.setAttribute('class', 'tms-svg-edge-label-bg');
      roadsGroup.appendChild(labelRect);

      const labelText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      labelText.setAttribute('x', mx);
      labelText.setAttribute('y', my + 3);
      labelText.setAttribute('class', 'tms-svg-text');
      labelText.textContent = `${road.vehicle_count}v`;
      roadsGroup.appendChild(labelText);
    });

    // 2. Draw Intersections (Nodes) & Signals
    cachedIntersections.forEach(node => {
      const nx = parseFloat(node.x_coord);
      const ny = parseFloat(node.y_coord);

      // Node pin ring (glowing style)
      const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      ring.setAttribute('cx', nx);
      ring.setAttribute('cy', ny);
      ring.setAttribute('r', 16);
      ring.setAttribute('fill', 'none');
      ring.setAttribute('stroke', 'rgba(59, 130, 246, 0.15)');
      ring.setAttribute('stroke-width', '4');
      nodesGroup.appendChild(ring);

      // Node dot
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', nx);
      circle.setAttribute('cy', ny);
      circle.setAttribute('r', 11);
      circle.setAttribute('class', 'tms-svg-node');
      circle.addEventListener('click', () => {
        showIntersectionInfo(node);
      });
      nodesGroup.appendChild(circle);

      // Text label above
      const nameText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      nameText.setAttribute('x', nx);
      nameText.setAttribute('y', ny - 22);
      nameText.setAttribute('class', 'tms-svg-node-text');
      nameText.textContent = node.name.split(' (')[0];
      nodesGroup.appendChild(nameText);

      // Draw signal lights positioning along incoming approaches
      const mySignals = cachedSignals.filter(s => s.intersection_id === node.id);
      mySignals.forEach(sig => {
        const incomingRoad = cachedRoads.find(r => r.id === sig.approach_road_segment_id);
        if (!incomingRoad) return;

        const fromNode = nodeMap[incomingRoad.from_intersection_id];
        if (!fromNode) return;

        const rdx = parseFloat(fromNode.x_coord) - nx;
        const rdy = parseFloat(fromNode.y_coord) - ny;
        const rlen = Math.sqrt(rdx * rdx + rdy * rdy);
        
        const dotX = nx + (rdx / rlen) * 22;
        const dotY = ny + (rdy / rlen) * 22;

        const light = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        light.setAttribute('cx', dotX);
        light.setAttribute('cy', dotY);
        light.setAttribute('class', `tms-svg-signal-light ${sig.current_phase === 'GREEN' ? 'tms-signal-green' : 'tms-signal-red'}`);
        
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = `Approach road segment #${incomingRoad.id} - ${sig.current_phase} (${sig.green_duration_seconds}s remaining)`;
        light.appendChild(title);
        
        nodesGroup.appendChild(light);
      });
    });
  }

  // Update Left and Right Sidebar telemetry info slots
  function updateHUDWidgets() {
    if (cachedRoads.length === 0) return;

    // 1. Active vehicles count (total count across all segments)
    let totalVehicles = 0;
    let totalRatioSum = 0;
    
    let lowCount = 0;
    let modCount = 0;
    let highCount = 0;

    cachedRoads.forEach(road => {
      totalVehicles += road.vehicle_count;
      totalRatioSum += road.capacity > 0 ? (road.vehicle_count / road.capacity) : 0;
      
      const lvl = (road.congestion_level || 'Low').toLowerCase();
      if (lvl === 'high') highCount++;
      else if (lvl === 'moderate') modCount++;
      else lowCount++;
    });

    if (hudVehicles) {
      hudVehicles.textContent = totalVehicles.toLocaleString();
    }

    // 2. Average network congestion level
    const avgRatio = totalRatioSum / cachedRoads.length;
    const avgPct = Math.min(100, Math.round(avgRatio * 100));
    
    if (hudCongestionPct) {
      hudCongestionPct.textContent = `${avgPct}%`;
    }

    // Update congestion level badge colors based on saturation
    if (hudCongestionBadge) {
      hudCongestionBadge.className = 'tms-icon-badge';
      if (avgPct >= 75) {
        hudCongestionBadge.classList.add('tms-icon-badge-danger');
      } else if (avgPct >= 35) {
        hudCongestionBadge.classList.add('tms-icon-badge-warning');
      } else {
        hudCongestionBadge.classList.add('tms-icon-badge-success');
      }
    }

    // 3. Populate Recent Alerts Feed
    if (hudAlertsFeed) {
      // Find all congested segments (High or Moderate)
      const alertRoads = cachedRoads.filter(r => r.congestion_level !== 'Low');
      
      if (alertRoads.length === 0) {
        hudAlertsFeed.innerHTML = `
          <div class="tms-d-flex tms-align-center tms-gap-sm" style="font-size:0.75rem; padding: 10px 0; color:var(--tms-color-text-muted);">
            <span class="tms-alert-dot tms-alert-dot-green"></span>
            <span>All road segments are running at normal capacity.</span>
          </div>
        `;
      } else {
        // Sort alerts by vehicle count descending
        alertRoads.sort((a, b) => b.vehicle_count - a.vehicle_count);
        
        let alertsHtml = '';
        alertRoads.slice(0, 4).forEach(r => {
          const isRed = r.congestion_level === 'High';
          const fromName = cachedIntersections.find(n => n.id === r.from_intersection_id)?.name.split(' (')[0] || 'Node';
          const toName = cachedIntersections.find(n => n.id === r.to_intersection_id)?.name.split(' (')[0] || 'Node';
          
          alertsHtml += `
            <div class="tms-alert-feed-item">
              <span class="tms-alert-dot ${isRed ? 'tms-alert-dot-red' : 'tms-alert-dot-amber'}"></span>
              <div style="font-size: 0.75rem; line-height: 1.3;">
                <strong style="color: #fff;">${isRed ? 'Heavy Congestion' : 'Accident / Slow Traffic'}</strong>
                <p style="color:var(--tms-color-text-muted); font-size:0.7rem;">${fromName} &rarr; ${toName}</p>
              </div>
            </div>
          `;
        });
        hudAlertsFeed.innerHTML = alertsHtml;
      }
    }

    // 4. Populate top 2 busiest road progress load bars
    if (hudFlowBars) {
      const sortedRoads = [...cachedRoads].sort((a, b) => b.vehicle_count - a.vehicle_count);
      let progressHtml = '';
      
      sortedRoads.slice(0, 2).forEach(r => {
        const fromName = cachedIntersections.find(n => n.id === r.from_intersection_id)?.name.split(' (')[0] || 'Node';
        const toName = cachedIntersections.find(n => n.id === r.to_intersection_id)?.name.split(' (')[0] || 'Node';
        const ratio = r.capacity > 0 ? (r.vehicle_count / r.capacity) : 0;
        const pct = Math.min(100, Math.round(ratio * 100));

        progressHtml += `
          <div style="font-size: 0.75rem;">
            <div class="tms-d-flex tms-justify-between" style="font-size:0.7rem; color:var(--tms-color-text-muted); margin-bottom: 2px;">
              <span>${fromName} &rarr; ${toName}</span>
              <strong style="color:#fff;">${pct}%</strong>
            </div>
            <div class="tms-flow-track">
              <div class="tms-flow-fill ${pct >= 75 ? 'tms-flow-fill-orange' : ''}" style="width: ${pct}%;"></div>
            </div>
          </div>
        `;
      });
      hudFlowBars.innerHTML = progressHtml;
    }

    // 5. Update SVG Donut distribution chart
    const totalCount = lowCount + modCount + highCount;
    if (totalCount > 0) {
      const highPct = Math.round((highCount / totalCount) * 100);
      const modPct = Math.round((modCount / totalCount) * 100);
      const lowPct = 100 - (highPct + modPct);

      // Dash offset calculations
      // circle perimeter = 100 (r = 15.915)
      donutHigh.setAttribute('stroke-dasharray', `${highPct} 100`);
      donutHigh.setAttribute('stroke-dashoffset', '0');

      donutMod.setAttribute('stroke-dasharray', `${modPct} 100`);
      donutMod.setAttribute('stroke-dashoffset', `-${highPct}`);

      donutLow.setAttribute('stroke-dasharray', `${lowPct} 100`);
      donutLow.setAttribute('stroke-dashoffset', `-${highPct + modPct}`);

      // Display center percentage label
      donutCenterText.textContent = `${highPct + modPct}%`;
      
      // Update Legend Counts
      lblLow.textContent = lowCount;
      lblMod.textContent = modCount;
      lblHigh.textContent = highCount;
    }

    // Populate Junction Status (CTECC-style)
    const cteccList = document.getElementById('ctecc-signals-list');
    if (cteccList && cachedIntersections.length > 0) {
      let cteccHtml = '';
      cachedIntersections.forEach(node => {
        const mySignals = cachedSignals.filter(s => s.intersection_id === node.id);
        const hasGreen = mySignals.some(s => s.current_phase === 'GREEN');
        const statusText = hasGreen ? 'Green Phase' : 'Red Phase';
        const badgeClass = hasGreen ? 'tms-badge-low' : 'tms-badge-high';
        
        cteccHtml += `
          <div class="tms-d-flex tms-justify-between tms-align-center" style="font-size: 0.75rem; padding: 4px 0; border-bottom: 1px solid var(--tms-color-border);">
            <span style="font-weight: 600; color: var(--tms-color-text-main);">${node.name.split(' (')[0]}</span>
            <span class="tms-badge ${badgeClass}" style="font-size: 0.65rem; padding: 2px 6px; font-weight: 700; border-radius: 4px;">
              ${statusText}
            </span>
          </div>
        `;
      });
      cteccList.innerHTML = cteccHtml;
    }
  }

  function showRoadInfo(road, fromNode, toNode) {
    if (!infoPanel) return;
    const ratio = road.capacity > 0 ? (road.vehicle_count / road.capacity) : 0;
    const percent = Math.round(ratio * 100);
    const trafficSignal = cachedSignals.find(s => s.approach_road_segment_id === road.id);
    
    let signalHtml = `<p style="font-size:0.75rem; color:var(--tms-color-text-muted);">Approach Light: N/A</p>`;
    if (trafficSignal) {
      signalHtml = `
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 4px 0; border-bottom: 1px dashed var(--tms-color-border);">
          <span>Approach Light Phase:</span>
          <span class="tms-badge tms-badge-${trafficSignal.current_phase.toLowerCase() === 'green' ? 'green' : 'red'}">
            ${trafficSignal.current_phase}
          </span>
        </div>
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 4px 0;">
          <span>Green Timer Countdown:</span>
          <strong style="color:#fff;">${trafficSignal.green_duration_seconds}s remaining</strong>
        </div>
      `;
    }

    infoPanel.innerHTML = `
      <div class="tms-flex-column" style="gap: 8px;">
        <h4 style="font-size: 0.85rem; font-weight: 700; color: var(--tms-color-primary);">Road Way #${road.id} Details</h4>
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 4px 0; border-bottom: 1px dashed var(--tms-color-border);">
          <span>Connection:</span>
          <span style="color:#fff; font-weight:600;">${fromNode.name.split(' (')[0]} &rarr; ${toNode.name.split(' (')[0]}</span>
        </div>
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 4px 0; border-bottom: 1px dashed var(--tms-color-border);">
          <span>Live Vehicle Count:</span>
          <strong style="color:#fff;">${road.vehicle_count} vehicles</strong>
        </div>
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 4px 0; border-bottom: 1px dashed var(--tms-color-border);">
          <span>Road Capacity limit:</span>
          <span style="color:var(--tms-color-text-muted);">${road.capacity} max</span>
        </div>
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 4px 0; border-bottom: 1px dashed var(--tms-color-border);">
          <span>Congestion saturation:</span>
          <strong style="color:#fff;">${percent}%</strong>
        </div>
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 4px 0; border-bottom: 1px dashed var(--tms-color-border);">
          <span>Level classification:</span>
          <span class="tms-badge tms-badge-${road.congestion_level.toLowerCase()}">
            ${road.congestion_level}
          </span>
        </div>
        ${signalHtml}
      </div>
    `;
  }

  function showIntersectionInfo(node) {
    if (!infoPanel) return;
    
    const mySignals = cachedSignals.filter(s => s.intersection_id === node.id);
    let approachesHtml = '';

    mySignals.forEach(sig => {
      const road = cachedRoads.find(r => r.id === sig.approach_road_segment_id);
      const fromName = road ? cachedIntersections.find(n => n.id === road.from_intersection_id)?.name || 'Unknown' : 'Unknown';
      
      approachesHtml += `
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 6px 0; border-bottom: 1px solid var(--tms-color-border);">
          <span>Approach Road #${sig.approach_road_segment_id} (${fromName.split(' (')[0]})</span>
          <div class="tms-d-flex tms-align-center" style="gap:10px;">
            <span class="tms-badge tms-badge-${sig.current_phase.toLowerCase() === 'green' ? 'green' : 'red'}">
              ${sig.current_phase}
            </span>
            <strong style="color:#fff; min-width:25px; text-align:right;">${sig.green_duration_seconds}s</strong>
          </div>
        </div>
      `;
    });

    infoPanel.innerHTML = `
      <div class="tms-flex-column" style="gap: 8px;">
        <h4 style="font-size: 0.85rem; font-weight: 700; color: var(--tms-color-primary);">Node #${node.id} Intersection Monitor</h4>
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 4px 0; border-bottom: 1px dashed var(--tms-color-border);">
          <span>Intersection Name:</span>
          <span style="color:#fff; font-weight:600;">${node.name}</span>
        </div>
        <div class="tms-d-flex tms-align-center tms-justify-between" style="font-size:0.75rem; padding: 4px 0; border-bottom: 1px dashed var(--tms-color-border);">
          <span>Map Grid position:</span>
          <span style="color:var(--tms-color-text-muted);">X: ${node.x_coord} | Y: ${node.y_coord}</span>
        </div>
        <div style="font-size: 0.75rem; font-weight: 700; margin-top: 5px; color:#fff;">Approach Signals Status:</div>
        <div class="tms-flex-column">${approachesHtml || '<div style="font-size:0.7rem; color:var(--tms-color-text-muted);">No approach segments mapped.</div>'}</div>
      </div>
    `;
  }

  // Load immediately and poll details
  fetchNetworkState();
  setInterval(fetchNetworkState, 5000);
});
