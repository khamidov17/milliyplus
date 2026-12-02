-- Private listening audio.  Browser clients never receive bucket write
-- privileges: the API mints a short-lived, object-specific upload URL only
-- after checking the teacher's role and center.  This keeps uploads out of
-- the Vercel function body-size path and avoids a public/audio-URL backdoor.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'english-audio',
  'english-audio',
  false,
  26214400,
  array[
    'audio/mpeg', 'audio/mp4', 'audio/x-m4a',
    'audio/wav', 'audio/x-wav', 'audio/wave',
    'audio/ogg', 'audio/webm'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Do not add authenticated Storage policies here.  The server uses its
-- service role to mint narrowly scoped signed upload/read URLs after it has
-- checked the caller and the question assignment.  A public or broad
-- authenticated SELECT policy would make listening material enumerable.
