const router = require("express").Router();
const multer = require("multer");
const { z } = require("zod");
const pool = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth");
const path = require("path");
const fs = require("fs").promises;
const pdfParse = require("pdf-parse-fork");
const mammoth = require("mammoth");

const handle = (fn) => (req, res, next) => fn(req, res).catch(next);

// Configure multer for file upload
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../../uploads/cvs');
    await fs.mkdir(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, `cv-${req.user.id}-${uniqueSuffix}${path.extname(file.originalname)}`);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['.pdf', '.docx', '.txt'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, DOCX, and TXT files are supported'));
    }
  }
});

const monthPattern = "(?:jan(?:uary|vier)?|feb(?:ruary)?|févr?(?:uary|ier)?|mar(?:ch|s)?|apr(?:il)?|avr(?:il)?|may|mai|jun(?:e|i)?|juin|jul(?:y|let)?|juillet|aug(?:ust|ût)?|août|sep(?:t(?:ember|embre)?)?|oct(?:ober|obre)?|nov(?:ember|embre)?|dec(?:ember)?|déc(?:embre)?)";
const datePartPattern = `(?:\\d{1,2}[/-]\\d{1,2}[/-]\\d{4}|\\d{4}[/-]\\d{1,2}|\\d{1,2}[/-]\\d{4}|\\d{4}|${monthPattern}\\.?\\s+\\d{4})`;
const dateRangePattern = new RegExp(
  `(${datePartPattern})\\s*(?:-|–|—|to|until|à|au)\\s*(present|current|now|présent|actuel|${datePartPattern})`,
  "i"
);

function parseDatePart(value, endOfMonth = false) {
  const date = value.trim().toLowerCase().replace(/\./g, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  let year;
  let month = endOfMonth ? 12 : 1;
  let day = endOfMonth ? 31 : 1;
  let match = date.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);

  if (match) {
    day = Number(match[1]);
    month = Number(match[2]);
    year = Number(match[3]);
  } else if ((match = date.match(/^(\d{4})[/-](\d{1,2})$/))) {
    year = Number(match[1]);
    month = Number(match[2]);
  } else if ((match = date.match(/^(\d{1,2})[/-](\d{4})$/))) {
    month = Number(match[1]);
    year = Number(match[2]);
  } else if ((match = date.match(/^(\d{4})$/))) {
    year = Number(match[1]);
  } else if ((match = date.match(/^([a-z]+)\s+(\d{4})$/))) {
    const months = {
      jan: 1, janv: 1, feb: 2, fev: 2, mar: 3, apr: 4, avr: 4, may: 5, mai: 5,
      jun: 6, june: 6, juin: 6, jul: 7, july: 7, juillet: 7, aug: 8, aou: 8,
      sep: 9, sept: 9, oct: 10, octobre: 10, nov: 11, dec: 12
    };
    month = months[match[1]] || months[match[1].slice(0, 3)];
    year = Number(match[2]);
  }

  if (!year || !month || month > 12 || day > 31) return null;
  if (endOfMonth && day === 31) {
    day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function findDateRange(line) {
  const match = dateRangePattern.exec(line);
  if (!match) return null;
  const startDate = parseDatePart(match[1]);
  const isCurrent = /^(present|current|now|présent|actuel)$/i.test(match[2]);
  const endDate = isCurrent ? null : parseDatePart(match[2], true);
  if (!startDate || (!isCurrent && !endDate)) return null;
  return { startDate, endDate, isCurrent, index: match.index, length: match[0].length };
}

function normalizeHeading(line) {
  return line.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/:$/, "").trim();
}

function isLocationText(value) {
  return /(?:^[A-ZÀ-ÿ][\wÀ-ÿ .'-]+,\s*[A-ZÀ-ÿ]|^(?:location|based in|ville|adresse)\s*:)/i.test(value.trim());
}

function splitTitleAndOrganization(value) {
  const parts = value.split(/\s+\|\s+|\s+@\s+|\s+at\s+|\s+[-–]\s+/i).map(part => part.trim()).filter(Boolean);
  return parts.length > 1
    ? { title: parts[0], organization: parts.slice(1).join(" - ") }
    : { title: value.trim(), organization: "" };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Improved CV text parser (extracts basic info from plain text)
function parseCV(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(line => line);
  
  const result = {
    name: null,
    email: null,
    phone: null,
    location: null,
    headline: null,
    bio: null,
    linkedin: null,
    github: null,
    portfolio: null,
    education: [],
    experience: [],
    skills: []
  };

  console.log('=== Starting CV Parse ===');
  console.log('Total lines:', lines.length);

  // Extract email (works in any language)
  const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9_-]+)/gi;
  const emailMatches = text.match(emailRegex);
  if (emailMatches && emailMatches.length > 0) {
    result.email = emailMatches[0];
    console.log('✓ Found email:', result.email);
  }

  // Extract phone - international format
  const phoneRegex = /(\+\d{1,4}[\s.-]?)?\(?\d{1,4}\)?[\s.-]?\d{1,4}[\s.-]?\d{1,4}[\s.-]?\d{1,4}/g;
  const phoneMatches = text.match(phoneRegex);
  if (phoneMatches && phoneMatches.length > 0) {
    for (const match of phoneMatches) {
      // Look for phone with + or long enough number
      if ((match.includes('+') && match.length >= 12) || match.replace(/\D/g, '').length >= 10) {
        result.phone = match.trim();
        console.log('✓ Found phone:', result.phone);
        break;
      }
    }
  }

  // Extract LinkedIn
  const linkedinRegex = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w-]+/gi;
  const linkedinMatches = text.match(linkedinRegex);
  if (linkedinMatches && linkedinMatches.length > 0) {
    result.linkedin = linkedinMatches[0];
    if (!result.linkedin.startsWith('http')) {
      result.linkedin = 'https://' + result.linkedin;
    }
    console.log('✓ Found LinkedIn:', result.linkedin);
  } else if (text.toLowerCase().includes('linkedin') && text.toLowerCase().includes('github')) {
    // Try to construct LinkedIn URL from context
    const name = lines[0]?.toLowerCase().replace(/\s+/g, '-');
    if (name) {
      result.linkedin = `https://linkedin.com/in/${name}`;
      console.log('✓ Constructed LinkedIn:', result.linkedin);
    }
  }

  // Extract GitHub
  const githubRegex = /(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+/gi;
  const githubMatches = text.match(githubRegex);
  if (githubMatches && githubMatches.length > 0) {
    result.github = githubMatches[0];
    if (!result.github.startsWith('http')) {
      result.github = 'https://' + result.github;
    }
    console.log('✓ Found GitHub:', result.github);
  }

  // Extract name (first line, usually)
  if (lines.length > 0) {
    const firstLine = lines[0];
    // Name is usually short and doesn't contain special characters
    if (firstLine.length < 50 && !firstLine.includes('@') && !firstLine.includes('http')) {
      result.name = firstLine;
      console.log('✓ Found name:', result.name);
    }
  }

  // Extract headline/title (usually second line or after name)
  for (let i = 1; i < Math.min(5, lines.length); i++) {
    const line = lines[i];
    // Skip lines with email, phone, links, location
    if (line.includes('@') || line.includes('http') || line.includes('|') || 
        line.includes('+') || line.length > 150) {
      continue;
    }
    // Look for professional titles
    if (/étudiant|student|developer|engineer|ingénieur|data|analyst/i.test(line)) {
      result.headline = line;
      console.log('✓ Found headline:', result.headline);
      break;
    }
  }

  // Extract location - look in first 10 lines
  for (let i = 0; i < Math.min(10, lines.length); i++) {
    const line = lines[i];
    // Pattern: City, Country or Location: City
    if (/^[A-ZÀ-ÿ][a-zà-ÿ]+,\s*[A-ZÀ-ÿ]/i.test(line) && line.length < 50 && !line.includes('@')) {
      result.location = line.split(/\s+\|\s+/)[0].trim();
      console.log('✓ Found location (pattern match):', result.location);
      break;
    }
    if (/location:|adresse:|city:|ville:|based in|basé à/i.test(line)) {
      result.location = line.split(/:/)[1]?.trim() || line;
      console.log('✓ Found location (keyword):', result.location);
      break;
    }
    // Look for location in contact line (with | separator)
    if (line.includes('|') && i < 5) {
      const parts = line.split('|').map(p => p.trim());
      for (const part of parts) {
        // If part looks like "City, Country" and doesn't have @ or +
        if (part.includes(',') && !part.includes('@') && !part.includes('+') && !part.includes('http') && part.length < 50) {
          result.location = part;
          console.log('✓ Found location (pipe separator):', result.location);
          break;
        }
      }
      if (result.location) break;
    }
  }

  // Extract bio/profile summary
  const bioKeywords = [
    'profil', 'profile', 'summary', 'résumé', 'about', 'à propos',
    'professional summary', 'objective', 'objectif'
  ];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].toLowerCase();
    if (bioKeywords.some(keyword => line === keyword || line === keyword + ':')) {
      let bio = [];
      // Collect next few lines until we hit a section header
      for (let j = i + 1; j < Math.min(i + 15, lines.length); j++) {
        const nextLine = lines[j];
        const lowerNext = nextLine.toLowerCase();
        // Stop at next major section
        if (/^(formation|education|experience|compétences|skills|projets|projects)/i.test(lowerNext)) {
          break;
        }
        if (nextLine.length > 30) {
          bio.push(nextLine);
        }
      }
      if (bio.length > 0) {
        result.bio = bio.join(' ');
        console.log('✓ Found bio:', result.bio.substring(0, 100) + '...');
      }
      break;
    }
  }

  const skillsHeading = /^(?:(?:(?:technical|key|core|professional|relevant)\s+)?(?:skills|competencies|competences)(?:\s+(?:and|&)\s+(?:technologies|tools|expertise))?|technologies|tools\s+(?:and|&)\s+technologies|(?:technical\s+)?tech(?:nical)?\s+stack|compétences(?:\s+techniques)?|competences(?:\s+techniques)?)\s*[:\-|]?\s*(.*)$/i;
  const isSkillsHeading = line => skillsHeading.test(normalizeHeading(line));
  const isExperienceHeading = line => /^(?:(?:professional|work)\s+)?experiences?(?:\s+(?:history|and employment))?$|^work history$|^experiences?(?: professionnelles?)?$/.test(normalizeHeading(line));
  const isEducationHeading = line => /^(?:education|academic background|formation|etudes|diplomes?|academic qualifications)(?:\s+(?:and|&)\s+certifications)?$/.test(normalizeHeading(line));
  const isOtherSectionHeading = line => /^(?:skills?|competences?|education|formation|etudes|(?:(?:professional|work)\s+)?experiences?(?:\s+(?:history|and employment|professionnelles?))?|projets?|projects?|certifications?|languages?|langues|references?|interests?|distinctions|awards|publications|volunteer experience)$/.test(normalizeHeading(line));

  const skillsSectionIndex = lines.findIndex(isSkillsHeading);
  if (skillsSectionIndex !== -1) {
    console.log('✓ Found skills section at line', skillsSectionIndex);
    const headingMatch = lines[skillsSectionIndex].match(skillsHeading);
    const addSkills = line => {
      const content = line.includes(':') ? line.slice(line.indexOf(':') + 1) : line;
      result.skills.push(...content.split(/[,•|;]|\s+\/\s+/)
        .map(skill => skill.trim().replace(/^[-–]\s*/, ''))
        .filter(skill => skill.length > 1 && skill.length < 50));
    };

    if (headingMatch?.[1]) addSkills(headingMatch[1]);
    for (let i = skillsSectionIndex + 1; i < lines.length && i < skillsSectionIndex + 60; i++) {
      const line = lines[i];
      if (isOtherSectionHeading(line)) break;
      addSkills(line);
    }
  }
  result.skills = [...new Map(result.skills.map(skill => [skill.toLowerCase(), skill])).values()];
  console.log('✓ Found', result.skills.length, 'skills');

  const expSectionIndex = lines.findIndex(isExperienceHeading);
  if (expSectionIndex !== -1) {
    console.log('✓ Found experience section at line', expSectionIndex);
    let currentExp = null;
    let pendingHeader = "";
    const saveExperience = () => {
      if (currentExp?.position && currentExp.company && currentExp.startDate) {
        currentExp.description = currentExp.description.trim();
        result.experience.push(currentExp);
      }
    };

    for (let i = expSectionIndex + 1; i < lines.length; i++) {
      const line = lines[i];
      if (isOtherSectionHeading(line)) break;
      const dateRange = findDateRange(line);
      if (dateRange) {
        let header = line.slice(0, dateRange.index).replace(/[|,:;\s-]+$/, "").trim();
        if (isLocationText(header)) header = "";
        if (pendingHeader) header = header ? `${pendingHeader} | ${header}` : pendingHeader;
        if (header) {
          saveExperience();
          const parts = splitTitleAndOrganization(header);
          currentExp = {
            position: parts.title.slice(0, 150),
            company: parts.organization.slice(0, 200),
            location: isLocationText(line.slice(0, dateRange.index)) ? line.slice(0, dateRange.index).replace(/[|,:;\s-]+$/, "").trim() : "",
            startDate: dateRange.startDate,
            endDate: dateRange.endDate,
            isCurrent: dateRange.isCurrent,
            description: ""
          };
        } else if (currentExp) {
          currentExp.startDate = dateRange.startDate;
          currentExp.endDate = dateRange.endDate;
          currentExp.isCurrent = dateRange.isCurrent;
        }
        pendingHeader = "";
        continue;
      }

      const isBullet = /^[-•*]\s*/.test(line);
      if (currentExp && !isBullet && !isLocationText(line) &&
          ((lines[i + 1] && findDateRange(lines[i + 1])) ||
           (lines[i + 2] && findDateRange(lines[i + 2])))) {
        pendingHeader = lines[i + 1] && findDateRange(lines[i + 1])
          ? (pendingHeader ? `${pendingHeader} | ${line}` : line)
          : line;
      } else if (currentExp) {
        if (!currentExp.location && isLocationText(line)) currentExp.location = line;
        else if (isBullet) currentExp.description += `${line.replace(/^[-•*]\s*/, "").trim()} `;
      } else if (!isLocationText(line)) {
        pendingHeader = pendingHeader ? `${pendingHeader} | ${line}` : line;
      }
    }
    saveExperience();
    console.log('✓ Found', result.experience.length, 'experience entries');
  }

  const eduSectionIndex = lines.findIndex(isEducationHeading);
  if (eduSectionIndex !== -1) {
    console.log('✓ Found education section at line', eduSectionIndex);
    let currentEdu = null;
    const saveEducation = () => {
      if (currentEdu?.degree && currentEdu.institution) {
        currentEdu.description = currentEdu.description.trim();
        result.education.push(currentEdu);
      }
    };
    const startEducation = (header, range) => {
      const parts = header.split(/\s+\|\s+/).map(part => part.trim()).filter(Boolean);
      currentEdu = {
        degree: (parts[0] || header).slice(0, 150),
        institution: (parts[1] || "").slice(0, 200),
        startDate: range?.startDate || null,
        endDate: range?.endDate || null,
        description: ""
      };
    };

    for (let i = eduSectionIndex + 1; i < lines.length; i++) {
      const line = lines[i];
      if (isOtherSectionHeading(line)) break;
      const dateRange = findDateRange(line);
      if (dateRange) {
        const header = line.slice(0, dateRange.index).replace(/[|,:;\s-]+$/, "").trim();
        if (header && !isLocationText(header)) {
          saveEducation();
          startEducation(header, dateRange);
        } else if (currentEdu) {
          currentEdu.startDate = dateRange.startDate;
          currentEdu.endDate = dateRange.endDate;
        }
        continue;
      }

      const looksLikeDegree = /bachelor|master|ph\.?d|doctor|degree|diploma|licen[cs]e|associate|b\.?sc|m\.?sc|diplôme|ingénieur|computer science|university degree/i.test(line);
      if (!currentEdu || looksLikeDegree || line.includes(" | ")) {
        if (currentEdu) saveEducation();
        startEducation(line, null);
      } else if (!currentEdu.institution && !isLocationText(line)) {
        currentEdu.institution = line.slice(0, 200);
      } else if (!isLocationText(line)) {
        currentEdu.description += `${line} `;
      }
    }
    saveEducation();
    console.log('✓ Found', result.education.length, 'education entries');
  }

  console.log('=== Parse Complete ===');
  console.log('Extracted data:', JSON.stringify(result, null, 2));
  
  return result;
}

// Upload and parse CV
router.post("/upload", ...requireRole("CANDIDATE"), upload.single('cv'), handle(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  const userId = req.user.id;
  const fileName = req.file.originalname;
  const fileKey = req.file.filename;
  const filePath = req.file.path;

  try {
    // Read file content
    let parsedData = null;
    let cvText = "";
    const fileExtension = path.extname(fileName).toLowerCase();
    
    if (fileExtension === '.txt') {
      cvText = await fs.readFile(filePath, 'utf-8');
      parsedData = parseCV(cvText);
    } else if (fileExtension === '.docx') {
      const docxData = await mammoth.extractRawText({ path: filePath });
      cvText = docxData.value;
      parsedData = parseCV(cvText);
    } else if (fileExtension === '.pdf') {
      // Parse PDF
      try {
        const dataBuffer = await fs.readFile(filePath);
        console.log('PDF buffer size:', dataBuffer.length);
        console.log('PDF parse type:', typeof pdfParse);
        
        // pdf-parse returns a function directly
        const pdfData = await pdfParse(dataBuffer);
        console.log('PDF extracted text length:', pdfData.text.length);
        console.log('PDF text preview:', pdfData.text.substring(0, 200));
        
        cvText = pdfData.text;
        parsedData = parseCV(cvText);
      } catch (pdfError) {
        console.error('PDF parsing error:', pdfError.message);
        console.error('Error stack:', pdfError.stack);
        // If PDF fails, return empty data
        parsedData = {
          message: "Could not parse PDF: " + pdfError.message,
          name: null,
          email: null,
          phone: null,
          location: null,
          headline: null,
          bio: null,
          linkedin: null,
          github: null,
          portfolio: null,
          education: [],
          experience: [],
          skills: []
        };
      }
    } else {
      return res.status(415).json({ error: "This CV format is not supported. Upload PDF, DOCX, or TXT." });
    }

    if (!cvText.trim()) {
      await fs.unlink(filePath).catch(() => {});
      return res.status(422).json({ error: "No selectable text was found in the CV. Upload a text-based PDF, DOCX, or TXT file." });
    }

    if (cvText && Array.isArray(parsedData.skills)) {
      const { rows: catalogSkills } = await pool.query("SELECT name FROM skills");
      const matchedCatalogSkills = catalogSkills
        .filter(({ name }) => new RegExp(
          `(^|[^\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`,
          "iu"
        ).test(cvText))
        .map(skill => skill.name);
      parsedData.skills = [...new Map(
        [...parsedData.skills, ...matchedCatalogSkills].map(skill => [skill.toLowerCase(), skill])
      ).values()];
    }

    // First, unset any existing default CV
    await pool.query(
      `UPDATE cvs SET is_default = false WHERE candidate_id = $1 AND is_default = true`,
      [userId]
    );

    // Save CV to database as the new default
    const { rows: cvRows } = await pool.query(
      `INSERT INTO cvs (candidate_id, file_name, file_key, is_default)
       VALUES ($1, $2, $3, true)
       RETURNING *`,
      [userId, fileName, fileKey]
    );

    const cv = cvRows[0];

    // Save analysis
    await pool.query(
      `INSERT INTO cv_analyses (cv_id, status, parsed_data)
       VALUES ($1, 'COMPLETED', $2)`,
      [cv.cv_id, JSON.stringify(parsedData)]
    );

    res.json({
      cv,
      parsedData,
      message: "CV uploaded successfully. Please review and update your profile."
    });

  } catch (error) {
    // Clean up file if database insert fails
    await fs.unlink(filePath).catch(() => {});
    throw error;
  }
}));

// Get user's CVs
router.get("/", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT c.*, ca.parsed_data 
     FROM cvs c
     LEFT JOIN cv_analyses ca ON c.cv_id = ca.cv_id
     WHERE c.candidate_id = $1 
     ORDER BY c.uploaded_at DESC`,
    [req.user.id]
  );
  res.json(rows);
}));

// Delete CV
router.delete("/:id", ...requireRole("CANDIDATE"), handle(async (req, res) => {
  const { rows } = await pool.query(
    "SELECT file_key FROM cvs WHERE cv_id = $1 AND candidate_id = $2",
    [req.params.id, req.user.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ error: "CV not found" });
  }

  const fileKey = rows[0].file_key;
  const filePath = path.join(__dirname, '../../uploads/cvs', fileKey);

  // Delete from database
  await pool.query(
    "DELETE FROM cvs WHERE cv_id = $1 AND candidate_id = $2",
    [req.params.id, req.user.id]
  );

  // Delete file
  await fs.unlink(filePath).catch(() => {});

  res.sendStatus(204);
}));

module.exports = router;
