-- Coding practice: problems students solve in the browser (Python or JavaScript), checked against test cases.
-- A problem belongs to a course (its students see it) or to no course (every student sees it). Tests are
-- [{"in": "...", "out": "...", "sample": true}]: samples are shown with their answers; for the others students get only the input,
-- and the server compares what their code printed. Students never read this table: the server does, and strips hidden answers.
create table if not exists public.practice_problems (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  level text not null check (level in ('easy', 'medium', 'hard')),
  topic text check (char_length(topic) <= 60),
  body text not null check (char_length(btrim(body)) between 10 and 5000),
  starter jsonb not null default '{}' check (jsonb_typeof(starter) = 'object' and pg_column_size(starter) <= 20000),
  tests jsonb not null check (jsonb_typeof(tests) = 'array' and jsonb_array_length(tests) between 1 and 20 and pg_column_size(tests) <= 100000),
  sort_order int not null default 0,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists practice_problems_course on public.practice_problems (course_id, sort_order, created_at);
alter table public.practice_problems enable row level security;
drop policy if exists "practice problems read" on public.practice_problems;
create policy "practice problems read" on public.practice_problems for select to authenticated using (public.is_content_reader() or public.moderates_course(course_id));
revoke insert, update, delete on public.practice_problems from anon, authenticated;
grant select on public.practice_problems to authenticated;

-- A student's latest attempt per problem (their code, tests passed) and when they first passed every test. Written by the server.
create table if not exists public.practice_solves (
  problem_id uuid not null references public.practice_problems on delete cascade,
  student_id uuid not null references public.profiles on delete cascade,
  language text not null check (language in ('python', 'javascript')),
  code text not null check (char_length(code) <= 20000),
  passed int not null check (passed >= 0),
  total int not null check (total > 0 and passed <= total),
  solved_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (problem_id, student_id)
);
create index if not exists practice_solves_student on public.practice_solves (student_id);
alter table public.practice_solves enable row level security;
drop policy if exists "practice solves own" on public.practice_solves;
create policy "practice solves own" on public.practice_solves for select to authenticated using (student_id = (select auth.uid()));
revoke insert, update, delete on public.practice_solves from anon, authenticated;
grant select on public.practice_solves to authenticated;

-- "Delete my data" takes practice attempts too.
create or replace function public.erase_student_tools() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.portfolios where student_id = new.id;
  delete from public.resumes where student_id = new.id;
  delete from public.ai_calls where user_id = new.id;
  delete from public.practice_solves where student_id = new.id;
  return new;
end $$;
revoke execute on function public.erase_student_tools() from public, anon, authenticated;

-- 15 starter problems for every student (easy to hard), added once.
insert into public.practice_problems (title, level, topic, body, starter, tests, sort_order)
select v.title, v.level, v.topic, v.body, v.starter, v.tests, v.sort_order from (values
  ('Say hello', 'easy', 'Basics', 'Read a name and greet it.

Input: one line with a name.
Output: Hello, followed by the name and an exclamation mark, for example Hello, Asha!', '{"python": "name = input()\n# Write your code below and print the answer\n", "javascript": "const name = input();\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "Asha", "out": "Hello, Asha!", "sample": true}, {"in": "Ravi Kumar", "out": "Hello, Ravi Kumar!", "sample": true}, {"in": "Meena", "out": "Hello, Meena!", "sample": false}]'::jsonb, 0),
  ('Add two numbers', 'easy', 'Basics', 'Read two whole numbers and print their sum.

Input: two lines, one number on each.
Output: the sum.', '{"python": "a = int(input())\nb = int(input())\n# Write your code below and print the answer\n", "javascript": "const a = Number(input());\nconst b = Number(input());\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "2\n3", "out": "5", "sample": true}, {"in": "-4\n10", "out": "6", "sample": true}, {"in": "1000000\n2500000", "out": "3500000", "sample": false}, {"in": "0\n0", "out": "0", "sample": false}]'::jsonb, 1),
  ('Even or odd', 'easy', 'Conditions', 'Read a whole number and say whether it is even or odd.

Input: one whole number (it can be negative).
Output: Even or Odd.', '{"python": "n = int(input())\n# Write your code below and print the answer\n", "javascript": "const n = Number(input());\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "4", "out": "Even", "sample": true}, {"in": "7", "out": "Odd", "sample": true}, {"in": "0", "out": "Even", "sample": false}, {"in": "-3", "out": "Odd", "sample": false}]'::jsonb, 2),
  ('Factorial', 'easy', 'Loops', 'The factorial of n is 1 x 2 x 3 x ... x n, and the factorial of 0 is 1.

Input: one whole number n, from 0 to 15.
Output: n factorial.', '{"python": "n = int(input())\n# Write your code below and print the answer\n", "javascript": "const n = Number(input());\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "5", "out": "120", "sample": true}, {"in": "0", "out": "1", "sample": true}, {"in": "10", "out": "3628800", "sample": false}, {"in": "15", "out": "1307674368000", "sample": false}]'::jsonb, 3),
  ('Reverse a string', 'easy', 'Strings', 'Print a line of text backwards.

Input: one line of text.
Output: the same text, reversed.', '{"python": "text = input()\n# Write your code below and print the answer\n", "javascript": "const text = input();\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "hello", "out": "olleh", "sample": true}, {"in": "DevOps", "out": "spOveD", "sample": true}, {"in": "a b c", "out": "c b a", "sample": false}, {"in": "racecar", "out": "racecar", "sample": false}]'::jsonb, 4),
  ('FizzBuzz', 'easy', 'Loops', 'Print the numbers from 1 to n, one per line. For multiples of 3 print Fizz instead, for multiples of 5 print Buzz, and for multiples of both print FizzBuzz.

Input: one whole number n (1 or more).
Output: n lines.', '{"python": "n = int(input())\n# Write your code below and print the answer\n", "javascript": "const n = Number(input());\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "5", "out": "1\n2\nFizz\n4\nBuzz", "sample": true}, {"in": "15", "out": "1\n2\nFizz\n4\nBuzz\nFizz\n7\n8\nFizz\nBuzz\n11\nFizz\n13\n14\nFizzBuzz", "sample": true}, {"in": "1", "out": "1", "sample": false}]'::jsonb, 5),
  ('Count the vowels', 'easy', 'Strings', 'Count the vowels (a, e, i, o, u, capital or small) in a line of text.

Input: one line of text.
Output: the number of vowels.', '{"python": "text = input()\n# Write your code below and print the answer\n", "javascript": "const text = input();\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "Hello World", "out": "3", "sample": true}, {"in": "AEIOU aeiou", "out": "10", "sample": true}, {"in": "rhythm", "out": "0", "sample": false}, {"in": "Arka Infotech", "out": "5", "sample": false}]'::jsonb, 6),
  ('Largest number', 'easy', 'Lists', 'Find the largest number in a list.

Input: the first line has n, how many numbers there are. The second line has the n numbers, separated by spaces.
Output: the largest number.', '{"python": "n = int(input())\nnums = list(map(int, input().split()))\n# Write your code below and print the answer\n", "javascript": "const n = Number(input());\nconst nums = input().split(\" \").map(Number);\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "5\n3 9 2 7 4", "out": "9", "sample": true}, {"in": "3\n-5 -1 -8", "out": "-1", "sample": true}, {"in": "1\n42", "out": "42", "sample": false}]'::jsonb, 7),
  ('Palindrome check', 'easy', 'Strings', 'A palindrome reads the same backwards, like Madam. Capital and small letters count as the same.

Input: one word.
Output: Yes if it is a palindrome, otherwise No.', '{"python": "text = input()\n# Write your code below and print the answer\n", "javascript": "const text = input();\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "Madam", "out": "Yes", "sample": true}, {"in": "Docker", "out": "No", "sample": true}, {"in": "Level", "out": "Yes", "sample": false}, {"in": "a", "out": "Yes", "sample": false}]'::jsonb, 8),
  ('Second largest', 'medium', 'Lists', 'Find the second largest different number in a list. In 4 1 9 9 7 it is 7, because the two 9s count once.

Input: the first line has n. The second line has the n numbers, separated by spaces.
Output: the second largest different number, or None if there isn''t one.', '{"python": "n = int(input())\nnums = list(map(int, input().split()))\n# Write your code below and print the answer\n", "javascript": "const n = Number(input());\nconst nums = input().split(\" \").map(Number);\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "5\n4 1 9 9 7", "out": "7", "sample": true}, {"in": "3\n5 5 5", "out": "None", "sample": true}, {"in": "2\n-2 -9", "out": "-9", "sample": false}, {"in": "6\n10 20 30 40 50 60", "out": "50", "sample": false}]'::jsonb, 9),
  ('Balanced brackets', 'medium', 'Stacks', 'Brackets are balanced when every opening bracket ( [ or { is closed by the same kind, in the right order. ([]{}) is balanced, ([)] is not.

Input: one line of brackets.
Output: Yes if they are balanced, otherwise No.', '{"python": "text = input()\n# Write your code below and print the answer\n", "javascript": "const text = input();\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "([]{})", "out": "Yes", "sample": true}, {"in": "([)]", "out": "No", "sample": true}, {"in": "(((", "out": "No", "sample": false}, {"in": "{[()()]}", "out": "Yes", "sample": false}, {"in": "())(", "out": "No", "sample": false}]'::jsonb, 10),
  ('Count log levels', 'medium', 'DevOps', 'A server log has one entry per line, starting with its level: INFO, WARN or ERROR. Count how many entries each level has.

Input: the first line has n, the number of log lines. Then n lines, each a level followed by a message.
Output: one line per level that appears, as the level, a space and its count, in alphabetical order (ERROR, INFO, WARN).', '{"python": "n = int(input())\nfor _ in range(n):\n    line = input()\n# Write your code below and print the answer\n", "javascript": "const n = Number(input());\nfor (let k = 0; k < n; k++) {\n  const line = input();\n}\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "5\nINFO server started\nWARN disk at 80%\nERROR db timeout\nINFO request ok\nERROR db timeout", "out": "ERROR 2\nINFO 2\nWARN 1", "sample": true}, {"in": "3\nINFO a\nINFO b\nINFO c", "out": "INFO 3", "sample": true}, {"in": "4\nWARN high memory\nERROR crash\nWARN slow response\nERROR crash again", "out": "ERROR 2\nWARN 2", "sample": false}]'::jsonb, 11),
  ('Most common word', 'medium', 'Dictionaries', 'Find the word that appears most often in a line, and how many times. If two words tie, pick the one that comes first in alphabetical order.

Input: one line of small-letter words separated by spaces.
Output: the word, a space and its count, for example the 3', '{"python": "text = input()\n# Write your code below and print the answer\n", "javascript": "const text = input();\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "the cat and the dog and the bird", "out": "the 3", "sample": true}, {"in": "b a b a", "out": "a 2", "sample": true}, {"in": "docker", "out": "docker 1", "sample": false}, {"in": "git push git pull git merge pull", "out": "git 3", "sample": false}]'::jsonb, 12),
  ('Longest unique stretch', 'hard', 'Strings', 'Find the length of the longest stretch of a string with no repeated character. In abcabcbb it is 3 (abc).

Input: one line with a word (letters only).
Output: the length.', '{"python": "text = input()\n# Write your code below and print the answer\n", "javascript": "const text = input();\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "abcabcbb", "out": "3", "sample": true}, {"in": "bbbbb", "out": "1", "sample": true}, {"in": "pwwkew", "out": "3", "sample": false}, {"in": "abcdefg", "out": "7", "sample": false}, {"in": "dvdf", "out": "3", "sample": false}]'::jsonb, 13),
  ('Merge time slots', 'hard', 'Sorting', 'You get booked time slots, each a start and an end. Merge slots that overlap or touch (1 3 and 3 5 become 1 5) and print the result in order of start time.

Input: the first line has n. Then n lines, each a start and an end separated by a space.
Output: the merged slots, one per line, as start, a space and end.', '{"python": "n = int(input())\nslots = [list(map(int, input().split())) for _ in range(n)]\n# Write your code below and print the answer\n", "javascript": "const n = Number(input());\nconst slots = [];\nfor (let k = 0; k < n; k++) slots.push(input().split(\" \").map(Number));\n// Write your code below and print the answer with console.log\n"}'::jsonb, '[{"in": "4\n1 3\n2 6\n8 10\n15 18", "out": "1 6\n8 10\n15 18", "sample": true}, {"in": "2\n1 4\n4 5", "out": "1 5", "sample": true}, {"in": "3\n5 7\n1 2\n3 4", "out": "1 2\n3 4\n5 7", "sample": false}]'::jsonb, 14)
) as v (title, level, topic, body, starter, tests, sort_order)
where not exists (select 1 from public.practice_problems p where p.course_id is null and p.title = v.title);
