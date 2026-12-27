const pool = require("./config/database");

const initialSkills = [
  // Programming languages
  { name: "JavaScript", category: "Programming Language" },
  { name: "TypeScript", category: "Programming Language" },
  { name: "Python", category: "Programming Language" },
  { name: "Java", category: "Programming Language" },
  { name: "C#", category: "Programming Language" },
  { name: "PHP", category: "Programming Language" },
  { name: "Ruby", category: "Programming Language" },
  { name: "Go", category: "Programming Language" },
  { name: "Rust", category: "Programming Language" },
  { name: "SQL", category: "Programming Language" },
  
  // Frontend
  { name: "React", category: "Frontend Framework" },
  { name: "Vue.js", category: "Frontend Framework" },
  { name: "Angular", category: "Frontend Framework" },
  { name: "HTML", category: "Frontend" },
  { name: "CSS", category: "Frontend" },
  { name: "Tailwind CSS", category: "Frontend" },
  
  // Backend
  { name: "Node.js", category: "Backend Framework" },
  { name: "Express.js", category: "Backend Framework" },
  { name: "Django", category: "Backend Framework" },
  { name: "FastAPI", category: "Backend Framework" },
  { name: "Spring Boot", category: "Backend Framework" },
  { name: "Laravel", category: "Backend Framework" },
  
  // Databases
  { name: "PostgreSQL", category: "Database" },
  { name: "MySQL", category: "Database" },
  { name: "MongoDB", category: "Database" },
  { name: "Redis", category: "Database" },
  
  // DevOps & Tools
  { name: "Git", category: "Version Control" },
  { name: "Docker", category: "DevOps" },
  { name: "Kubernetes", category: "DevOps" },
  { name: "AWS", category: "Cloud Platform" },
  { name: "Azure", category: "Cloud Platform" },
  { name: "CI/CD", category: "DevOps" },
  
  // AI/ML
  { name: "Machine Learning", category: "AI/ML" },
  { name: "TensorFlow", category: "AI/ML" },
  { name: "PyTorch", category: "AI/ML" },
  { name: "Natural Language Processing", category: "AI/ML" },
  
  // Soft skills
  { name: "Communication", category: "Soft Skill" },
  { name: "Team Leadership", category: "Soft Skill" },
  { name: "Problem Solving", category: "Soft Skill" },
  { name: "Project Management", category: "Soft Skill" },
];

async function seed() {
  try {
    console.log("Seeding skills...");
    
    for (const skill of initialSkills) {
      await pool.query(
        "INSERT INTO skills (name, category) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [skill.name, skill.category]
      );
    }
    
    console.log(`✓ Seeded ${initialSkills.length} skills successfully!`);
    process.exit(0);
  } catch (error) {
    console.error("✗ Seed failed:", error.message);
    process.exit(1);
  }
}

seed();
