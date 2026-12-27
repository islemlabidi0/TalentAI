const nodemailer = require("nodemailer");

// Create transporter based on environment variables
const transport = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "587"),
      secure: process.env.SMTP_PORT === "465", // true for 465, false for other ports
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    })
  : null;

// HTML Email template wrapper
function createEmailTemplate(title, content, buttonText, buttonLink) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 40px 20px;">
  <table role="presentation" style="width: 100%; max-width: 600px; margin: 0 auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 20px 60px rgba(0,0,0,0.3);">
    <!-- Header -->
    <tr>
      <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 40px 30px; text-align: center;">
        <div style="display: inline-block; background: white; padding: 15px 30px; border-radius: 50px; margin-bottom: 20px;">
          <h1 style="margin: 0; color: #667eea; font-size: 32px; font-weight: 700; letter-spacing: -1px;">
            🎯 Talent<span style="color: #764ba2;">AI</span>
          </h1>
        </div>
        <h2 style="margin: 0; color: white; font-size: 24px; font-weight: 600;">${title}</h2>
      </td>
    </tr>
    
    <!-- Content -->
    <tr>
      <td style="padding: 50px 40px;">
        <div style="color: #333; font-size: 16px; line-height: 1.8;">
          ${content}
        </div>
        
        ${buttonText && buttonLink ? `
        <!-- Button -->
        <table role="presentation" style="margin: 40px auto; text-align: center;">
          <tr>
            <td>
              <a href="${buttonLink}" style="display: inline-block; padding: 16px 48px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; text-decoration: none; border-radius: 50px; font-size: 16px; font-weight: 600; box-shadow: 0 8px 20px rgba(102, 126, 234, 0.4); transition: transform 0.3s;">
                ${buttonText}
              </a>
            </td>
          </tr>
        </table>
        
        <div style="margin-top: 30px; padding-top: 30px; border-top: 2px solid #f0f0f0; color: #999; font-size: 14px; text-align: center;">
          <p style="margin: 0 0 10px 0;">
            If the button doesn't work, copy and paste this link:
          </p>
          <p style="margin: 0; word-break: break-all;">
            <a href="${buttonLink}" style="color: #667eea;">${buttonLink}</a>
          </p>
        </div>
        ` : ''}
      </td>
    </tr>
    
    <!-- Footer -->
    <tr>
      <td style="background: #f9f9f9; padding: 30px 40px; text-align: center; color: #999; font-size: 14px;">
        <p style="margin: 0 0 10px 0;">
          <strong style="color: #667eea;">TalentAI</strong> - AI-Powered Recruitment Platform
        </p>
        <p style="margin: 0 0 10px 0;">
          Connecting talent with opportunities in Tunisia and beyond 🇹🇳
        </p>
        <p style="margin: 0; font-size: 12px;">
          © ${new Date().getFullYear()} TalentAI. All rights reserved.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

// Send email with HTML template
async function sendMail(to, subject, htmlContent) {
  // Development mode: print to console
  if (!transport) {
    console.log("\n" + "=".repeat(80));
    console.log(`📧 EMAIL PREVIEW (Development Mode)`);
    console.log("=".repeat(80));
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log("=".repeat(80));
    console.log(htmlContent.replace(/<[^>]*>/g, "")); // Strip HTML for console
    console.log("=".repeat(80) + "\n");
    return;
  }

  try {
    const info = await transport.sendMail({
      from: process.env.MAIL_FROM || '"TalentAI" <noreply@talentai.tn>',
      to,
      subject,
      html: htmlContent,
    });
    console.log(`✓ Email sent to ${to}: ${info.messageId}`);
  } catch (err) {
    console.error("✗ Email sending failed:", err.message);
    throw err;
  }
}

// Email templates
const emailTemplates = {
  verification: (name, link) =>
    createEmailTemplate(
      "Verify Your Email",
      `
        <p style="margin: 0 0 20px 0; font-size: 18px;">Hello <strong>${name}</strong>! 👋</p>
        <p style="margin: 0 0 20px 0;">
          Welcome to <strong>TalentAI</strong>! We're excited to have you on board. 🎉
        </p>
        <p style="margin: 0 0 20px 0;">
          To get started, please verify your email address by clicking the button below. 
          This link will expire in <strong>24 hours</strong>.
        </p>
      `,
      "Verify Email Address",
      link
    ),

  passwordReset: (name, link) =>
    createEmailTemplate(
      "Reset Your Password",
      `
        <p style="margin: 0 0 20px 0; font-size: 18px;">Hello <strong>${name}</strong>,</p>
        <p style="margin: 0 0 20px 0;">
          We received a request to reset your password for your TalentAI account.
        </p>
        <p style="margin: 0 0 20px 0;">
          Click the button below to create a new password. This link will expire in <strong>30 minutes</strong>.
        </p>
        <p style="margin: 0 0 20px 0; padding: 15px; background: #fff3cd; border-left: 4px solid #ffc107; border-radius: 4px; color: #856404;">
          ⚠️ If you didn't request this, please ignore this email. Your password will remain unchanged.
        </p>
      `,
      "Reset Password",
      link
    ),

  welcomeComplete: (name, role) =>
    createEmailTemplate(
      "Welcome to TalentAI! 🎉",
      `
        <p style="margin: 0 0 20px 0; font-size: 18px;">Hello <strong>${name}</strong>!</p>
        <p style="margin: 0 0 20px 0;">
          Your email has been verified successfully! 🎊
        </p>
        <p style="margin: 0 0 20px 0;">
          You're now ready to explore TalentAI as a <strong>${role}</strong>.
        </p>
        ${role === "CANDIDATE" ? `
        <div style="margin: 30px 0; padding: 20px; background: #e3f2fd; border-radius: 8px; border-left: 4px solid #2196f3;">
          <h3 style="margin: 0 0 15px 0; color: #1976d2;">🚀 Next Steps:</h3>
          <ul style="margin: 0; padding-left: 20px;">
            <li style="margin-bottom: 10px;">Complete your profile to stand out</li>
            <li style="margin-bottom: 10px;">Upload your CV for AI-powered analysis</li>
            <li style="margin-bottom: 10px;">Browse job opportunities tailored for you</li>
            <li>Get instant feedback on your application fit</li>
          </ul>
        </div>
        ` : `
        <div style="margin: 30px 0; padding: 20px; background: #f3e5f5; border-radius: 8px; border-left: 4px solid #9c27b0;">
          <h3 style="margin: 0 0 15px 0; color: #7b1fa2;">🚀 Next Steps:</h3>
          <ul style="margin: 0; padding-left: 20px;">
            <li style="margin-bottom: 10px;">Post your first job opening</li>
            <li style="margin-bottom: 10px;">Let AI find the best candidates</li>
            <li style="margin-bottom: 10px;">Review AI-powered match scores</li>
            <li>Manage applications efficiently</li>
          </ul>
        </div>
        `}
        <p style="margin: 20px 0 0 0; text-align: center;">
          <a href="${process.env.CLIENT_URL}/login" style="color: #667eea; text-decoration: none; font-weight: 600; font-size: 16px;">
            Login to Your Account →
          </a>
        </p>
      `,
      null,
      null
    ),
};

module.exports = sendMail;
module.exports.templates = emailTemplates;

