-- Storage for question diagrams (the geometry figures extracted from the
-- mathematics mock papers, and anything a superadmin attaches by hand).
--
-- Why a separate bucket and not `english-audio`: that bucket declares
-- audio-only allowed_mime_types, and its migration comment records the
-- deliberate decision that it must never gain a public or broad read policy,
-- because listening material is enumerable teaching IP.
--
-- Why public read, unlike `english-audio`: questions.image_url is a plain
-- stored https URL that the browser puts straight into <img src> from three
-- different surfaces (practice, mock, review) and from MathText's inline
-- `![](url)` form. A signed URL expires, so storing one would produce
-- questions whose diagram silently disappears -- and minting one per render
-- would mean an authorization round-trip per image inside a timed exam. A
-- diagram is also not the protected part of a question: the answer key is,
-- and that never leaves the server for an unanswered question
-- (mapQuestionRow's revealAnswer gate). Object names are random UUIDs, so
-- the bucket is not enumerable by guessing.
--
-- Writes stay server-only: the API mints a short-lived, object-specific
-- signed upload URL after checking the caller's role, exactly as the English
-- audio path does. No browser role gets Storage write privileges.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'question-images',
  'question-images',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Deliberately no storage.objects policies for anon/authenticated. `public`
-- on the bucket covers reads through the public object endpoint; every
-- insert/update/delete goes through the service role behind an authenticated
-- Express route. SVG is excluded from allowed_mime_types on purpose -- it is
-- an active document format, and this bucket is publicly readable.
