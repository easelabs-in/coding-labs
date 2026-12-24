-- Seed only missing rows. Never move a deadline or replace student work on restart.
INSERT OR IGNORE INTO labs (batch,lab_id,deadline,snapshot) VALUES
('Batch A','reverse',unixepoch('now','+7 days')*1000,
'{"title":"Reverse a line","prompt":"Read one line. Print its characters in reverse order. Preserve case and spaces. End with a newline.","starter":"print(input()[::-1].lower())","tests":[{"input":"abc","expected":"cba\n","marks":3,"hidden":false},{"input":"Labs","expected":"sbaL\n","marks":7,"hidden":true}]}'),
('Batch A','square',unixepoch('now','+2 days')*1000,
'{"title":"Square an integer","prompt":"Read an integer and print its square.","starter":"print(int(input()) ** 2)","tests":[{"input":"4","expected":"16\n","marks":3,"hidden":false},{"input":"-7","expected":"49\n","marks":7,"hidden":true}]}'),
('Batch A','words',unixepoch('now','-1 day')*1000,
'{"title":"Count words","prompt":"Print the number of words in a line. Ignore extra spaces.","starter":"print(len(input().split()))","tests":[{"input":"Hello world","expected":"2\n","marks":3,"hidden":false},{"input":"one  two three","expected":"3\n","marks":7,"hidden":true}]}');

INSERT OR IGNORE INTO submissions (batch,lab_id,student,source,received,state,score,verdicts) VALUES
('Batch A','square','student','print(int(input()) ** 2)',unixepoch('now','-1 hour')*1000,'unsupported',NULL,NULL),
('Batch A','words','student','print(len(input().split()))',unixepoch('now','-2 days')*1000,'released',10,'[true,true]');

-- The seeded Square submission is flagged after a grading service failure.
INSERT OR IGNORE INTO grading_jobs (batch,lab_id,student,attempts,cause)
SELECT batch,lab_id,student,4,'service' FROM submissions
WHERE batch='Batch A' AND lab_id='square' AND student='student' AND state='unsupported';
