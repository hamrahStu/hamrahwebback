-- Student documents: raise the per-file limit of the private 'documents' bucket from 10 MB to 25 MB
-- (scanned passports / transcripts are often larger). The backend limit (MAX_DOCUMENT_BYTES) is raised to match.
update storage.buckets set file_size_limit = 26214400 where id = 'documents';
