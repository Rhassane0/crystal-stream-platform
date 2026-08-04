import { createHash, randomBytes } from 'node:crypto';

const IDENTITY_DOMAIN = 'crystal-stream-device-v1|';
const DEVICE_KEY_PATTERN = /^CS-(?:[A-F0-9]{4}-){3}[A-F0-9]{4}$/;
const VIRTUAL_MAC_PATTERN = /^(?:[A-F0-9]{2}:){5}[A-F0-9]{2}$/;

export interface DeviceIdentity {
  identifierHash: Buffer;
  virtualMac: string;
  deviceKey: string;
  deviceKeyHash: Buffer;
}

export function deriveDeviceIdentity(installationId: string): DeviceIdentity {
  const normalized = installationId.trim();
  if (normalized.length < 8 || normalized.length > 256) {
    throw new Error(
      'Installation ID must contain between 8 and 256 characters',
    );
  }

  const digest = createHash('sha256')
    .update(`${IDENTITY_DOMAIN}${normalized}`, 'utf8')
    .digest();
  const mac = Buffer.from(digest.subarray(0, 6));
  mac[0] = (mac[0] & 0xfe) | 0x02;
  const virtualMac = [...mac]
    .map((byte) => byte.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
  const keyHex = digest.subarray(6, 14).toString('hex').toUpperCase();
  const deviceKey = `CS-${keyHex.match(/.{4}/g)?.join('-') ?? keyHex}`;

  return {
    identifierHash: digest,
    virtualMac,
    deviceKey,
    deviceKeyHash: hashDeviceKey(deviceKey),
  };
}

export function normalizeVirtualMac(value: string): string {
  const normalized = value.trim().toUpperCase().replaceAll('-', ':');
  if (!VIRTUAL_MAC_PATTERN.test(normalized)) {
    throw new Error('Invalid virtual MAC');
  }
  return normalized;
}

export function normalizeDeviceKey(value: string): string {
  const withoutPrefix = value
    .trim()
    .toUpperCase()
    .replace(/^CS-?/, '')
    .replace(/[^A-F0-9]/g, '');
  if (withoutPrefix.length !== 16) {
    throw new Error('Invalid device key');
  }
  const normalized = `CS-${withoutPrefix.match(/.{4}/g)?.join('-')}`;
  if (!DEVICE_KEY_PATTERN.test(normalized)) {
    throw new Error('Invalid device key');
  }
  return normalized;
}

export function hashDeviceKey(value: string): Buffer {
  return createHash('sha256')
    .update(normalizeDeviceKey(value), 'utf8')
    .digest();
}

export function generateSessionToken(): { raw: string; hash: Buffer } {
  const raw = randomBytes(32).toString('base64url');
  return {
    raw,
    hash: createHash('sha256').update(raw, 'utf8').digest(),
  };
}
