const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Data file paths
const EMPLOYEES_FILE = path.join(__dirname, 'data', 'employees.json');
const SETTINGS_FILE = path.join(__dirname, 'data', 'settings.json');

// Load data from files
function loadEmployees() {
  try {
    const data = fs.readFileSync(EMPLOYEES_FILE, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    console.error('Error loading employees:', e);
    return {};
  }
}

function loadSettings() {
  try {
    const data = fs.readFileSync(SETTINGS_FILE, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    console.error('Error loading settings:', e);
    return {
      gatewayIp: "192.168.1.1",
      gatewaySsid: "Office Wi-Fi",
      waitingTimeSeconds: 120,
      systemActive: true
    };
  }
}

// Save data to files
function saveEmployees(data) {
  fs.writeFileSync(EMPLOYEES_FILE, JSON.stringify(data, null, 2));
}

function saveSettings(data) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(data, null, 2));
}

// Validate single IP or CIDR notation
function isValidIpOrCidr(value) {
  if (!value || typeof value !== 'string') return false;

  // Check for CIDR
  if (value.includes('/')) {
    const [ipPart, prefixPart] = value.split('/');
    if (!ipPart || !prefixPart) return false;

    const prefix = parseInt(prefixPart, 10);
    if (isNaN(prefix) || prefix < 0 || prefix > 32) return false;

    const parts = ipPart.split('.');
    if (parts.length !== 4) return false;
    return parts.every(part => {
      const num = parseInt(part, 10);
      return !isNaN(num) && num >= 0 && num <= 255;
    });
  }

  // Check single IP
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  return parts.every(part => {
    const num = parseInt(part, 10);
    return !isNaN(num) && num >= 0 && num <= 255;
  });
}

// In-memory storage (synced with files)
let employees = loadEmployees();
let globalSettings = loadSettings();

// Helper to trigger webhooks
async function triggerWebhook(url, description) {
  if (!url || url.trim() === '') {
    return;
  }
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timestamp: Date.now() })
    });
    console.log(`[WEBHOOK] ${description} triggered: ${url}`);
  } catch (e) {
    console.error(`[WEBHOOK] Failed to trigger ${description}:`, e);
  }
}

// Timer to check for timeouts (runs every second)
setInterval(() => {
  if (!globalSettings.systemActive) return;

  const now = Date.now();
  for (const [username, employee] of Object.entries(employees)) {
    if (employee.status === 'PRESENT' && employee.lastHeartbeat) {
      const timeSinceHeartbeat = (now - employee.lastHeartbeat) / 1000;
      if (timeSinceHeartbeat > globalSettings.waitingTimeSeconds) {
        // Transition to BREAK
        employee.previousStatus = employee.status;
        employee.status = 'BREAK';
        saveEmployees(employees);
        console.log(`[TIMEOUT] ${username} transitioned to BREAK`);
        // Trigger break webhook
        triggerWebhook(employee.breakUrl, 'Break');
      }
    }
  }
}, 1000);

// Login endpoint
app.post('/login', (req, res) => {
  const { username, password } = req.body;
  console.log(`[LOGIN] Attempt from username: ${username}`);
  
  if (!username || !password) {
    return res.status(400).json({ success: false, message: "Username and password are required" });
  }

  const employee = employees[username];
  if (!employee || employee.password !== password) {
    console.log(`[LOGIN] Failed for username: ${username}`);
    return res.status(401).json({ success: false, message: "Invalid credentials" });
  }

  console.log(`[LOGIN] Success for username: ${username}`);
    res.json({
      success: true,
      employeeName: employee.name,
      gatewayIp: globalSettings.gatewayIp,
      gatewaySsid: globalSettings.gatewaySsid,
      systemActive: globalSettings.systemActive
    });
});

// Get global settings
app.get('/settings', (req, res) => {
  res.json(globalSettings);
});

// Update global settings
app.put('/settings', (req, res) => {
  const { gatewayIp, gatewaySsid, waitingTimeSeconds, systemActive } = req.body;
  
  if (gatewayIp !== undefined) {
    if (!isValidIpOrCidr(gatewayIp)) {
      return res.status(400).json({ success: false, message: "Invalid gateway IP or CIDR format. Use e.g. 192.168.1.1 or 103.87.214.0/24" });
    }
    globalSettings.gatewayIp = gatewayIp;
    console.log(`[SETTINGS] Updated gateway IP to: ${gatewayIp}`);
  }
  
  if (gatewaySsid !== undefined) {
    globalSettings.gatewaySsid = gatewaySsid;
    console.log(`[SETTINGS] Updated gateway SSID to: ${gatewaySsid}`);
  }
  
  if (waitingTimeSeconds !== undefined) {
    globalSettings.waitingTimeSeconds = Number(waitingTimeSeconds);
    console.log(`[SETTINGS] Updated waiting time to: ${waitingTimeSeconds} seconds`);
  }

  if (systemActive !== undefined) {
    globalSettings.systemActive = Boolean(systemActive);
    console.log(`[SETTINGS] System active set to: ${systemActive}`);
  }
  
  saveSettings(globalSettings);
  res.json(globalSettings);
});

// Heartbeat endpoint
app.post('/heartbeat', (req, res) => {
  const { username } = req.body;
  
  if (!username) {
    return res.status(400).json({ success: false, message: "Username is required" });
  }

  if (!globalSettings.systemActive) {
    return res.json({ success: true, status: employees[username]?.status || 'IDLE', systemActive: false });
  }

  if (employees[username]) {
    const employee = employees[username];
    employee.lastHeartbeat = Date.now();
    
    if (employee.status !== 'PRESENT') {
      // Transition to PRESENT
      employee.previousStatus = employee.status;
      employee.status = 'PRESENT';
      console.log(`[HEARTBEAT] ${username} transitioned to PRESENT`);
      // Trigger present webhook
      triggerWebhook(employee.presentUrl, 'Present');
    } else {
      console.log(`[HEARTBEAT] ${username} is PRESENT`);
    }
    
    saveEmployees(employees);
    res.json({
      success: true,
      status: employee.status,
      systemActive: true
    });
  } else {
    res.status(404).json({ success: false, message: "Employee not found" });
  }
});

// Deactivate endpoint
app.post('/deactivate', (req, res) => {
  const { username } = req.body;
  
  if (!username) {
    return res.status(400).json({ success: false, message: "Username is required" });
  }

  if (employees[username]) {
    employees[username].previousStatus = employees[username].status;
    employees[username].status = "IDLE";
    saveEmployees(employees);
    console.log(`[DEACTIVATE] ${username} stopped tracking`);
    res.json({
      success: true,
      message: "Tracking stopped"
    });
  } else {
    res.status(404).json({ success: false, message: "Employee not found" });
  }
});

// Employee CRUD endpoints
app.get('/employees', (req, res) => {
  const employeeList = {};
  for (const [username, data] of Object.entries(employees)) {
    employeeList[username] = { 
      name: data.name, 
      status: data.status,
      breakUrl: data.breakUrl,
      presentUrl: data.presentUrl,
      lastHeartbeat: data.lastHeartbeat
    };
  }
  res.json(employeeList);
});

app.post('/employees', (req, res) => {
  const { username, password, name, breakUrl, presentUrl } = req.body;
  
  if (!username || !password || !name) {
    return res.status(400).json({ success: false, message: "Username, password, and name are required" });
  }

  if (employees[username]) {
    return res.status(409).json({ success: false, message: "Employee already exists" });
  }

  employees[username] = {
    password,
    name,
    status: 'IDLE',
    previousStatus: null,
    lastHeartbeat: null,
    breakUrl: breakUrl || '',
    presentUrl: presentUrl || ''
  };
  
  saveEmployees(employees);
  console.log(`[EMPLOYEE] Created: ${username}`);
  res.json({ success: true, employee: employees[username] });
});

app.put('/employees/:username', (req, res) => {
  const { username } = req.params;
  const { password, name, breakUrl, presentUrl } = req.body;
  
  if (!employees[username]) {
    return res.status(404).json({ success: false, message: "Employee not found" });
  }

  if (password !== undefined) employees[username].password = password;
  if (name !== undefined) employees[username].name = name;
  if (breakUrl !== undefined) employees[username].breakUrl = breakUrl;
  if (presentUrl !== undefined) employees[username].presentUrl = presentUrl;
  
  saveEmployees(employees);
  console.log(`[EMPLOYEE] Updated: ${username}`);
  res.json({ success: true, employee: employees[username] });
});

app.delete('/employees/:username', (req, res) => {
  const { username } = req.params;
  
  if (!employees[username]) {
    return res.status(404).json({ success: false, message: "Employee not found" });
  }

  delete employees[username];
  saveEmployees(employees);
  console.log(`[EMPLOYEE] Deleted: ${username}`);
  res.json({ success: true, message: "Employee deleted" });
});

// Start server
app.listen(PORT, () => {
  console.log(`Backend server running on http://0.0.0.0:${PORT}`);
  console.log("Test employees available:");
  console.log("- Username: john_doe, Password: password123");
  console.log("- Username: jane_smith, Password: securepass");
});
