-- Full course content for the 12 built-in courses (6 programmes × Self-Paced / Mentor-Led).
-- Fills: description, skills, what's included, syllabus. Leaves fee, duration, summary, images and publish state alone.
-- OVERWRITES those four fields on these courses: review the wording, then run once in Supabase → SQL Editor.
-- Courses not listed here (or renamed slugs) are untouched; edit them in Admin → Courses.

begin;

with p(prefix, description, skills, syllabus) as (values
('data-science',
$$Data Science turns raw data into decisions. This programme takes you from zero to job-ready: you learn Python, SQL and statistics, then use them to clean real datasets, find patterns, build dashboards and train machine-learning models that predict outcomes.

Every module is hands-on. You work in Jupyter notebooks on datasets from retail, finance and healthcare, and finish with a capstone project you can show in interviews. No prior coding is needed: we start with the basics and build up week by week.

Who it is for: students and graduates from any branch, working professionals moving into analytics, and anyone who wants a data career as a Data Analyst, Junior Data Scientist or Business Analyst.$$,
'{Python,NumPy,Pandas,SQL,Statistics,Data visualisation,Power BI,Machine learning,Scikit-learn,Jupyter}'::text[],
'[{"title":"Python foundations","description":"Variables, loops, functions, files and error handling: write clean Python from day one."},
  {"title":"Data handling with NumPy and Pandas","description":"Load, clean, merge and reshape real datasets; deal with missing values and outliers."},
  {"title":"SQL for analysis","description":"SELECT, JOINs, GROUP BY, subqueries and window functions on a real business database."},
  {"title":"Statistics and probability","description":"Distributions, sampling, hypothesis tests and correlation: the maths behind every model, explained simply."},
  {"title":"Exploratory data analysis and visualisation","description":"Matplotlib, Seaborn and Power BI dashboards that tell a clear story to non-technical people."},
  {"title":"Machine learning","description":"Regression, classification and clustering with scikit-learn; train, tune and evaluate models properly."},
  {"title":"Model deployment basics","description":"Save a model and serve predictions through a simple web app."},
  {"title":"Capstone project","description":"An end-to-end project on a real dataset, from question to presentation, for your portfolio."},
  {"title":"Interview preparation","description":"Resume and GitHub review, SQL and Python practice rounds, and mock interviews."}]'::jsonb),

('data-science-advanced',
$$The advanced Data Science programme is for learners who already know Python and basic machine learning and want to work on harder problems. You go deeper into feature engineering, ensemble models, deep learning, natural language processing and computer vision, and learn how models are versioned, deployed and monitored in production.

Projects use larger, messier datasets and follow the way data science teams work in industry: experiments tracked, code reviewed, results explained to stakeholders.

Who it is for: graduates of our Data Science course, analysts and developers with Python experience, and anyone targeting Data Scientist or ML Engineer roles.$$,
'{Advanced Python,Feature engineering,XGBoost,Deep learning,TensorFlow,PyTorch,NLP,Computer vision,MLOps,Generative AI}'::text[],
'[{"title":"Advanced Python and data engineering","description":"Efficient Pandas, working with large files, APIs and data pipelines."},
  {"title":"Feature engineering and model selection","description":"Encoding, scaling, feature selection, cross-validation and avoiding data leakage."},
  {"title":"Ensemble methods","description":"Random forests, gradient boosting, XGBoost and LightGBM, with hyper-parameter tuning."},
  {"title":"Deep learning","description":"Neural networks with TensorFlow and PyTorch: training, regularisation and transfer learning."},
  {"title":"Natural language processing","description":"Text cleaning, embeddings, transformers and sentiment / classification projects."},
  {"title":"Computer vision","description":"CNNs for image classification and object detection on real image sets."},
  {"title":"Generative AI and LLMs","description":"Prompting, retrieval-augmented generation and building a simple AI assistant."},
  {"title":"MLOps","description":"Experiment tracking, model versioning, Docker and deploying a model API with monitoring."},
  {"title":"Capstone project","description":"An industry-style project from problem statement to deployed model and presentation."}]'::jsonb),

('devops',
$$DevOps is how modern software is built, shipped and run. In this programme you learn the full toolchain that DevOps and cloud engineers use every day: Linux, Git, scripting, Docker, Kubernetes, CI/CD with Jenkins and GitHub Actions, infrastructure as code with Terraform, and AWS.

You build real pipelines: code pushed to Git is tested, packaged into a container and deployed to a Kubernetes cluster on the cloud automatically, with monitoring and alerts in place. Every tool is practised in labs, and the course ends with an end-to-end project you can demo in interviews.

Who it is for: CSE / IT students and graduates, system administrators, testers and developers moving into DevOps, Cloud or Site Reliability Engineering roles.$$,
'{Linux,Git,Shell scripting,Docker,Kubernetes,Jenkins,GitHub Actions,Terraform,Ansible,AWS,Prometheus,Grafana}'::text[],
'[{"title":"Linux and networking essentials","description":"Commands, users and permissions, processes, services, SSH and the networking basics every engineer needs."},
  {"title":"Git and GitHub","description":"Branching, merging, pull requests and team workflows."},
  {"title":"Shell scripting and automation","description":"Bash scripts to automate routine tasks, with an introduction to Python for DevOps."},
  {"title":"Docker","description":"Images, containers, Dockerfiles, volumes, networks and Docker Compose."},
  {"title":"Kubernetes","description":"Pods, deployments, services, ingress, config maps, secrets, scaling and Helm charts."},
  {"title":"CI/CD pipelines","description":"Jenkins and GitHub Actions pipelines that build, test and deploy automatically."},
  {"title":"Infrastructure as code","description":"Provision cloud infrastructure with Terraform and configure servers with Ansible."},
  {"title":"AWS for DevOps","description":"EC2, VPC, IAM, S3, EKS and load balancers: run your pipeline on the cloud."},
  {"title":"Monitoring and logging","description":"Prometheus, Grafana and centralised logs, with alerts that catch problems early."},
  {"title":"Capstone project","description":"An end-to-end pipeline from Git push to a monitored app on Kubernetes, plus interview preparation."}]'::jsonb),

('full-stack-development',
$$Full Stack Development teaches you to build complete web applications, from the screen a user clicks to the database that stores their data. You learn HTML, CSS and JavaScript, then React for the front end, Node.js and Express for the back end, and SQL and MongoDB databases, all connected through REST APIs.

You build and deploy several real projects along the way, including an e-commerce style app with login, payments flow and an admin panel. By the end you have a portfolio of live websites and the Git history to prove you built them.

Who it is for: students from any branch who want to become web developers, freshers preparing for software jobs, and professionals switching to development.$$,
'{HTML,CSS,JavaScript,TypeScript,React,Node.js,Express,MongoDB,SQL,REST APIs,Git,Deployment}'::text[],
'[{"title":"Web foundations","description":"HTML5, CSS3, Flexbox, Grid and responsive design for every screen size."},
  {"title":"JavaScript in depth","description":"ES6+, the DOM, events, async/await and fetching data from APIs."},
  {"title":"React","description":"Components, props, state, hooks, routing and forms; build fast single-page apps."},
  {"title":"Node.js and Express","description":"Build REST APIs with routing, middleware, validation and error handling."},
  {"title":"Databases","description":"SQL (PostgreSQL / MySQL) and MongoDB: data modelling, queries and relationships."},
  {"title":"Authentication and security","description":"Sign-up and login with JWT, password hashing, roles and common security pitfalls."},
  {"title":"TypeScript and testing","description":"Type-safe code and automated tests for your front end and API."},
  {"title":"Deployment","description":"Git, environment variables and deploying front end, API and database to the cloud."},
  {"title":"Capstone project","description":"A complete full-stack application built, deployed and presented for your portfolio, plus interview preparation."}]'::jsonb),

('cloud-computing',
$$Cloud Computing powers almost every modern business. This programme prepares you to design, build and manage cloud infrastructure on AWS, with an introduction to Microsoft Azure. You learn compute, storage, networking, databases, security and cost control, and how to keep applications highly available.

Every service is practised in hands-on labs on a real cloud account, and the syllabus is mapped to the AWS Certified Cloud Practitioner and Solutions Architect – Associate exams, so you can certify alongside the course.

Who it is for: CSE / IT and ECE students, system and network administrators, and developers aiming for Cloud Engineer, Cloud Support or Solutions Architect roles.$$,
'{AWS,Azure,EC2,S3,VPC,IAM,RDS,Lambda,CloudFormation,Terraform,Linux,Cloud security}'::text[],
'[{"title":"Cloud fundamentals","description":"IaaS, PaaS and SaaS, regions and availability zones, the shared responsibility model and cloud pricing."},
  {"title":"Linux and networking for the cloud","description":"The Linux commands, IP addressing, DNS and subnetting you need on any cloud."},
  {"title":"Compute","description":"EC2 instances, AMIs, auto scaling and load balancers."},
  {"title":"Storage and databases","description":"S3, EBS, EFS, RDS and DynamoDB: choosing and running the right one."},
  {"title":"Networking","description":"VPCs, subnets, route tables, gateways, security groups and Route 53."},
  {"title":"Identity and security","description":"IAM users, roles and policies, encryption, KMS and security best practices."},
  {"title":"Serverless and automation","description":"Lambda, API Gateway and infrastructure as code with CloudFormation and Terraform."},
  {"title":"Monitoring and cost management","description":"CloudWatch, alarms, budgets and keeping the bill under control."},
  {"title":"Microsoft Azure essentials","description":"The same core ideas on Azure: VMs, storage, VNets and Entra ID."},
  {"title":"Capstone and certification prep","description":"Design and deploy a highly available architecture, plus AWS exam practice and interview preparation."}]'::jsonb),

('cyber-security',
$$Cyber Security protects organisations from attacks that cost them money and trust. This programme teaches you how attackers think and how defenders stop them: networking, Linux, security fundamentals, ethical hacking, web application security, security operations and incident response.

You practise in safe lab environments using the same tools professionals use, such as Kali Linux, Nmap, Wireshark, Burp Suite, Metasploit and a SIEM. Everything is taught ethically and legally, and the syllabus supports popular certifications such as CompTIA Security+ and CEH.

Who it is for: CSE / IT and ECE students, network and system administrators, and anyone aiming for SOC Analyst, Penetration Tester or Security Analyst roles.$$,
'{Networking,Linux,Kali Linux,Nmap,Wireshark,Burp Suite,Metasploit,OWASP Top 10,SIEM,Incident response,Cloud security}'::text[],
'[{"title":"Networking fundamentals","description":"OSI and TCP/IP models, ports and protocols, subnetting and how traffic really flows."},
  {"title":"Linux and Windows for security","description":"Command line, permissions, logs and services on both operating systems."},
  {"title":"Security fundamentals","description":"The CIA triad, threats and vulnerabilities, cryptography, authentication and access control."},
  {"title":"Ethical hacking and reconnaissance","description":"Footprinting, scanning and enumeration with Nmap and other tools, in a legal lab."},
  {"title":"System and network attacks","description":"Exploitation with Metasploit, password attacks, privilege escalation and how to defend against them."},
  {"title":"Web application security","description":"The OWASP Top 10, SQL injection, XSS and testing web apps with Burp Suite."},
  {"title":"Security operations (SOC)","description":"Log analysis, SIEM, packet analysis with Wireshark and threat detection."},
  {"title":"Incident response and forensics","description":"Handling a breach step by step, evidence collection and reporting."},
  {"title":"Cloud security and compliance","description":"Securing cloud accounts, plus an introduction to ISO 27001, GDPR and India''s DPDP Act."},
  {"title":"Capstone and certification prep","description":"A full penetration test and report on a lab network, plus Security+ / CEH practice and interview preparation."}]'::jsonb)
)
update public.courses c set
  description = p.description || E'\n\n' || case c.mode
    when 'Mentor-Led' then 'Mentor-Led: live classes with an expert trainer, doubt-clearing sessions, project reviews and a fixed batch schedule that keeps you on track.'
    else 'Self-Paced: learn anytime from recorded lessons and labs,, with async support for your doubts.' end,
  skills = p.skills,
  syllabus = p.syllabus,
  included = case c.mode
    when 'Mentor-Led' then '{Live instructor-led classes,Hands-on labs,Live projects,Doubt-clearing sessions,Resume and interview preparation,Internship guidance,Certificate of completion}'::text[]
    else '{Recorded video lessons,Hands-on labs,Live projects,Async doubt support,Resume and interview preparation,Internship guidance,Certificate of completion}'::text[] end
from p
where c.slug in (p.prefix || '-self-paced', p.prefix || '-mentor-led');

commit;
