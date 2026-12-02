import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('./.env', import.meta.url)) });

const token = process.env.IOT_DEVICE_TOKEN;
const bridgeUrl = (process.env.IOT_BRIDGE_URL || 'http://127.0.0.1:4100')
  .replace(/\/+$/, '');

const response = await fetch(
  `${bridgeUrl}/readings`,
  {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      device_id: 'CADD-ESP32-PUBLIC-TEST',
      temperature: 27.2,
      humidity: 68,
      soil_moisture: 38
    })
  }
);

console.log('HTTP status:', response.status);
console.log('Response:', await response.text());
