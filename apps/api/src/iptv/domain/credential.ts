import { z } from 'zod';

const httpUrl = z
  .url()
  .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), {
    message: 'Only HTTP and HTTPS URLs are supported',
  });

export const xtreamCredentialSchema = z.object({
  type: z.literal('xtream'),
  host: httpUrl.transform((value) => value.replace(/\/+$/, '')),
  username: z.string().min(1).max(256),
  password: z.string().min(1).max(512),
});

export const m3uCredentialSchema = z.object({
  type: z.literal('m3u'),
  url: httpUrl,
});

export const directUrlCredentialSchema = z.object({
  type: z.literal('direct_url'),
  url: httpUrl,
});

export const iptvCredentialSchema = z.discriminatedUnion('type', [
  xtreamCredentialSchema,
  m3uCredentialSchema,
  directUrlCredentialSchema,
]);

export type IptvCredential = z.infer<typeof iptvCredentialSchema>;

export function canonicalizeCredential(credential: IptvCredential): string {
  if (credential.type === 'xtream') {
    return JSON.stringify({
      type: credential.type,
      host: credential.host,
      username: credential.username,
      password: credential.password,
    });
  }

  return JSON.stringify({ type: credential.type, url: credential.url });
}
