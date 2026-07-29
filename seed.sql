-- Seeding script for TrafficFlow Traffic Management System
USE traffic_management_system;

-- 1. Seed Default Admin User (Password is 'admin123')
INSERT INTO users (name, email, password_hash, role) VALUES
('Admin User', 'admin@traffic.uyo', '$2a$10$eSdbGt.EfWksBkxZe1yjCe1G22N8S8W6Hkt2pjMdNcu0xz.HE6DXO', 'admin');

-- 2. Seed Uyo Intersections (Nodes)
INSERT INTO intersections (id, name, x_coord, y_coord) VALUES
(1, 'Ibom Plaza (Center)', 400.00, 300.00),
(2, 'Itam Junction', 150.00, 120.00),
(3, 'Aka Road / Udo Udoma Avenue', 480.00, 500.00),
(4, 'Ikot Ekpene Road / Abak Road', 220.00, 380.00),
(5, 'Oron Road / Ring Road III', 680.00, 320.00),
(6, 'Nwaniba Road / Gibbs Street', 580.00, 160.00);

-- 3. Seed Uyo Road Segments (Edges)
-- capacity is number of vehicles, base_travel_time is base travel cost in seconds
INSERT INTO road_segments (id, from_intersection_id, to_intersection_id, capacity, base_travel_time) VALUES
(1, 2, 1, 120, 130.00), -- Itam to Plaza
(2, 1, 2, 120, 130.00), -- Plaza to Itam
(3, 1, 3, 100, 150.00), -- Plaza to Aka
(4, 3, 1, 100, 150.00), -- Aka to Plaza
(5, 4, 1, 80, 60.00),   -- Abak to Plaza
(6, 1, 4, 80, 60.00),   -- Plaza to Abak
(7, 1, 5, 110, 180.00), -- Plaza to Oron
(8, 5, 1, 110, 180.00), -- Oron to Plaza
(9, 1, 6, 90, 80.00),   -- Plaza to Nwaniba
(10, 6, 1, 90, 80.00),  -- Nwaniba to Plaza
(11, 3, 5, 150, 200.00),-- Aka to Oron
(12, 5, 3, 150, 200.00),-- Oron to Aka
(13, 2, 4, 100, 100.00),-- Itam to Abak
(14, 4, 2, 100, 100.00);-- Abak to Itam

-- 4. Seed Intersection Configs (Base parameters for adaptive timing per intersection)
INSERT INTO intersection_configs (intersection_id, base_green_seconds, min_green_seconds, max_green_seconds) VALUES
(1, 30, 10, 60),
(2, 30, 10, 50),
(3, 30, 10, 50),
(4, 30, 10, 55),
(5, 30, 10, 50),
(6, 30, 10, 45);

-- 5. Seed Signal States (Approach roads entering each intersection)
-- Intersection 1: Approach road_segments are 1, 4, 5, 8, 10
INSERT INTO signal_states (intersection_id, approach_road_segment_id, green_duration_seconds, current_phase) VALUES
(1, 1, 30, 'GREEN'),
(1, 4, 30, 'RED'),
(1, 5, 30, 'RED'),
(1, 8, 30, 'RED'),
(1, 10, 30, 'RED');

-- Intersection 2: Approach road_segments are 2, 14
INSERT INTO signal_states (intersection_id, approach_road_segment_id, green_duration_seconds, current_phase) VALUES
(2, 2, 30, 'GREEN'),
(2, 14, 30, 'RED');

-- Intersection 3: Approach road_segments are 3, 12
INSERT INTO signal_states (intersection_id, approach_road_segment_id, green_duration_seconds, current_phase) VALUES
(3, 3, 30, 'GREEN'),
(3, 12, 30, 'RED');

-- Intersection 4: Approach road_segments are 6, 13
INSERT INTO signal_states (intersection_id, approach_road_segment_id, green_duration_seconds, current_phase) VALUES
(4, 6, 30, 'GREEN'),
(4, 13, 30, 'RED');

-- Intersection 5: Approach road_segments are 7, 11
INSERT INTO signal_states (intersection_id, approach_road_segment_id, green_duration_seconds, current_phase) VALUES
(5, 7, 30, 'GREEN'),
(5, 11, 30, 'RED');

-- Intersection 6: Approach road_segment is 9
INSERT INTO signal_states (intersection_id, approach_road_segment_id, green_duration_seconds, current_phase) VALUES
(6, 9, 30, 'GREEN');

-- 6. Seed System Configs (Simulation controls and congestion thresholds)
INSERT INTO system_configs (config_key, config_value) VALUES
('sim_min_vehicles', '5'),
('sim_max_vehicles', '90'),
('sim_interval_seconds', '15'),
('threshold_low_mod', '0.35'), -- Ratio < 0.35 = Low
('threshold_mod_high', '0.75'),-- 0.35 <= Ratio < 0.75 = Moderate, Ratio >= 0.75 = High
('congestion_penalty_factor', '2.5'); -- Dijkstra penalty multiplier: time * (1 + penalty * ratio)
