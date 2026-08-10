import { xtreamCredentialFromM3u } from './credential';

describe('Xtream M3U compatibility', () => {
  it('extracts credentials from a standard get.php URL', () => {
    expect(
      xtreamCredentialFromM3u({
        type: 'm3u',
        url: 'http://provider.example:80/get.php?username=viewer&password=secret&type=m3u_plus',
      }),
    ).toEqual({
      type: 'xtream',
      host: 'http://provider.example',
      username: 'viewer',
      password: 'secret',
    });
  });

  it('does not reinterpret an ordinary M3U URL', () => {
    expect(
      xtreamCredentialFromM3u({
        type: 'm3u',
        url: 'https://provider.example/playlist.m3u',
      }),
    ).toBeUndefined();
  });
});
