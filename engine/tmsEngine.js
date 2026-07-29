const db = require('../config/db');

// State tracking for background jobs
let simIntervalId = null;
let signalCycleIntervalId = null;
let lastSimIntervalSeconds = 15; // default

// In-memory countdown tracker for signal phases per intersection
// format: { intersectionId: { activeSegmentId: INT, remainingSeconds: INT } }
const signalTimers = {};

/**
 * Helper to fetch system settings from the database
 */
async function getSystemConfigs() {
  try {
    const [rows] = await db.query('SELECT config_key, config_value FROM system_configs');
    const configs = {};
    rows.forEach(r => {
      configs[r.config_key] = r.config_value;
    });
    return {
      sim_min_vehicles: parseInt(configs.sim_min_vehicles || '5'),
      sim_max_vehicles: parseInt(configs.sim_max_vehicles || '90'),
      sim_interval_seconds: parseInt(configs.sim_interval_seconds || '15'),
      threshold_low_mod: parseFloat(configs.threshold_low_mod || '0.35'),
      threshold_mod_high: parseFloat(configs.threshold_mod_high || '0.75'),
      congestion_penalty_factor: parseFloat(configs.congestion_penalty_factor || '2.5')
    };
  } catch (err) {
    console.error('Error reading system configs, using default fallbacks:', err.message);
    return {
      sim_min_vehicles: 5,
      sim_max_vehicles: 90,
      sim_interval_seconds: 15,
      threshold_low_mod: 0.35,
      threshold_mod_high: 0.75,
      congestion_penalty_factor: 2.5
    };
  }
}

/**
 * 1. Congestion Detection Algorithm
 * Computes ratio and maps to Low/Moderate/High
 */
function detectCongestion(vehicleCount, capacity, thresholdLow, thresholdHigh) {
  const ratio = capacity > 0 ? (vehicleCount / capacity) : 0;
  if (ratio < thresholdLow) {
    return 'Low';
  } else if (ratio < thresholdHigh) {
    return 'Moderate';
  } else {
    return 'High';
  }
}

/**
 * 2. Adaptive Signal Timing Calculator
 * Computes green light duration for an approach road segment based on congestion
 */
function calculateAdaptiveSignalTiming(congestionRatio, baseGreen, minGreen, maxGreen) {
  // Linear scale: higher congestion -> longer green phase
  const calculated = Math.round(minGreen + (maxGreen - minGreen) * congestionRatio);
  return Math.max(minGreen, Math.min(maxGreen, calculated));
}

/**
 * 3. Traffic Data Simulation Loop Step
 */
async function runSimulationStep(io) {
  try {
    const configs = await getSystemConfigs();
    
    // Get all road segments
    const [segments] = await db.query('SELECT id, capacity FROM road_segments');
    if (segments.length === 0) return;

    // Generate random vehicle count and detect congestion for each road segment
    for (const segment of segments) {
      // Simulate random count
      const range = configs.sim_max_vehicles - configs.sim_min_vehicles;
      const count = Math.max(0, Math.round(configs.sim_min_vehicles + Math.random() * range));
      
      // Calculate level
      const congestionLevel = detectCongestion(count, segment.capacity, configs.threshold_low_mod, configs.threshold_mod_high);

      // Insert record into traffic_records
      await db.query(
        'INSERT INTO traffic_records (road_segment_id, vehicle_count, congestion_level) VALUES (?, ?, ?)',
        [segment.id, count, congestionLevel]
      );
    }

    console.log(`[Simulator] Traffic state simulated for ${segments.length} segments.`);
    
    // Notify clients of updated data
    if (io) {
      // Fetch latest traffic data and send
      const [latest] = await db.query(`
        SELECT rs.*, tr.vehicle_count, tr.congestion_level, tr.recorded_at
        FROM road_segments rs
        LEFT JOIN (
          SELECT road_segment_id, vehicle_count, congestion_level, recorded_at
          FROM traffic_records
          WHERE id IN (SELECT MAX(id) FROM traffic_records GROUP BY road_segment_id)
        ) tr ON rs.id = tr.road_segment_id
      `);
      io.emit('trafficUpdate', latest);
    }
  } catch (err) {
    console.error('Error during simulation step:', err.message);
  }
}

/**
 * 4. Adaptive Signal Cycling Loop
 * Runs every second to manage countdown and cycle traffic lights per intersection
 */
async function runSignalCycleStep(io) {
  try {
    // 1. Get all intersections
    const [intersections] = await db.query('SELECT id, name FROM intersections');
    
    for (const intersection of intersections) {
      const intersectionId = intersection.id;

      // 2. Fetch approach roads (entering this intersection)
      const [approaches] = await db.query(
        'SELECT id, capacity FROM road_segments WHERE to_intersection_id = ?',
        [intersectionId]
      );
      if (approaches.length === 0) continue;

      // 3. Fetch current signal states stored in database
      const [dbStates] = await db.query(
        'SELECT id, approach_road_segment_id, green_duration_seconds, current_phase FROM signal_states WHERE intersection_id = ?',
        [intersectionId]
      );

      // If dbStates is empty, initialize them
      if (dbStates.length === 0) {
        // Create initial states: first approach is green, others red
        for (let i = 0; i < approaches.length; i++) {
          const app = approaches[i];
          const phase = i === 0 ? 'GREEN' : 'RED';
          await db.query(
            'INSERT INTO signal_states (intersection_id, approach_road_segment_id, green_duration_seconds, current_phase) VALUES (?, ?, ?, ?)',
            [intersectionId, app.id, 30, phase]
          );
        }
        continue;
      }

      // Check current in-memory timer status
      if (!signalTimers[intersectionId]) {
        // Find the currently GREEN approach in DB
        const greenState = dbStates.find(s => s.current_phase === 'GREEN') || dbStates[0];
        signalTimers[intersectionId] = {
          activeSegmentId: greenState.approach_road_segment_id,
          remainingSeconds: greenState.green_duration_seconds
        };
      }

      const stateTracker = signalTimers[intersectionId];
      stateTracker.remainingSeconds--;

      // Check if time expired for the active green phase
      if (stateTracker.remainingSeconds <= 0) {
        // Transition: select next approach to be green
        const activeIndex = approaches.findIndex(a => a.id === stateTracker.activeSegmentId);
        const nextIndex = (activeIndex + 1) % approaches.length;
        const nextApproach = approaches[nextIndex];

        // Fetch configs for this intersection
        const [configs] = await db.query(
          'SELECT base_green_seconds, min_green_seconds, max_green_seconds FROM intersection_configs WHERE intersection_id = ?',
          [intersectionId]
        );
        const iconfig = configs[0] || { base_green_seconds: 30, min_green_seconds: 10, max_green_seconds: 60 };

        // Fetch latest vehicle count for next approach road segment
        const [latestRecord] = await db.query(
          'SELECT vehicle_count FROM traffic_records WHERE road_segment_id = ? ORDER BY id DESC LIMIT 1',
          [nextApproach.id]
        );
        const count = latestRecord[0] ? latestRecord[0].vehicle_count : 0;
        const ratio = nextApproach.capacity > 0 ? (count / nextApproach.capacity) : 0;

        // Calculate dynamic green duration
        const newGreenDuration = calculateAdaptiveSignalTiming(
          ratio,
          iconfig.base_green_seconds,
          iconfig.min_green_seconds,
          iconfig.max_green_seconds
        );

        // Update database: set old green to RED, new green to GREEN
        await db.query(
          'UPDATE signal_states SET current_phase = "RED" WHERE intersection_id = ?',
          [intersectionId]
        );
        await db.query(
          'UPDATE signal_states SET current_phase = "GREEN", green_duration_seconds = ? WHERE intersection_id = ? AND approach_road_segment_id = ?',
          [newGreenDuration, intersectionId, nextApproach.id]
        );

        // Reset in-memory countdown tracker
        stateTracker.activeSegmentId = nextApproach.id;
        stateTracker.remainingSeconds = newGreenDuration;
        
        console.log(`[Signal] Intersection ${intersectionId} cycled: Road Segment ${nextApproach.id} is now GREEN for ${newGreenDuration}s.`);
      } else {
        // Update database countdown display (optional, or just update remaining time in database)
        // To avoid excessive SQL writes, we can write remaining seconds to signal_states if needed,
        // or just let clients query current green duration. Let's write it to db so it remains synchronized
        await db.query(
          'UPDATE signal_states SET green_duration_seconds = ? WHERE intersection_id = ? AND approach_road_segment_id = ?',
          [stateTracker.remainingSeconds, intersectionId, stateTracker.activeSegmentId]
        );
      }
    }

    // Broadcast signal update
    if (io) {
      const [allSignals] = await db.query(`
        SELECT ss.*, rs.from_intersection_id, rs.to_intersection_id
        FROM signal_states ss
        JOIN road_segments rs ON ss.approach_road_segment_id = rs.id
      `);
      io.emit('signalUpdate', allSignals);
    }

  } catch (err) {
    console.error('Error during signal cycle step:', err.message);
  }
}

/**
 * Main Initialization function
 */
function initEngine(io) {
  // Start simulation job
  getSystemConfigs().then(configs => {
    lastSimIntervalSeconds = configs.sim_interval_seconds;
    
    // Clear existing
    if (simIntervalId) clearInterval(simIntervalId);
    
    // Run initial tick and start loop
    runSimulationStep(io);
    simIntervalId = setInterval(() => {
      runSimulationStep(io);
    }, lastSimIntervalSeconds * 1000);

    console.log(`[Engine] Traffic Simulator initialized at ${lastSimIntervalSeconds}s interval.`);
  });

  // Start signal control cycle (runs every second for countdown timers)
  if (signalCycleIntervalId) clearInterval(signalCycleIntervalId);
  signalCycleIntervalId = setInterval(() => {
    runSignalCycleStep(io);
  }, 1000);
  
  console.log('[Engine] Adaptive Signal timing engine online (1s cycle check).');
}

/**
 * Re-trigger simulation interval dynamically if settings are changed
 */
function reloadSimulationInterval(io) {
  getSystemConfigs().then(configs => {
    if (configs.sim_interval_seconds !== lastSimIntervalSeconds) {
      console.log(`[Engine] Reloading simulation loop. Interval changing from ${lastSimIntervalSeconds}s to ${configs.sim_interval_seconds}s.`);
      lastSimIntervalSeconds = configs.sim_interval_seconds;
      if (simIntervalId) clearInterval(simIntervalId);
      simIntervalId = setInterval(() => {
        runSimulationStep(io);
      }, lastSimIntervalSeconds * 1000);
    }
  });
}

/**
 * 5. Dijkstra Shortest-Path Route Optimizer (Congestion-Aware)
 * Runs purely in native JS. Edge weight = base_travel_time * (1 + penalty * congestion_ratio)
 */
async function computeShortestPath(sourceId, destinationId) {
  // Fetch intersections (nodes)
  const [nodes] = await db.query('SELECT id, name FROM intersections');
  // Fetch roads (edges)
  const [edges] = await db.query('SELECT id, from_intersection_id, to_intersection_id, capacity, base_travel_time FROM road_segments');
  
  // Fetch latest traffic records to compute dynamic weights
  const [latestRecords] = await db.query(`
    SELECT road_segment_id, vehicle_count, congestion_level
    FROM traffic_records
    WHERE id IN (SELECT MAX(id) FROM traffic_records GROUP BY road_segment_id)
  `);

  const trafficMap = {};
  latestRecords.forEach(r => {
    trafficMap[r.road_segment_id] = {
      vehicle_count: r.vehicle_count,
      congestion_level: r.congestion_level
    };
  });

  // Get penalty factor
  const configs = await getSystemConfigs();
  const penaltyFactor = configs.congestion_penalty_factor;

  // Build Graph
  const graph = {};
  nodes.forEach(node => {
    graph[node.id] = [];
  });

  edges.forEach(edge => {
    const traffic = trafficMap[edge.id] || { vehicle_count: 0, congestion_level: 'Low' };
    const ratio = edge.capacity > 0 ? (traffic.vehicle_count / edge.capacity) : 0;
    
    // Weight formula
    const weight = parseFloat(edge.base_travel_time) * (1 + penaltyFactor * ratio);
    
    graph[edge.from_intersection_id].push({
      to: edge.to_intersection_id,
      weight: weight,
      baseWeight: parseFloat(edge.base_travel_time),
      segmentId: edge.id,
      vehicleCount: traffic.vehicle_count,
      congestionLevel: traffic.congestion_level,
      capacity: edge.capacity
    });
  });

  // Dijkstra's Algorithm
  const distances = {};
  const previous = {};
  const edgeDetails = {}; // track segments taken
  const unvisited = new Set();

  nodes.forEach(node => {
    distances[node.id] = Infinity;
    previous[node.id] = null;
    unvisited.add(node.id.toString());
  });

  distances[sourceId] = 0;

  while (unvisited.size > 0) {
    // Find node with minimum distance in unvisited set
    let minNode = null;
    unvisited.forEach(nodeId => {
      if (minNode === null || distances[nodeId] < distances[minNode]) {
        minNode = nodeId;
      }
    });

    if (minNode === null || distances[minNode] === Infinity) {
      break; // Destination is unreachable
    }

    if (parseInt(minNode) === parseInt(destinationId)) {
      break; // Reached target
    }

    unvisited.delete(minNode);

    // Update neighbors
    const neighbors = graph[minNode] || [];
    for (const neighbor of neighbors) {
      const neighborIdStr = neighbor.to.toString();
      if (!unvisited.has(neighborIdStr)) continue;

      const alt = distances[minNode] + neighbor.weight;
      if (alt < distances[neighbor.to]) {
        distances[neighbor.to] = alt;
        previous[neighbor.to] = minNode;
        edgeDetails[neighbor.to] = neighbor; // store the edge info
      }
    }
  }

  // Check if destination is reachable
  if (distances[destinationId] === Infinity) {
    return null; // Path doesn't exist
  }

  // Reconstruct path
  const path = [];
  const segmentsUsed = [];
  let current = destinationId;
  
  while (current !== null) {
    path.unshift(parseInt(current));
    const edgeInfo = edgeDetails[current];
    if (edgeInfo) {
      segmentsUsed.unshift({
        segmentId: edgeInfo.segmentId,
        from: parseInt(previous[current]),
        to: parseInt(current),
        weight: edgeInfo.weight,
        baseWeight: edgeInfo.baseWeight,
        vehicleCount: edgeInfo.vehicleCount,
        congestionLevel: edgeInfo.congestionLevel,
        capacity: edgeInfo.capacity
      });
    }
    current = previous[current];
  }

  // Map IDs to names for readability
  const nodeMap = {};
  nodes.forEach(n => { nodeMap[n.id] = n.name; });

  const pathNames = path.map(id => nodeMap[id]);

  // Aggregate values
  const totalCost = distances[destinationId];
  let baseCost = 0;
  segmentsUsed.forEach(s => { baseCost += s.baseWeight; });
  const delay = Math.max(0, totalCost - baseCost);

  // Log query history
  await db.query(
    'INSERT INTO route_queries (source_intersection_id, destination_intersection_id, computed_path, total_cost) VALUES (?, ?, ?, ?)',
    [sourceId, destinationId, JSON.stringify(path), totalCost]
  );

  return {
    path,
    pathNames,
    segments: segmentsUsed,
    total_cost: Math.round(totalCost),
    base_cost: Math.round(baseCost),
    delay: Math.round(delay),
    impactFactor: baseCost > 0 ? parseFloat((totalCost / baseCost).toFixed(2)) : 1.0
  };
}

module.exports = {
  initEngine,
  reloadSimulationInterval,
  detectCongestion,
  calculateAdaptiveSignalTiming,
  computeShortestPath,
  getSystemConfigs
};
