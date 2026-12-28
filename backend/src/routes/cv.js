const router = require("express").Router();
const multer = require("multer");
const { z } = require("zod");
const pool = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth");
const path = require("path");
const fs = require("fs").promises;
const pdfParse = require("pdf-parse-fork");
const mammoth = require("mammoth");
const { scoreAndSaveCv } = require("../../m3");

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
  return line.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/^[\s\-*•]+|[\s:|]+$/g, "").replace(/\s+/g, " ").trim();
}

function isLocationText(value) {
  const text = value.trim();
  if (/^(?:location|based in|ville|adresse)\s*:/i.test(text)) return true;
  if (text.length > 40 || /\b(?:degree|bachelor|master|ph\.?d|diploma|licen[cs]e|dipl[oô]me|universit[eé]|facult[eé]|college|school|lyc[eé]e|institute|institut|[eé]cole)\b/i.test(text)) return false;
  const [place, country] = text.split(",", 2);
  return Boolean(
    country &&
    place.length <= 30 &&
    place.trim().split(/\s+/).length <= 4 &&
    /^[A-ZÀ-ÿ]/i.test(place.trim()) &&
    /^[A-ZÀ-ÿ]/i.test(country.trim())
  );
}

function splitTitleAndOrganization(value) {
  const parts = value.split(/\s+\|\s+|\s+@\s+|\s+at\s+|\s+[-–]\s+/i).map(part => part.trim()).filter(Boolean);
  return parts.length > 1
    ? { title: parts[0], organization: parts.slice(1).join(" - ") }
    : { title: value.trim(), organization: "" };
}

// Word: mammoth.extractRawText drops list bullets, and parseCV needs them to find the
// experience descriptions. So we read the HTML version and write each list item as "• ...".
async function extractDocxText(filePath) {
  const { value: html } = await mammoth.convertToHtml(
    { path: filePath },
    { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) }
  );
  return html
    .replace(/<li>/g, "\n• ")
    .replace(/<br ?\/?>|<\/(?:p|h[1-6]|li|td|th|tr)>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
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
  let headlineAttempts = [];
  for (let i = 1; i < Math.min(10, lines.length); i++) {
    const line = lines[i];
    
    headlineAttempts.push(`Line ${i}: "${line}"`);
    
    // Skip lines with email, phone, links, or pipe separators (contact info)
    if (line.includes('@')) {
      headlineAttempts.push(`  → Skipped (email)`);
      continue;
    }
    if (line.includes('http')) {
      headlineAttempts.push(`  → Skipped (http link)`);
      continue;
    }
    if (line.includes('linkedin') || line.includes('github')) {
      headlineAttempts.push(`  → Skipped (social media)`);
      continue;
    }
    if (line.includes('|')) {
      headlineAttempts.push(`  → Skipped (pipe separator - contact info)`);
      continue;
    }
    if (line.includes('+') && line.match(/\d{10,}/)) {
      headlineAttempts.push(`  → Skipped (phone number)`);
      continue;
    }
    // Skip location lines
    if (isLocationText(line)) {
      headlineAttempts.push(`  → Skipped (location)`);
      continue;
    }
    // Skip lines that look like URLs or domains
    if (/\.(com|net|org|io|dev|fr|tn|ma|dz|eg)/i.test(line)) {
      headlineAttempts.push(`  → Skipped (domain/URL)`);
      continue;
    }
    
    // Headline should be meaningful length
    if (line.length < 10) {
      headlineAttempts.push(`  → Skipped (too short: ${line.length} chars)`);
      continue;
    }
    if (line.length > 150) {
      headlineAttempts.push(`  → Skipped (too long: ${line.length} chars)`);
      continue;
    }
    
    // Check if it looks like a professional title or student
    const keywords = /étudiant|student|developer|développeur|engineer|ingénieur|data|analyst|analyste|designer|manager|consultant|architect|architecte|researcher|chercheur|scientist|scientifique|technician|technicien|administrator|administrateur|specialist|spécialiste|coordinator|coordinateur|assistant|stagiaire|intern|master|bachelor|licence|diplôme|fullstack|frontend|backend|devops|software|web|mobile|junior|senior|lead|chef|directeur|director|finance|marketing|business|sales|product|hr|accounting|comptable|financial/i;
    
    if (keywords.test(line)) {
      result.headline = line;
      headlineAttempts.push(`  ✓ SELECTED as headline!`);
      console.log('✓ Found headline:', result.headline);
      break;
    } else {
      headlineAttempts.push(`  → Skipped (no professional keywords)`);
    }
  }
  
  if (!result.headline) {
    console.log('⚠ No headline found. Attempts:');
    headlineAttempts.forEach(attempt => console.log(attempt));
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
        // Stop at next major section (normalizeHeading removes accents: "EXPÉRIENCE" -> "experience")
        if (/^(formation|education|etudes|(professional |work )?experience|competences|skills|projets|projects)/.test(normalizeHeading(nextLine))) {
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
  const isExperienceHeading = line => /^(?:(?:professional|work)\s+)?experiences?(?:\s+(?:history|and employment))?$|^work history$|^experiences?(?: professionnelles?)?$|^employment history$/.test(normalizeHeading(line));
  const isEducationHeading = line => /^(?:education(?:\s+(?:and|&)\s+certifications?)?|academic background|formation|etudes|diplomes?|academic qualifications)(?:\s+(?:and|&)\s+certifications)?$/.test(normalizeHeading(line));
  const isDegreeText = value => /bachelor|master|ph\.?d|doctor|degree|diploma|licen[cs]e|associate|b\.?sc|m\.?sc|dipl[oô]me|ing[eé]nieur|computer science|university degree|baccalaur[eé]at|baccalaureate/i.test(value);
  const isOtherSectionHeading = line => /^(?:skills?|competences?(?:\s+techniques?)?|education(?:\s+(?:and|&)\s+certifications?)?|academic background|formation|etudes|diplomes?|academic qualifications|(?:(?:professional|work)\s+)?experiences?(?:\s+(?:history|and employment|professionnelles?))?|employment history|projets?|projects?|certifications?|languages?|langues|references?|interests?|distinctions?(?:\s+(?:(?:et|and|&)\s+)?(?:competitions?|awards?|hackathons?))?(?:\s+international(?:e|es|s)?)?|awards?(?:\s+(?:and|&)\s+(?:honou?rs?|hackathons?))?|honou?rs?(?:\s+(?:and|&)\s+awards?)?|hackathons?|achievements?|realisations?|publications?|volunteer experience|extracurricular activities?|activities?(?:\s+(?:and|&)\s+(?:clubs|societies))?|clubs?(?:\s+(?:and|&)\s+(?:activities|societies|organizations|organisations))?|(?:student\s+)?organizations?|organisations?|memberships?|leadership(?:\s+(?:et|and|&)\s+engagement(?:\s+associatif)?)?|engagement(?:\s+associatif)?|community involvement)$/.test(normalizeHeading(line));
  
  // Check if line is NOT a technical skill (filters out awards, clubs, etc.)
  const isNonTechnicalContent = line => {
    const lower = line.toLowerCase();
    return /(?:award|prix|distinction|competition|concours|hackathon|club|association|organization|organisation|membership|volunteer|benevolat|leadership|engagement|community|activit[eé]|societ[eéy])/i.test(lower);
  };
  
  const hasFollowingEntryHeader = startIndex => {
    for (let i = startIndex; i < lines.length; i++) {
      if (isOtherSectionHeading(lines[i]) || findDateRange(lines[i])) return false;
      if (!/^[-•*]\s*/.test(lines[i]) && !isLocationText(lines[i])) return true;
    }
    return false;
  };

  const skillsSectionIndex = lines.findIndex(isSkillsHeading);
  if (skillsSectionIndex !== -1) {
    console.log('✓ Found skills section at line', skillsSectionIndex);
    const headingMatch = lines[skillsSectionIndex].match(skillsHeading);
    const addSkills = line => {
      // Skip lines that are clearly not skills (awards, clubs, etc.)
      if (isNonTechnicalContent(line)) {
        console.log('⊗ Skipping non-technical line:', line);
        return;
      }
      
      const content = line.includes(':') ? line.slice(line.indexOf(':') + 1) : line;
      const extractedSkills = content.split(/[,•|;]|\s+\/\s+/)
        .map(skill => skill.trim().replace(/^[-–]\s*/, ''))
        .filter(skill => {
          // Filter out empty, too long, or non-technical items
          if (!skill || skill.length < 2 || skill.length > 50) return false;
          // Filter out if it looks like awards/clubs
          if (isNonTechnicalContent(skill)) return false;
          return true;
        });
      
      result.skills.push(...extractedSkills);
    };

    if (headingMatch?.[1]) addSkills(headingMatch[1]);
    for (let i = skillsSectionIndex + 1; i < lines.length && i < skillsSectionIndex + 60; i++) {
      const line = lines[i];
      if (isOtherSectionHeading(line)) {
        console.log('→ Stopped at next section:', line);
        break;
      }
      addSkills(line);
    }
  }
  result.skills = [...new Map(result.skills.map(skill => [skill.toLowerCase(), skill])).values()];
  console.log('✓ Found', result.skills.length, 'unique skills:', result.skills.join(', '));

  const expSectionIndex = lines.findIndex(isExperienceHeading);
  if (expSectionIndex !== -1) {
    console.log('✓ Found experience section at line', expSectionIndex);
    let currentExp = null;
    let pendingHeader = "";
    let pendingDateRange = null;
    const saveExperience = () => {
      if (currentExp?.position && currentExp.company && currentExp.startDate) {
        currentExp.description = currentExp.description.trim();
        result.experience.push(currentExp);
        console.log('→ Saved experience:', currentExp.position, 'at', currentExp.company);
      } else if (currentExp) {
        console.log('⊗ Skipping incomplete experience:', JSON.stringify(currentExp));
      }
    };
    const startExperience = (header, range) => {
      const parts = splitTitleAndOrganization(header);
      currentExp = {
        position: parts.title.slice(0, 150),
        company: parts.organization.slice(0, 200),
        location: "",
        startDate: range.startDate,
        endDate: range.endDate,
        isCurrent: range.isCurrent,
        description: ""
      };
      console.log('→ Started experience:', currentExp.position);
    };

    for (let i = expSectionIndex + 1; i < lines.length; i++) {
      const line = lines[i];
      if (isOtherSectionHeading(line)) {
        console.log('→ Experience section ended at:', line);
        break;
      }
      const dateRange = findDateRange(line);
      if (dateRange) {
        let header = line.slice(0, dateRange.index).replace(/[|,:;\s-]+$/, "").trim();
        if (isLocationText(header)) header = "";
        if (pendingHeader) header = header ? `${pendingHeader} | ${header}` : pendingHeader;
        if (header) {
          saveExperience();
          startExperience(header, dateRange);
          if (isLocationText(line.slice(0, dateRange.index))) {
            currentExp.location = line.slice(0, dateRange.index).replace(/[|,:;\s-]+$/, "").trim();
          }
        } else if (currentExp && hasFollowingEntryHeader(i + 1)) {
          saveExperience();
          currentExp = null;
          pendingDateRange = dateRange;
        } else if (currentExp) {
          currentExp.startDate = dateRange.startDate;
          currentExp.endDate = dateRange.endDate;
          currentExp.isCurrent = dateRange.isCurrent;
        } else {
          pendingDateRange = dateRange;
        }
        pendingHeader = "";
        continue;
      }

      const isBullet = /^[-•*]\s*/.test(line);
      if (!currentExp && pendingDateRange && isBullet && pendingHeader) {
        startExperience(pendingHeader, pendingDateRange);
        pendingDateRange = null;
        pendingHeader = "";
      }
      if (currentExp && !isBullet && !isLocationText(line) &&
          ((lines[i + 1] && findDateRange(lines[i + 1])) ||
           (lines[i + 2] && findDateRange(lines[i + 2])))) {
        pendingHeader = lines[i + 1] && findDateRange(lines[i + 1])
          ? (pendingHeader ? `${pendingHeader} | ${line}` : line)
          : line;
      } else if (currentExp) {
        if (!currentExp.location && isLocationText(line)) currentExp.location = line;
        else if (!currentExp.company && !isBullet) currentExp.company = line.slice(0, 200);
        else if (isBullet) currentExp.description += `${line.replace(/^[-•*]\s*/, "").trim()} `;
      } else if (pendingDateRange && !isBullet && !isLocationText(line)) {
        pendingHeader = pendingHeader ? `${pendingHeader} | ${line}` : line;
      } else if (!isLocationText(line)) {
        pendingHeader = pendingHeader ? `${pendingHeader} | ${line}` : line;
      }
    }
    if (!currentExp && pendingDateRange && pendingHeader) {
      startExperience(pendingHeader, pendingDateRange);
    }
    saveExperience();
    console.log('✓ Total experience entries:', result.experience.length);
  }

  const eduSectionIndex = lines.findIndex(isEducationHeading);
  if (eduSectionIndex !== -1) {
    console.log('✓ Found education section at line', eduSectionIndex);
    let currentEdu = null;
    let pendingDateRange = null;
    const saveEducation = () => {
      if (currentEdu?.degree && currentEdu.institution) {
        currentEdu.description = currentEdu.description.trim();
        result.education.push(currentEdu);
        console.log('→ Saved education:', currentEdu.degree, 'at', currentEdu.institution, 'dates:', currentEdu.startDate, 'to', currentEdu.endDate);
      } else if (currentEdu) {
        console.log('⊗ Skipping incomplete education - degree:', currentEdu.degree, 'institution:', currentEdu.institution);
      }
    };
    const startEducation = range => {
      currentEdu = {
        degree: "",
        institution: "",
        startDate: range?.startDate || null,
        endDate: range?.endDate || null,
        description: ""
      };
      console.log('→ Started education entry with dates:', range?.startDate, 'to', range?.endDate);
    };
    const addEducationHeader = header => {
      const parts = header.split(/\s+\|\s+/).map(part => part.trim()).filter(Boolean);
      if (parts.length > 1) {
        currentEdu.degree = parts[0].slice(0, 150);
        currentEdu.institution = parts.slice(1).join(" | ").slice(0, 200);
        console.log('→ Set degree and institution from pipe-separated:', currentEdu.degree, '|', currentEdu.institution);
        return;
      }
      const value = header.trim();
      const looksLikeDegree = isDegreeText(value);
      if (looksLikeDegree && !currentEdu.degree) {
        currentEdu.degree = value.slice(0, 150);
        console.log('→ Set degree:', currentEdu.degree);
      } else if (!currentEdu.institution) {
        currentEdu.institution = value.slice(0, 200);
        console.log('→ Set institution:', currentEdu.institution);
      } else {
        currentEdu.description += `${value} `;
      }
    };

    for (let i = eduSectionIndex + 1; i < lines.length; i++) {
      const line = lines[i];
      if (isOtherSectionHeading(line)) {
        console.log('→ Education section ended at:', line);
        break;
      }
      
      const dateRange = findDateRange(line);
      if (dateRange) {
        const header = line.slice(0, dateRange.index).replace(/[|,:;\s-]+$/, "").trim();
        console.log('→ Found date range in line:', line);
        console.log('  Header before date:', header);
        console.log('  Date range:', dateRange.startDate, 'to', dateRange.endDate);
        
        if (header && !isLocationText(header)) {
          // Save previous and start new
          if (currentEdu?.degree && currentEdu?.institution) {
            saveEducation();
          }
          if (!currentEdu || (currentEdu.degree && currentEdu.institution)) {
            startEducation(dateRange);
          }
          currentEdu.startDate = dateRange.startDate;
          currentEdu.endDate = dateRange.endDate;
          addEducationHeader(header);
        } else if (currentEdu?.degree && currentEdu.institution && hasFollowingEntryHeader(i + 1)) {
          saveEducation();
          currentEdu = null;
          pendingDateRange = dateRange;
        } else if (currentEdu) {
          currentEdu.startDate = dateRange.startDate;
          currentEdu.endDate = dateRange.endDate;
          console.log('→ Updated current education dates');
        } else {
          pendingDateRange = dateRange;
          console.log('→ Stored pending date range for next entry');
        }
        continue;
      }

      // Check for single year at end of line (like "Bachelor Degree 2020")
      const singleYear = line.match(/((?:19|20)\d{2})$/);
      if (singleYear) {
        const header = line.slice(0, -singleYear[1].length).replace(/[|,:;\s-]+$/, "").trim();
        console.log('→ Found single year at end of line:', singleYear[1]);
        console.log('  Header:', header);
        
        if (!header) {
          if (currentEdu) {
            currentEdu.endDate = `${singleYear[1]}-12-31`;
            console.log('→ Set end date to year:', currentEdu.endDate);
          }
          continue;
        }
        if (isDegreeText(header) || header.includes(" | ")) {
          if (currentEdu?.degree && currentEdu.institution) saveEducation();
          if (!currentEdu || (currentEdu.degree && currentEdu.institution)) startEducation(null);
          addEducationHeader(header);
          currentEdu.endDate = `${singleYear[1]}-12-31`;
          console.log('→ Set graduation year:', singleYear[1]);
          pendingDateRange = null;
          continue;
        }
      }

      const looksLikeDegree = isDegreeText(line);
      if (isLocationText(line)) {
        console.log('→ Skipping location line:', line);
        continue;
      }
      
      // Start new entry if we don't have one
      if (!currentEdu) {
        startEducation(pendingDateRange);
        pendingDateRange = null;
      }
      
      // If current entry is complete and this looks like a new entry, save and start fresh
      if ((currentEdu.degree && currentEdu.institution) && (looksLikeDegree || line.includes(" | "))) {
        console.log('→ Current entry complete, starting new entry for:', line);
        saveEducation();
        startEducation(pendingDateRange);
        pendingDateRange = null;
      }
      
      if (line.includes(" | ")) {
        addEducationHeader(line);
      } else if (looksLikeDegree && !currentEdu.degree) {
        currentEdu.degree = line.slice(0, 150);
        console.log('→ Set degree from line:', currentEdu.degree);
      } else if (!currentEdu.institution && !looksLikeDegree) {
        currentEdu.institution = line.slice(0, 200);
        console.log('→ Set institution from line:', currentEdu.institution);
      } else {
        currentEdu.description += `${line} `;
      }
    }
    saveEducation();
    console.log('✓ Total education entries extracted:', result.education.length);
    result.education.forEach((edu, idx) => {
      console.log(`  ${idx + 1}. ${edu.degree} at ${edu.institution} (${edu.startDate} to ${edu.endDate})`);
    });
  }

  console.log('=== Parse Complete ===');
  console.log('===== EXTRACTED DATA =====');
  console.log('Name:', result.name);
  console.log('Email:', result.email);
  console.log('Phone:', result.phone);
  console.log('Location:', result.location);
  console.log('HEADLINE:', result.headline);
  console.log('Bio:', result.bio ? result.bio.substring(0, 100) + '...' : null);
  console.log('LinkedIn:', result.linkedin);
  console.log('GitHub:', result.github);
  console.log('Skills:', result.skills.length, 'skills');
  console.log('Experience:', result.experience.length, 'entries');
  console.log('Education:', result.education.length, 'entries');
  console.log('=========================');
  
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
    let pageCount = null; // known for PDF only
    const fileExtension = path.extname(fileName).toLowerCase();
    
    if (fileExtension === '.txt') {
      cvText = await fs.readFile(filePath, 'utf-8');
      parsedData = parseCV(cvText);
    } else if (fileExtension === '.docx') {
      cvText = await extractDocxText(filePath);
      parsedData = parseCV(cvText);
    } else if (fileExtension === '.pdf') {
      // Parse PDF
      try {
        const dataBuffer = await fs.readFile(filePath);
        console.log('PDF buffer size:', dataBuffer.length);
        console.log('PDF parse type:', typeof pdfParse);
        
        // pdf-parse returns a function directly
        const pdfData = await pdfParse(new Uint8Array(dataBuffer)); // own copy: pdf.js misreads small shared Buffers (Node 24+)
        console.log('PDF extracted text length:', pdfData.text.length);
        console.log('PDF text preview:', pdfData.text.substring(0, 200));
        
        cvText = pdfData.text;
        pageCount = pdfData.numpages;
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

    // M3: ATS score (stays null if the Python service is not running)
    const ats = await scoreAndSaveCv(pool, cv.cv_id, { text: cvText, parsedData, pageCount });

    res.json({
      cv,
      parsedData,
      ats,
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
    `SELECT c.*, ca.parsed_data, ca.ats_score, ca.issues, ca.recommendations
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
