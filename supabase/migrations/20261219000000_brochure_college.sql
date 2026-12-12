-- Brochure downloads ask for the student's college.
alter table public.enquiries add column college text check (char_length(college) <= 160);
