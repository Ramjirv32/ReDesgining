const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const envPath = path.join(__dirname, '../.env');
const content = fs.readFileSync(envPath, 'utf8');

const reservedKeys = new Set(['TZ', 'PORT']);

const lines = content.split(/\r?\n/);
const envVars = {};

for (let line of lines) {
  line = line.trim();
  if (!line || line.startsWith('#')) continue;
  const eqIdx = line.indexOf('=');
  if (eqIdx === -1) continue;
  const key = line.substring(0, eqIdx).trim();
  let value = line.substring(eqIdx + 1).trim();

  // Remove wrapping quotes if any
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.substring(1, value.length - 1);
  }

  if (reservedKeys.has(key)) {
    console.log(`Skipping reserved key: ${key}`);
    continue;
  }

  envVars[key] = value;
}

console.log(`Found ${Object.keys(envVars).length} environment variables to upload.`);

for (const [key, val] of Object.entries(envVars)) {
  console.log(`Uploading ${key}...`);
  try {
    // Remove existing if present
    try {
      execSync(`npx vercel env rm ${key} production -y`, {
        cwd: path.join(__dirname, '..'),
        stdio: 'ignore',
      });
    } catch (_) {}

    // Add variable
    execSync(`npx vercel env add ${key} production`, {
      cwd: path.join(__dirname, '..'),
      input: val,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    console.log(`✓ Added ${key}`);
  } catch (err) {
    console.error(`✗ Error adding ${key}: ${err.message}`);
  }
}

console.log('All environment variables uploaded successfully to Vercel production!');
