import 'reflect-metadata';
import { validate } from 'class-validator';
import { BootstrapDeviceDto, MobileSessionDto } from './devices.dto';
import { PerformanceSampleDto, ViewingProgressDto } from '../iptv/iptv.dto';

describe('Tizen platform contracts', () => {
  it.each([BootstrapDeviceDto, MobileSessionDto])(
    'accepts a Tizen installation in %p',
    async (Dto) => {
      const input = Object.assign(new Dto(), {
        installationId: 'tizen-installation-test',
        platform: 'tizen_tv',
        name: 'Living room Samsung TV',
      });
      expect(await validate(input)).toEqual([]);
      input.platform = 'unsupported_tv' as typeof input.platform;
      expect(
        (await validate(input)).some((error) => error.property === 'platform'),
      ).toBe(true);
    },
  );
  it('accepts Tizen viewing events and retains media-kind validation', async () => {
    const input = Object.assign(new ViewingProgressDto(), {
      eventId: 'f46c69aa-04f9-4fd3-bd01-6410cb19ed6a',
      kind: 'live',
      itemId: '42',
      started: true,
      watchSeconds: 30,
      positionMs: 0,
      completed: false,
      platform: 'tizen_tv',
    });
    expect(await validate(input)).toEqual([]);
    input.kind = 'other' as typeof input.kind;
    expect(
      (await validate(input)).some((error) => error.property === 'kind'),
    ).toBe(true);
  });
  it('accepts Tizen performance samples', async () => {
    const input = Object.assign(new PerformanceSampleDto(), {
      metric: 'home_load',
      durationMs: 250,
      outcome: 'success',
      platform: 'tizen_tv',
    });
    expect(await validate(input)).toEqual([]);
  });
});
