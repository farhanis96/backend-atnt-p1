# Attendance Backend Server

## Setup

1. Install dependencies:
   ```bash
   cd backend
   npm install
   ```

## Running the Server

### Development
```bash
npm start
```

### Production (24/7 with PM2)

#### Local machine
1. Install PM2 (local dev dependency):
   ```bash
   npm install --save-dev pm2
   ```

2. Start the server with PM2:
   ```bash
   npx pm2 start ecosystem.config.js
   ```

3. To auto-start PM2 on system boot:
   ```bash
   npx pm2 startup
   # Follow the instructions printed to your terminal!
   npx pm2 save
   ```

#### VPS (Cloud Server)
1. SSH into your VPS and upload the entire `backend` folder!
2. Install PM2 globally (requires sudo/root):
   ```bash
   sudo npm install -g pm2
   ```

3. Install dependencies on VPS:
   ```bash
   cd /path/to/backend
   npm install --production
   ```

4. Start the server with PM2:
   ```bash
   pm2 start ecosystem.config.js
   ```

5. Set PM2 to auto-start on VPS reboot:
   ```bash
   pm2 startup
   # Follow the instructions printed to your terminal!
   pm2 save
   ```

6. Important - Open port 3000 in your firewall (UFW example):
   ```bash
   sudo ufw allow 3000
   ```

### Useful PM2 Commands
- View logs: `pm2 logs` (or `npx pm2 logs` for local dev)
- Restart server: `pm2 restart attendance-server`
- Stop server: `pm2 stop attendance-server`
- Delete server from PM2: `pm2 delete attendance-server`
- List running PM2 processes: `pm2 list`

## Data Storage

All data (employees, settings) are stored in JSON files in the `data/` directory!
