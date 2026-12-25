-- Back to the original per-file limit (10 MB) for the private 'documents' bucket.
-- (The 25 MB change in 20261225130000 is reverted; the bucket's total storage capacity is a separate thing and is unchanged.)
update storage.buckets set file_size_limit = 10485760 where id = 'documents';
