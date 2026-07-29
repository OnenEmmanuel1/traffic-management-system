-- Schema for TrafficFlow Traffic Management System
CREATE DATABASE IF NOT EXISTS traffic_management_system;
USE traffic_management_system;

-- Drop dependent tables first to avoid FK constraints
DROP TABLE IF EXISTS route_queries;
DROP TABLE IF EXISTS signal_states;
DROP TABLE IF EXISTS traffic_records;
DROP TABLE IF EXISTS road_segments;
DROP TABLE IF EXISTS intersection_configs;
DROP TABLE IF EXISTS intersections;
DROP TABLE IF EXISTS system_configs;
DROP TABLE IF EXISTS users;

-- 1. Users table
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'user', -- 'admin' or 'user'
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Intersections (Nodes in road network)
CREATE TABLE intersections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  x_coord DECIMAL(10, 2) NOT NULL,
  y_coord DECIMAL(10, 2) NOT NULL
);

-- 3. Road Segments (Edges in road network with capacity and travel time)
CREATE TABLE road_segments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  from_intersection_id INT NOT NULL,
  to_intersection_id INT NOT NULL,
  capacity INT NOT NULL,
  base_travel_time DECIMAL(10, 2) NOT NULL,
  FOREIGN KEY (from_intersection_id) REFERENCES intersections(id) ON DELETE CASCADE,
  FOREIGN KEY (to_intersection_id) REFERENCES intersections(id) ON DELETE CASCADE
);

-- 4. Traffic Records (Simulated periodic vehicle counts and congestion classification)
CREATE TABLE traffic_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  road_segment_id INT NOT NULL,
  vehicle_count INT NOT NULL,
  congestion_level VARCHAR(20) NOT NULL, -- 'Low', 'Moderate', 'High'
  recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (road_segment_id) REFERENCES road_segments(id) ON DELETE CASCADE
);

-- 5. Signal States (Real-time signal status per approach road)
CREATE TABLE signal_states (
  id INT AUTO_INCREMENT PRIMARY KEY,
  intersection_id INT NOT NULL,
  approach_road_segment_id INT NOT NULL,
  green_duration_seconds INT NOT NULL,
  current_phase VARCHAR(10) NOT NULL DEFAULT 'RED', -- 'GREEN' or 'RED'
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (intersection_id) REFERENCES intersections(id) ON DELETE CASCADE,
  FOREIGN KEY (approach_road_segment_id) REFERENCES road_segments(id) ON DELETE CASCADE
);

-- 6. Route Queries (History of Dijkstra shortest path runs)
CREATE TABLE route_queries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  source_intersection_id INT NOT NULL,
  destination_intersection_id INT NOT NULL,
  computed_path JSON NOT NULL,
  total_cost DECIMAL(10, 2) NOT NULL,
  queried_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (source_intersection_id) REFERENCES intersections(id) ON DELETE CASCADE,
  FOREIGN KEY (destination_intersection_id) REFERENCES intersections(id) ON DELETE CASCADE
);

-- 7. System Configs (Simulation limits, thresholds, loop speed)
CREATE TABLE system_configs (
  config_key VARCHAR(50) PRIMARY KEY,
  config_value VARCHAR(100) NOT NULL
);

-- 8. Intersection Configs (Base parameters for signal control timing per intersection)
CREATE TABLE intersection_configs (
  intersection_id INT PRIMARY KEY,
  base_green_seconds INT NOT NULL DEFAULT 30,
  min_green_seconds INT NOT NULL DEFAULT 10,
  max_green_seconds INT NOT NULL DEFAULT 90,
  FOREIGN KEY (intersection_id) REFERENCES intersections(id) ON DELETE CASCADE
);
