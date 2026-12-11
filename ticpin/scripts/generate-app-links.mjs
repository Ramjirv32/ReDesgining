#!/usr/bin/env node
/**
 * Generates the App Links association files served from https://ticpin.in:
 *
 *   public/.well-known/assetlinks.json          (Android / Play)
 *   public/.well-known/apple-app-site-association (iOS / Universal Links)
 *
 * Android — pass every signing certificate you want verified. Get the SHA-256
 * from `eas credentials` (Android → Keystore) or Play Console → App integrity →
 * App signing key certificate. Debug builds use the committed debug key:
 *
 *   ANDROID_SHA256="AA:BB:...:CC,11:22:...:33" npm run app-links
 *
 * iOS — pass the Apple Developer Team ID (Membership details):
 *
 *   APPLE_TEAM_ID=ABCDE12345 npm run app-links
 *
 * Fingerprints are merged with whatever is already in assetlinks.json (so the
 * committed debug entry is preserved). Run this before a production deploy and
 * commit the result; with no env vars it only reports the current state and
 * exits non-zero, so CI cannot silently publish an incomplete association.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_NAME = 'in.ticpin.app';
const BUNDLE_ID = 'in.ticpin.app';
const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/i;
const TEAM_ID = /^[A-Z0-9]{10}$/;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wellKnown = path.join(root, 'public', '.well-known');
const assetLinksPath = path.join(wellKnown, 'assetlinks.json');
const aasaPath = path.join(wellKnown, 'apple-app-site-association');

function parseFingerprints(raw) {
  return (raw ?? '')
    .split(/[,\s]+/)
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
}

async function readExistingFingerprints() {
  try {
    const parsed = JSON.parse(await readFile(assetLinksPath, 'utf8'));
    const found = new Set();
    for (const entry of Array.isArray(parsed) ? parsed : []) {
      const fingerprints = entry?.target?.sha256_cert_fingerprints;
      if (Array.isArray(fingerprints)) {
        fingerprints.forEach((value) => {
          if (typeof value === 'string') found.add(value.trim().toUpperCase());
        });
      }
    }
    return found;
  } catch {
    return new Set();
  }
}

async function main() {
  const provided = parseFingerprints(process.env.ANDROID_SHA256);
  const invalid = provided.filter((value) => !FINGERPRINT.test(value));
  if (invalid.length > 0) {
    throw new Error(`Invalid SHA-256 fingerprint(s): ${invalid.join(', ')}`);
  }

  const teamId = (process.env.APPLE_TEAM_ID ?? '').trim();
  if (teamId && !TEAM_ID.test(teamId)) {
    throw new Error('APPLE_TEAM_ID must be a 10-character Apple Team ID, e.g. ABCDE12345.');
  }

  const fingerprints = await readExistingFingerprints();
  provided.forEach((value) => fingerprints.add(value));

  if (provided.length > 0) {
    await mkdir(wellKnown, { recursive: true });
    const assetLinks = [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: PACKAGE_NAME,
          sha256_cert_fingerprints: [...fingerprints].sort(),
        },
      },
    ];
    await writeFile(assetLinksPath, `${JSON.stringify(assetLinks, null, 2)}\n`);
    console.log(`assetlinks.json: ${fingerprints.size} fingerprint(s)`);
  }

  if (teamId) {
    await mkdir(wellKnown, { recursive: true });
    const aasa = {
      applinks: {
        details: [
          {
            appIDs: [`${teamId}.${BUNDLE_ID}`],
            // Apple's v2 component syntax spells the catch-all path pattern "/*".
            components: [{ '/': '/*', comment: 'All ticpin.in paths open in the app' }],
          },
        ],
      },
    };
    await writeFile(aasaPath, `${JSON.stringify(aasa, null, 2)}\n`);
    console.log(`apple-app-site-association: ${teamId}.${BUNDLE_ID}`);
  }

  if (provided.length === 0 && !teamId) {
    console.error(
      [
        'Nothing to generate.',
        `Current Android fingerprints: ${[...fingerprints].join(', ') || 'none'}`,
        'Set ANDROID_SHA256 (release/Play signing cert) and/or APPLE_TEAM_ID, then rerun.',
      ].join('\n'),
    );
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
