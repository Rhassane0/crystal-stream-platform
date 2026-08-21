create policy "temporary app download seed"
on storage.objects
for insert
to anon
with check (
  bucket_id = 'app-downloads'
  and name in (
    'crystal-stream-mobile-debug.apk',
    'crystal-stream-tv-debug.apk'
  )
);
