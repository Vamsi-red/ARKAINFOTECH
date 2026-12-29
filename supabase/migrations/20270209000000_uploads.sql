-- Upload from the computer wherever a form took only a link: batch materials, placement prep, community posts
-- and portfolio projects. (Reading a resume file uses the students' own folder in student-files, already allowed.)

-- Trainers: files for their own batch's materials, in <course id>/batch-<batch id>/ of course-files.
-- Students read them through the existing course-files read rule (active enrolment in that course).
-- objects.name, not name: inside the subquery a bare name would be the batch's name.
create policy "course files trainer write" on storage.objects for insert to authenticated
  with check (bucket_id = 'course-files' and exists (select 1 from public.batches b
    where b.course_id::text = (storage.foldername(objects.name))[1] and 'batch-' || b.id::text = (storage.foldername(objects.name))[2] and public.trains_batch(b.id)));

-- Placements: prep files (PDFs and images) beside student photos and company logos.
drop policy "public media placement write" on storage.objects;
create policy "public media placement write" on storage.objects for insert
  with check (bucket_id = 'public-media' and public.is_placement() and (storage.foldername(name))[1] = any (array['placements', 'logos', 'prep']));

-- Students: screenshots for community posts and portfolio projects, in their own folder, images only.
create policy "public media own images" on storage.objects for insert to authenticated
  with check (bucket_id = 'public-media' and (storage.foldername(name))[1] in ('community', 'portfolio')
    and (storage.foldername(name))[2] = (select auth.uid())::text and lower(storage.extension(name)) in ('webp', 'png', 'jpg', 'jpeg'));
