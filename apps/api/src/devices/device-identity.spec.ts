import {
  deriveDeviceIdentity,
  hashDeviceKey,
  normalizeDeviceKey,
  normalizeVirtualMac,
} from './device-identity';

describe('device identity', () => {
  it('derives stable, locally administered device values', () => {
    const first = deriveDeviceIdentity('android-id-demo-123456');
    const second = deriveDeviceIdentity('android-id-demo-123456');

    expect(second).toEqual(first);
    expect(first.virtualMac).toMatch(/^(?:[A-F0-9]{2}:){5}[A-F0-9]{2}$/);
    expect(Number.parseInt(first.virtualMac.slice(0, 2), 16) & 0b11).toBe(0b10);
    expect(first.deviceKey).toMatch(/^CS-(?:[A-F0-9]{4}-){3}[A-F0-9]{4}$/);
    // Shared contract fixture: Android asserts the same values.
    expect(first.virtualMac).toBe('7A:91:BD:DD:7C:EB');
    expect(first.deviceKey).toBe('CS-2705-7720-440B-ABF7');
  });

  it('does not reuse identity values across installations', () => {
    expect(deriveDeviceIdentity('android-id-demo-123456').virtualMac).not.toBe(
      deriveDeviceIdentity('android-id-demo-654321').virtualMac,
    );
  });

  it('normalizes user-entered MAC and device-key values', () => {
    const identity = deriveDeviceIdentity('android-id-demo-123456');
    expect(normalizeVirtualMac(identity.virtualMac.toLowerCase())).toBe(
      identity.virtualMac,
    );
    expect(normalizeDeviceKey(identity.deviceKey.toLowerCase())).toBe(
      identity.deviceKey,
    );
    expect(hashDeviceKey(identity.deviceKey)).toEqual(identity.deviceKeyHash);
  });
});
