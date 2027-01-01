-- The read-only helper view is no longer needed (storage folders now carry the student name).
drop view if exists public.document_finder;
