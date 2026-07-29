# TrafficFlow

TrafficFlow is a production-ready Traffic Management System (TMS) prototype designed for selected intersections in Uyo, Nigeria. It features real-time traffic data simulation, dynamic congestion level classification, adaptive signal timing optimization, and congestion-aware path routing utilizing a custom implementation of Dijkstra's algorithm.

---

## Technical Stack
- **Backend:** Node.js + Express.js
- **Frontend:** EJS (Embedded JavaScript) templating with a unified flat CSS design system
- **Database:** MySQL 8.0 (utilizing parameterized query connections via `mysql2`)
- **Real-time Telemetry:** Socket.IO & SVG-based interactive graph visualizations
- **Containerization:** Docker Compose

---

## Project Structure
```
├── config/
│   └── db.js               # Database connection pool setup
├── engine/
│   └── tmsEngine.js        # Core business logic: Simulator, Congestion, Signals, Dijkstra
├── middleware/
│   └── auth.js             # Auth access control (Admin checks)
├── public/
│   ├── css/
│   │   └── style.css       # Flat design system styles (prefixed tms-*)
│   └── js/
│       ├── adminMap.js     # Live network SVG graph visualization loader
│       └── userMap.js      # Dijkstra path planner SVG rendering
├── routes/
│   ├── api/                # JSON REST API routes
│   │   ├── admin.js
│   │   ├── auth.js
│   │   └── traffic.js
│   └── pages/              # HTML/EJS rendering page controllers
│       ├── admin.js
│       ├── auth.js
│       └── roadUser.js
├── views/
│   ├── admin/              # Admin pages: Dashboard, Intersections, Roads, Settings, Reports
│   ├── auth/               # Access forms: Login, Register
│   ├── partials/           # Shared fragments: Header, Footer, Navbar, Sidebar
│   ├── public/             # Public pages: Index (Route Planner)
│   ├── 404.ejs
│   └── 500.ejs
├── .env.example            # Environment variables template
├── app.js                  # Central system bootstrap file
├── Dockerfile              # Node application container manifest
├── docker-compose.yml      # Multi-container setup file
├── schema.sql              # MySQL database structure creation file
└── seed.sql                # Default initial data seed file
```

---

## Core Algorithms & Logic

### 1. Traffic Data Simulation Module
The road network is represented as a directed graph where **intersections** are nodes and **road segments** are edges. The background simulation engine runs on a configurable loop (default: `15 seconds`) and generates randomized vehicle counts per segment between configurable min/max bounds:
$$\text{vehicle\_count} \in [\text{sim\_min\_vehicles}, \text{sim\_max\_vehicles}]$$
The simulated vehicle count is persisted in the `traffic_records` table on every tick.

### 2. Congestion Detection Module
Congestion is evaluated by calculating the ratio of current vehicle density to the road segment capacity:
$$\text{congestion\_ratio} = \frac{\text{current\_vehicle\_count}}{\text{capacity}}$$
This ratio is classified into levels based on thresholds defined in `system_configs`:
- **Low:** $\text{congestion\_ratio} < \text{threshold\_low\_mod}$ (Default: $< 0.35$)
- **Moderate:** $\text{threshold\_low\_mod} \le \text{congestion\_ratio} < \text{threshold\_mod\_high}$ (Default: $0.35$ to $0.75$)
- **High:** $\text{congestion\_ratio} \ge \text{threshold\_mod\_high}$ (Default: $\ge 0.75$)

### 3. Adaptive Signal Control Module
Instead of a fixed timer, each intersection dynamically allocates green light time to its entering approach road segments. The system runs a 1-second interval loop that tracks the active green approach countdown. When it expires, it selects the next approach in round-robin fashion, computes its new green duration using the formula:
$$\text{green\_duration} = \text{min\_green} + (\text{max\_green} - \text{min\_green}) \times \text{congestion\_ratio}$$
The values are kept bounded within $[\text{min\_green}, \text{max\_green}]$. Active signal phases are persisted in `signal_states` and streamed to the dashboard.

### 4. Route Optimization (Congestion-Aware Dijkstra)
When a road user queries a route from origin to destination, the system executes a native JavaScript implementation of Dijkstra's shortest-path algorithm. The edge weights representing travel cost are dynamically adjusted upward based on the real-time congestion levels:
$$\text{weight} = \text{base\_travel\_time} \times \left(1 + \text{congestion\_penalty\_factor} \times \text{congestion\_ratio}\right)$$
This formula automatically steers road users away from high-traffic channels in favor of open lanes, calculating exact travel times and delay figures.

---

## Getting Started

### Prerequisites
- Node.js (version 18+)
- MySQL server (if running locally without Docker)
- Alternatively: Docker Desktop installed

### Option A: Running with Docker Compose (Recommended)
1. Ensure Docker is running.
2. In the project root, run:
   ```bash
   docker-compose up --build
   ```
3. Docker will start the MySQL database, execute `schema.sql` and `seed.sql` to initialize tables, build the Node application, and map port `3000`.
4. Open [http://localhost:3000](http://localhost:3000) in your browser.

### Option B: Running Locally
1. Start your local MySQL database.
2. Create a database called `traffic_management_system` and run `schema.sql` and `seed.sql` inside it.
3. Create a `.env` file from `.env.example` and fill in your database credentials:
   ```env
   PORT=3000
   DB_HOST=127.0.0.1
   DB_USER=root
   DB_PASSWORD=yourpassword
   DB_NAME=traffic_management_system
   SESSION_SECRET=trafficflow_uyo_secret_key_2026
   ```
4. Install dependencies:
   ```bash
   npm install
   ```
5. Start the server:
   ```bash
   npm start
   ```
6. Access the dashboard: [http://localhost:3000](http://localhost:3000)

---

## Test Credentials
To access the Administrator Console:
- **Email:** `admin@traffic.uyo`
- **Password:** `admin123`
- **Role:** Administrator (configure intersections/roads, view telemetry diagram, adjust simulation bounds, export CSV reports).
