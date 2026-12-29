const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const bcrypt = require("bcryptjs");
const pool = require("./config/database");

// Format compact :
// { n, h (headline), l (location), b (bio), edu: [[inst,deg,field,start,end,desc]], exp: [[comp,pos,loc,start,end,cur,desc]], sk: [[name,lvl,yrs]] }
const PROFILES = [
  // === A. 10 PROFILS PUISSANTS / SENIORS (4.5 à 7 ans) ===
  {
    n: 1, h: "Lead AI & Agentic Systems Engineer", l: "Tunis",
    b: "Architecte IA avec 5 ans d'expérience en systèmes agentiques, pipelines RAG et API LLM haute performance en production.",
    edu: [["INSAT", "Diplôme d'Ingénieur", "Informatique & IA", "2016-09-01", "2021-06-30", "Spécialisation Intelligence Artificielle et systèmes distribués."]],
    exp: [
      ["DeepTech Tunisia", "Lead AI Engineer", "Tunis", "2024-01-01", null, true, "Conception d'agents multi-outils LangChain/Groq et RAG sur PostgreSQL."],
      ["DataSphere Labs", "AI Engineer", "Tunis", "2021-10-01", "2023-12-31", false, "Développement de microservices FastAPI et déploiement Docker de modèles LLM."],
    ],
    sk: [["Python", "EXPERT", 5], ["LangChain", "EXPERT", 3], ["Groq", "ADVANCED", 2], ["LLM", "EXPERT", 4], ["RAG", "EXPERT", 3], ["FastAPI", "ADVANCED", 4], ["Docker", "ADVANCED", 4], ["PostgreSQL", "ADVANCED", 5]],
  },
  {
    n: 2, h: "Senior Frontend Architect Angular", l: "Ariana",
    b: "Architecte frontend spécialisé Angular et écosystème réactif RxJS/NgRx sur des applications SaaS bancaires et télécoms.",
    edu: [["ENSI", "Diplôme d'Ingénieur", "Génie Logiciel", "2015-09-01", "2020-06-30", "Projet de fin d'études sur les micro-frontends Angular."]],
    exp: [
      ["FinCore Digital", "Frontend Architect", "Ariana", "2023-06-01", null, true, "Refonte monorepo Angular, gestion d'état NgRx et tests E2E Cypress."],
      ["Vermeg Partner", "Senior Angular Developer", "Tunis", "2020-10-01", "2023-05-31", false, "Développement de modules financiers critiques en TypeScript et RxJS."],
    ],
    sk: [["Angular", "EXPERT", 6], ["TypeScript", "EXPERT", 6], ["RxJS", "EXPERT", 5], ["NgRx", "ADVANCED", 4], ["HTML/CSS", "EXPERT", 6], ["Cypress", "ADVANCED", 3], ["Git", "EXPERT", 6]],
  },
  {
    n: 3, h: "Senior Full-Stack React / Node.js", l: "Tunis",
    b: "Développeur full-stack orienté performance et scalabilité, expert React, Node.js, TypeScript et architectures PostgreSQL/Redis.",
    edu: [["ESPRIT", "Diplôme d'Ingénieur", "Développement Web & Mobile", "2016-09-01", "2021-06-30", "Mention très bien, parcours Full-Stack."]],
    exp: [
      ["CloudNexis", "Senior Full-Stack Engineer", "Tunis", "2023-09-01", null, true, "Lead technique plateforme SaaS React/TypeScript et API Express/Redis."],
      ["WebFactory TN", "Full-Stack Developer", "Tunis", "2021-10-01", "2023-08-31", false, "Développement d'APIs REST sécurisées Node.js/PostgreSQL conteneurisées."],
    ],
    sk: [["React", "EXPERT", 5], ["Node.js", "EXPERT", 5], ["TypeScript", "EXPERT", 4.5], ["Express", "ADVANCED", 5], ["PostgreSQL", "ADVANCED", 5], ["Redis", "ADVANCED", 3], ["Docker", "ADVANCED", 4]],
  },
  {
    n: 4, h: "Senior Computer Vision Engineer", l: "Sfax",
    b: "Ingénieur vision par ordinateur avec 5 ans en détection d'objets temps réel, segmentation médicale et optimisation GPU CUDA.",
    edu: [["ENIS", "Diplôme d'Ingénieur", "Génie Électrique & Vision", "2016-09-01", "2021-06-30", "PFE sur la détection temps réel par YOLO."], ["FSS Sfax", "Master Recherche", "Vision & Robotique", "2020-09-01", "2021-09-30", "Publication sur l'optimisation TensorRT/CUDA."]],
    exp: [
      ["VisionMed AI", "Senior Computer Vision Engineer", "Sfax", "2023-10-01", null, true, "Pipelines PyTorch/YOLO/OpenCV accélérés CUDA exposés via FastAPI."],
      ["SmartFactory TN", "ML Vision Engineer", "Sfax", "2021-11-01", "2023-09-30", false, "Contrôle qualité visuel industriel sous Docker."],
    ],
    sk: [["Python", "EXPERT", 5], ["PyTorch", "EXPERT", 5], ["OpenCV", "EXPERT", 5], ["YOLO", "EXPERT", 4], ["CUDA", "ADVANCED", 3.5], ["FastAPI", "ADVANCED", 3], ["Docker", "ADVANCED", 4]],
  },
  {
    n: 5, h: "Principal DevOps & Cloud Engineer", l: "Sousse",
    b: "Expert Kubernetes, AWS et Infrastructure as Code (Terraform) avec 7 ans d'expérience en fiabilité et automatisation CI/CD.",
    edu: [["ENISo", "Diplôme d'Ingénieur", "Systèmes & Réseaux", "2014-09-01", "2019-06-30", "Administration Linux et virtualisation."]],
    exp: [
      ["GlobalCloud Ops", "Principal DevOps Engineer", "Sousse", "2023-01-01", null, true, "Plateformes Kubernetes multi-régions sur AWS et modules Terraform."],
      ["NetScale Systems", "DevOps Engineer", "Sousse", "2020-10-01", "2022-12-31", false, "Industrialisation CI/CD GitLab/GitHub Actions et scripts Python."],
      ["Sousse Hosting", "Linux SysAdmin", "Sousse", "2019-09-01", "2020-09-30", false, "Supervision serveurs Linux et conteneurisation Docker."],
    ],
    sk: [["Docker", "EXPERT", 7], ["Kubernetes", "EXPERT", 5.5], ["AWS", "EXPERT", 6], ["Terraform", "EXPERT", 5], ["Linux", "EXPERT", 7], ["CI/CD", "EXPERT", 6], ["Python", "ADVANCED", 5]],
  },
  {
    n: 6, h: "Senior Backend Java / Spring Boot", l: "Tunis",
    b: "Ingénieur backend senior spécialisé microservices distribués Java, Spring Boot, Kafka et bases relationnelles critiques.",
    edu: [["INSAT", "Diplôme d'Ingénieur", "Réseaux & Télécoms", "2015-09-01", "2020-06-30", "Architecture distribuée et bases de données."]],
    exp: [
      ["BankTech Hub", "Senior Java Engineer", "Tunis", "2023-03-01", null, true, "Architecture microservices Spring Boot, streaming Kafka et PostgreSQL."],
      ["MedSoft Solutions", "Java Backend Developer", "Tunis", "2020-10-01", "2023-02-28", false, "Migration d'un monolithe vers des services Java conteneurisés Docker."],
    ],
    sk: [["Java", "EXPERT", 6], ["Spring Boot", "EXPERT", 6], ["Microservices", "EXPERT", 5], ["PostgreSQL", "ADVANCED", 5], ["Kafka", "ADVANCED", 4], ["Docker", "ADVANCED", 4]],
  },
  {
    n: 7, h: "Senior Data Engineer", l: "Ariana",
    b: "Data Engineer confirmé maîtrisant les architectures Lakehouse, Spark, Airflow, dbt et l'orchestration cloud AWS.",
    edu: [["SUP'COM", "Diplôme d'Ingénieur", "Data & Cloud", "2016-09-01", "2021-06-30", "Traitement massif de données distribuées."]],
    exp: [
      ["DataPulse", "Senior Data Engineer", "Ariana", "2023-08-01", null, true, "Pipelines Airflow/dbt sur AWS et jobs Spark haute volumétrie."],
      ["InsightAI TN", "Data Engineer", "Tunis", "2021-10-01", "2023-07-31", false, "Modélisation analytique PostgreSQL et ingestion Python."],
    ],
    sk: [["Python", "EXPERT", 5], ["SQL", "EXPERT", 5], ["Apache Spark", "ADVANCED", 4], ["Airflow", "EXPERT", 4], ["PostgreSQL", "ADVANCED", 5], ["dbt", "ADVANCED", 3], ["AWS", "ADVANCED", 4]],
  },
  {
    n: 8, h: "Senior Mobile Engineer Flutter & Native", l: "Tunis",
    b: "Développeur mobile senior spécialisé Flutter/Dart et natif Android Kotlin avec publications sur les stores à grande échelle.",
    edu: [["FST Tunis", "Master Professionnel", "Génie Logiciel Mobile", "2019-09-01", "2021-06-30", "Applications mobiles cross-platform."], ["FST Tunis", "Licence", "Sciences Informatiques", "2016-09-01", "2019-06-30", "Bases de données et programmation objet."]],
    exp: [
      ["PayMobile TN", "Senior Mobile Engineer", "Tunis", "2024-02-01", null, true, "Application fintech Flutter/Kotlin, intégration REST API et CI/CD mobile."],
      ["AppStudio Tunis", "Mobile Developer", "Tunis", "2022-04-01", "2024-01-31", false, "Conception d'apps Flutter/Firebase avec plus de 100k téléchargements."],
    ],
    sk: [["Flutter", "EXPERT", 4.5], ["Dart", "EXPERT", 4.5], ["Kotlin", "ADVANCED", 3.5], ["Firebase", "ADVANCED", 4], ["REST API", "EXPERT", 4.5], ["CI/CD", "ADVANCED", 3]],
  },
  {
    n: 9, h: "Senior Cybersecurity & AppSec Engineer", l: "Ben Arous",
    b: "Spécialiste sécurité applicative et pentesting avec 6 ans d'expérience en audits OWASP, durcissement Linux et DevSecOps.",
    edu: [["TEK-UP", "Diplôme d'Ingénieur", "Cybersécurité", "2015-09-01", "2020-06-30", "Cryptographie et sécurité offensive."]],
    exp: [
      ["SecuShield TN", "Senior AppSec Engineer", "Ben Arous", "2023-05-01", null, true, "Tests d'intrusion, remédiation OWASP et sécurisation des images Docker."],
      ["CyberGuard Maghreb", "Security Consultant", "Tunis", "2020-10-01", "2023-04-30", false, "Audits réseau, automatisation Python et hardening Linux."],
    ],
    sk: [["Linux", "EXPERT", 6], ["Pentesting", "EXPERT", 5.5], ["OWASP", "EXPERT", 6], ["Python", "ADVANCED", 5], ["Network Security", "EXPERT", 6], ["Docker", "ADVANCED", 4]],
  },
  {
    n: 10, h: "Senior Backend .NET / C# Architect", l: "Sfax",
    b: "Architecte backend Microsoft .NET avec 6 ans sur ASP.NET Core, SQL Server, Azure et architectures orientées microservices.",
    edu: [["ENIS", "Diplôme d'Ingénieur", "Génie Informatique", "2015-09-01", "2020-06-30", "Conception UML et systèmes distribués."]],
    exp: [
      ["ErpCloud Sfax", "Backend Architect .NET", "Sfax", "2023-04-01", null, true, "Conception microservices ASP.NET Core sur Azure et conteneurs Docker."],
      ["Sfax Digital Solutions", "Senior .NET Developer", "Sfax", "2020-10-01", "2023-03-31", false, "APIs C# performantes et optimisation SQL Server."],
    ],
    sk: [["C#", "EXPERT", 6], [".NET", "EXPERT", 6], ["ASP.NET Core", "EXPERT", 5.5], ["SQL Server", "EXPERT", 6], ["Azure", "ADVANCED", 4.5], ["Docker", "ADVANCED", 3.5], ["Microservices", "ADVANCED", 4]],
  },

  // === B. 10 PROFILS MOYENS / CONFIRMÉS (1.5 à 3.5 ans) ===
  {
    n: 11, h: "Développeur IA & Automation", l: "Tunis",
    b: "Développeur IA pragmatique spécialisé en automatisation de workflows n8n, intégration LLM Groq et agents LangChain/FastAPI.",
    edu: [["ISI Ariana", "Master Professionnel", "Intelligence Artificielle", "2022-09-01", "2024-06-30", "Systèmes conversationnels et NLP."]],
    exp: [
      ["AutoFlow AI", "Développeur IA & Automation", "Tunis", "2025-10-01", null, true, "Création de pipelines LangChain/Groq et workflows n8n reliés à FastAPI."],
      ["InnovIA Startup", "Junior AI Developer", "Tunis", "2024-09-01", "2025-09-30", false, "Prototypage de chatbots LLM en Python et automatisations métier."],
    ],
    sk: [["Python", "ADVANCED", 2], ["LangChain", "ADVANCED", 1.5], ["Groq", "INTERMEDIATE", 1], ["LLM", "ADVANCED", 2], ["n8n", "ADVANCED", 1.5], ["FastAPI", "INTERMEDIATE", 2]],
  },
  {
    n: 12, h: "Développeur Frontend Angular", l: "Ariana",
    b: "Développeur Angular confirmé avec 3 ans d'expérience en interfaces B2B réactives TypeScript, RxJS et SCSS.",
    edu: [["EPI Sousse", "Diplôme d'Ingénieur", "Génie Logiciel", "2018-09-01", "2023-06-30", "Développement frontend moderne."]],
    exp: [
      ["SoftBridge TN", "Développeur Angular", "Ariana", "2025-04-01", null, true, "Intégration d'APIs REST complexes et optimisation des performances Angular."],
      ["DigiCore", "Développeur Frontend Angular", "Tunis", "2023-10-01", "2025-03-31", false, "Développement de composants réutilisables TypeScript/RxJS/SCSS."],
    ],
    sk: [["Angular", "ADVANCED", 3], ["TypeScript", "ADVANCED", 3], ["RxJS", "INTERMEDIATE", 2.5], ["SCSS", "ADVANCED", 3], ["REST API", "ADVANCED", 3], ["Git", "ADVANCED", 3]],
  },
  {
    n: 13, h: "Développeur Full-Stack MERN", l: "Sousse",
    b: "Développeur full-stack JavaScript/MERN appréciant le code clair, les APIs Express fiables et le déploiement Docker.",
    edu: [["ISITCom", "Master Professionnel", "Développement Web", "2021-09-01", "2023-06-30", "Conception d'applications cloud-native."]],
    exp: [
      ["SahelTech", "Développeur Full-Stack MERN", "Sousse", "2024-05-01", null, true, "Modules React, Node.js/Express et bases MongoDB conteneurisées."],
    ],
    sk: [["React", "ADVANCED", 2.5], ["Node.js", "ADVANCED", 2.5], ["Express", "INTERMEDIATE", 2.5], ["MongoDB", "INTERMEDIATE", 2], ["JavaScript", "ADVANCED", 3], ["Docker", "INTERMEDIATE", 1.5]],
  },
  {
    n: 14, h: "Data Scientist ML / NLP", l: "Tunis",
    b: "Data Scientist orienté NLP et apprentissage supervisé avec 2 ans d'expérience en modélisation Python, Scikit-learn et PyTorch.",
    edu: [["FSEGT", "Master Data Science", "Science des Données", "2022-09-01", "2024-06-30", "Classification de textes multilingues FR/AR."]],
    exp: [
      ["TextAnalytics TN", "Data Scientist", "Tunis", "2024-10-01", null, true, "Fine-tuning de modèles NLP PyTorch, analyse exploratoire Pandas et SQL."],
    ],
    sk: [["Python", "ADVANCED", 2], ["Scikit-learn", "ADVANCED", 2], ["PyTorch", "INTERMEDIATE", 1.5], ["NLP", "ADVANCED", 2], ["SQL", "INTERMEDIATE", 2], ["Pandas", "ADVANCED", 2.5]],
  },
  {
    n: 15, h: "Développeur Frontend React / Next.js", l: "Nabeul",
    b: "Spécialiste interfaces rapides React/Next.js avec SSR, design systems Tailwind CSS et intégration GraphQL.",
    edu: [["ISET Nabeul", "Licence", "Développement Systèmes d'Info", "2020-09-01", "2023-06-30", "Interfaces web modernes et accessibilité."]],
    exp: [
      ["CapBon Digital", "Développeur React / Next.js", "Nabeul", "2024-04-01", null, true, "Création de portails e-commerce Next.js/TypeScript et clients GraphQL."],
    ],
    sk: [["React", "ADVANCED", 2.5], ["Next.js", "ADVANCED", 2], ["TypeScript", "INTERMEDIATE", 2], ["Tailwind CSS", "ADVANCED", 2.5], ["GraphQL", "INTERMEDIATE", 1.5]],
  },
  {
    n: 16, h: "Développeur Backend Python / Django", l: "Monastir",
    b: "Développeur backend rigoureux spécialisé Django, tâches asynchrones Celery et bases PostgreSQL en environnement Docker.",
    edu: [["FSM Monastir", "Master Professionnel", "Génie Logiciel", "2021-09-01", "2023-06-30", "Architecture MVC et APIs REST."]],
    exp: [
      ["SahelCloud", "Développeur Backend Python", "Monastir", "2023-10-01", null, true, "APIs Django REST, files Celery et optimisation requêtes PostgreSQL."],
    ],
    sk: [["Python", "ADVANCED", 3], ["Django", "ADVANCED", 3], ["PostgreSQL", "ADVANCED", 2.5], ["Celery", "INTERMEDIATE", 2], ["Docker", "INTERMEDIATE", 2], ["REST API", "ADVANCED", 3]],
  },
  {
    n: 17, h: "Développeur PHP / Symfony & Laravel", l: "Sfax",
    b: "Développeur web backend PHP maîtrisant Symfony et Laravel pour la maintenance et l'évolution d'applications métier MySQL.",
    edu: [["ISIMS Sfax", "Licence", "Informatique de Gestion", "2020-09-01", "2023-06-30", "Applications de gestion PHP/MySQL."]],
    exp: [
      ["SfaxWeb Pro", "Développeur PHP", "Sfax", "2023-10-01", null, true, "Développement ERP Symfony/Laravel, scripts JS et versioning Git."],
    ],
    sk: [["PHP", "ADVANCED", 3], ["Symfony", "ADVANCED", 2.5], ["Laravel", "INTERMEDIATE", 2], ["MySQL", "ADVANCED", 3], ["JavaScript", "INTERMEDIATE", 2.5], ["Git", "ADVANCED", 3]],
  },
  {
    n: 18, h: "Ingénieur QA & Test Automation", l: "Ariana",
    b: "Ingénieur qualité logicielle focalisé automatisation E2E (Playwright, Cypress, Selenium), tests API Postman et intégration CI/CD.",
    edu: [["ESPRIT", "Diplôme d'Ingénieur", "Qualité & Génie Logiciel", "2019-09-01", "2024-06-30", "Automatisation de tests logiciels."]],
    exp: [
      ["QualityFirst TN", "QA Automation Engineer", "Ariana", "2024-05-01", null, true, "Suites de tests Playwright/Cypress intégrées aux pipelines CI/CD."],
    ],
    sk: [["Selenium", "ADVANCED", 2.5], ["Cypress", "ADVANCED", 2], ["Playwright", "INTERMEDIATE", 1.5], ["JavaScript", "INTERMEDIATE", 2], ["Postman", "ADVANCED", 2.5], ["CI/CD", "INTERMEDIATE", 1.5]],
  },
  {
    n: 19, h: "Développeur Mobile React Native", l: "Tunis",
    b: "Développeur mobile cross-platform React Native/TypeScript avec 2 ans d'expérience en gestion d'état Redux et Firebase.",
    edu: [["INSAT", "Licence", "Informatique", "2021-09-01", "2024-06-30", "Applications mobiles hybrides."]],
    exp: [
      ["MobilyTN", "Développeur React Native", "Tunis", "2024-10-01", null, true, "Applications iOS/Android connectées à Firebase et APIs REST."],
    ],
    sk: [["React Native", "ADVANCED", 2], ["TypeScript", "INTERMEDIATE", 2], ["Redux", "INTERMEDIATE", 1.5], ["Firebase", "INTERMEDIATE", 2], ["REST API", "ADVANCED", 2]],
  },
  {
    n: 20, h: "Data Analyst & BI Developer", l: "Bizerte",
    b: "Analyste décisionnel spécialisé tableaux de bord Power BI, modélisation SQL/PostgreSQL et automatisation Python.",
    edu: [["FSB Bizerte", "Master", "Business Intelligence", "2022-09-01", "2024-06-30", "Entrepôts de données et visualisation."]],
    exp: [
      ["NordData BI", "Data Analyst", "Bizerte", "2024-10-01", null, true, "Dashboards KPI Power BI, requêtes SQL complexes et scripts Python."],
    ],
    sk: [["SQL", "ADVANCED", 2], ["Power BI", "ADVANCED", 2], ["Python", "INTERMEDIATE", 1.5], ["Excel", "EXPERT", 3], ["PostgreSQL", "INTERMEDIATE", 2], ["Data Visualization", "ADVANCED", 2]],
  },

  // === C. 10 PROFILS DÉBUTANTS / JUNIORS / STAGIAIRES (0 à 1 an) ===
  {
    n: 21, h: "Junior IA & Workflow Automation", l: "Tunis",
    b: "Jeune diplômé passionné par l'automatisation no-code n8n, les prompts LLM et le scripting Python pour l'entreprise.",
    edu: [["ISI Ariana", "Licence", "Sciences Informatiques", "2023-09-01", "2026-06-30", "PFE sur l'automatisation documentaire avec LLM."]],
    exp: [
      ["AutoLab TN", "Stagiaire IA & Automation", "Tunis", "2026-02-01", "2026-07-31", false, "Création de workflows n8n et petits scripts Python/SQL."],
    ],
    sk: [["Python", "INTERMEDIATE", 0.5], ["n8n", "INTERMEDIATE", 0.5], ["LLM", "BEGINNER", 0.5], ["SQL", "BEGINNER", 0.5], ["Git", "BEGINNER", 0.5]],
  },
  {
    n: 22, h: "Junior Frontend Angular", l: "Sousse",
    b: "Développeur frontend junior motivé ayant réalisé un stage de 8 mois sur Angular et TypeScript.",
    edu: [["ISSAT Sousse", "Licence", "Génie Logiciel", "2023-09-01", "2026-06-30", "Projets académiques Angular et REST."]],
    exp: [
      ["CodeWave Sousse", "Stagiaire Angular", "Sousse", "2026-01-01", "2026-08-31", false, "Intégration de pages responsives Angular, HTML/CSS et TypeScript."],
    ],
    sk: [["Angular", "INTERMEDIATE", 0.7], ["TypeScript", "BEGINNER", 0.7], ["HTML/CSS", "INTERMEDIATE", 1], ["Git", "BEGINNER", 0.7]],
  },
  {
    n: 23, h: "Junior Full-Stack JavaScript", l: "Ariana",
    b: "Développeur full-stack junior avec 1 an d'expérience sur React, Node.js, Express et PostgreSQL.",
    edu: [["ISET Charguia", "Licence", "Technologies de l'Informatique", "2022-09-01", "2025-06-30", "Projet de fin d'études MERN/PostgreSQL."]],
    exp: [
      ["StartUp Hub TN", "Développeur Full-Stack Junior", "Ariana", "2025-11-01", null, true, "Développement de features React et endpoints Express/PostgreSQL."],
    ],
    sk: [["React", "INTERMEDIATE", 1], ["Node.js", "INTERMEDIATE", 1], ["Express", "INTERMEDIATE", 1], ["PostgreSQL", "BEGINNER", 1], ["JavaScript", "INTERMEDIATE", 1]],
  },
  {
    n: 24, h: "Stagiaire PFE Computer Vision", l: "Sfax",
    b: "Étudiant ingénieur en dernière année, passionné par la vision par ordinateur OpenCV, YOLO et PyTorch.",
    edu: [["ENIS", "Cycle Ingénieur", "Génie Informatique", "2023-09-01", "2026-06-30", "Options IA et traitement d'images."]],
    exp: [
      ["LabVision Sfax", "Stagiaire PFE", "Sfax", "2026-02-01", "2026-07-31", false, "Détection de panneaux routiers avec YOLO, OpenCV et PyTorch."],
    ],
    sk: [["Python", "INTERMEDIATE", 0.5], ["OpenCV", "BEGINNER", 0.5], ["YOLO", "BEGINNER", 0.5], ["PyTorch", "BEGINNER", 0.5]],
  },
  {
    n: 25, h: "Junior Backend Java", l: "Monastir",
    b: "Développeur Java junior rigoureux avec 10 mois de pratique Spring Boot, SQL et gestion de version Git.",
    edu: [["ISIMM Monastir", "Licence", "Informatique", "2022-09-01", "2025-06-30", "Programmation Java orientée objet."]],
    exp: [
      ["SahelDev", "Développeur Java Junior", "Monastir", "2026-02-01", null, true, "Maintenance d'APIs Spring Boot et écriture de requêtes SQL."],
    ],
    sk: [["Java", "INTERMEDIATE", 0.8], ["Spring Boot", "BEGINNER", 0.8], ["SQL", "INTERMEDIATE", 0.8], ["Git", "BEGINNER", 0.8]],
  },
  {
    n: 26, h: "Junior DevOps & Linux", l: "Tunis",
    b: "Junior infrastructure curieux et autonome, formé à Docker, l'administration Linux, Bash et aux bases CI/CD.",
    edu: [["ISET Rades", "Licence", "Réseaux & Systèmes", "2023-09-01", "2026-06-30", "Administration systèmes open-source."]],
    exp: [
      ["HostTN", "Stagiaire DevOps", "Tunis", "2026-02-01", "2026-07-31", false, "Conteneurisation Docker d'apps internes et scripts Bash."],
    ],
    sk: [["Docker", "BEGINNER", 0.5], ["Linux", "INTERMEDIATE", 0.5], ["Git", "INTERMEDIATE", 0.5], ["Bash", "BEGINNER", 0.5], ["CI/CD", "BEGINNER", 0.5]],
  },
  {
    n: 27, h: "Junior Mobile Flutter", l: "Nabeul",
    b: "Développeur mobile junior Flutter/Dart avec 9 mois d'expérience en intégration Firebase et bonnes pratiques UI.",
    edu: [["ISET Nabeul", "Licence", "Développement Mobile", "2022-09-01", "2025-06-30", "Conception d'applications Flutter."]],
    exp: [
      ["Nabeul Apps", "Développeur Flutter Junior", "Nabeul", "2026-03-01", null, true, "Écrans mobiles Flutter, authentification Firebase et suivi Git."],
    ],
    sk: [["Flutter", "INTERMEDIATE", 0.8], ["Dart", "INTERMEDIATE", 0.8], ["Firebase", "BEGINNER", 0.8], ["Git", "BEGINNER", 0.8]],
  },
  {
    n: 28, h: "Développeur Vue.js Junior", l: "Ben Arous",
    b: "Développeur frontend junior avec 1 an d'expérience en Vue.js, JavaScript moderne, HTML/CSS et intégration d'APIs REST.",
    edu: [["ISG Tunis", "Licence", "Informatique Appliquée", "2022-09-01", "2025-06-30", "Interfaces web réactives."]],
    exp: [
      ["WebSud TN", "Développeur Vue.js Junior", "Ben Arous", "2025-11-01", null, true, "Développement de vues Vue.js et consommation d'APIs REST."],
    ],
    sk: [["Vue.js", "INTERMEDIATE", 1], ["JavaScript", "INTERMEDIATE", 1], ["HTML/CSS", "INTERMEDIATE", 1], ["REST API", "BEGINNER", 1]],
  },
  {
    n: 29, h: "Junior Data Science", l: "Tunis",
    b: "Jeune analyste/data scientist débutant avec 5 mois de stage sur Python, Pandas, Scikit-learn et SQL.",
    edu: [["ESSAI Tunis", "Licence", "Statistique & Data", "2023-09-01", "2026-06-30", "Probabilités, apprentissage automatique et SQL."]],
    exp: [
      ["DataStart TN", "Stagiaire Data Science", "Tunis", "2026-02-01", "2026-06-30", false, "Nettoyage de datasets Pandas et modèles de régression Scikit-learn."],
    ],
    sk: [["Python", "INTERMEDIATE", 0.5], ["Pandas", "BEGINNER", 0.5], ["Scikit-learn", "BEGINNER", 0.5], ["SQL", "BEGINNER", 0.5]],
  },
  {
    n: 30, h: "Développeur Web Junior PHP / WordPress", l: "Bizerte",
    b: "Développeur web junior polyvalent spécialisé sites vitrines, thèmes WordPress, PHP/MySQL et intégration HTML/CSS/JS.",
    edu: [["ISET Bizerte", "Licence", "Multimédia & Web", "2022-09-01", "2025-06-30", "Création et déploiement de sites web."]],
    exp: [
      ["Bizerte Digital", "Développeur Web Junior", "Bizerte", "2025-11-01", null, true, "Réalisation de sites WordPress et scripts PHP/MySQL pour PME."],
    ],
    sk: [["PHP", "INTERMEDIATE", 1], ["MySQL", "BEGINNER", 1], ["HTML/CSS", "INTERMEDIATE", 1], ["JavaScript", "BEGINNER", 1]],
  },
];

async function ensureSkill(client, name, cache) {
  const key = name.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const ins = await client.query(
    "INSERT INTO skills (name, category) VALUES ($1, 'Technical') ON CONFLICT DO NOTHING RETURNING skill_id",
    [name]
  );
  const row = ins.rows[0] || (await client.query("SELECT skill_id FROM skills WHERE LOWER(name) = LOWER($1)", [name])).rows[0];
  cache.set(key, row.skill_id);
  return row.skill_id;
}

async function run() {
  const isClean = process.argv.includes("--clean");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const del = await client.query("DELETE FROM users WHERE email LIKE 'user%@talentai.test' AND role = 'CANDIDATE'");
    if (isClean) {
      await client.query("COMMIT");
      console.log(`✓ Nettoyage terminé : ${del.rowCount} utilisateur(s) @talentai.test supprimé(s).`);
      return;
    }

    const passwordHash = await bcrypt.hash("12345678", 10);
    const skillCache = new Map();
    let eduCount = 0, expCount = 0, skillLinks = 0;

    for (const p of PROFILES) {
      const { rows } = await client.query(
        `INSERT INTO users (full_name, email, password_hash, is_verified, role)
         VALUES ($1, $2, $3, TRUE, 'CANDIDATE') RETURNING user_id`,
        [`User ${p.n}`, `user${p.n}@talentai.test`, passwordHash]
      );
      const userId = rows[0].user_id;
      await client.query(
        "INSERT INTO candidates (user_id, role, location, headline, bio) VALUES ($1, 'CANDIDATE', $2, $3, $4)",
        [userId, p.l, p.h, p.b]
      );
      for (const [inst, deg, field, start, end, desc] of p.edu) {
        await client.query(
          `INSERT INTO education (candidate_id, institution, degree, field, start_date, end_date, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [userId, inst, deg, field, start, end, desc]
        );
        eduCount++;
      }
      for (const [comp, pos, loc, start, end, cur, desc] of p.exp) {
        await client.query(
          `INSERT INTO experience (candidate_id, company, position, location, start_date, end_date, is_current, description)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [userId, comp, pos, loc, start, end, cur, desc]
        );
        expCount++;
      }
      for (const [name, level, years] of p.sk) {
        const skillId = await ensureSkill(client, name, skillCache);
        await client.query(
          "INSERT INTO candidate_skills (candidate_id, skill_id, level, years) VALUES ($1, $2, $3, $4)",
          [userId, skillId, level, years]
        );
        skillLinks++;
      }
    }

    await client.query("COMMIT");
    console.log(`✓ Seed réussi : ${PROFILES.length} utilisateurs créés (remplacés : ${del.rowCount})`);
    console.log(`  - Formations insérées : ${eduCount}`);
    console.log(`  - Expériences insérées : ${expCount}`);
    console.log(`  - Compétences liées : ${skillLinks}`);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("✗ Seed échoué :", err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

run();
