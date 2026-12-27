import { useState } from "react";
import "./CVUpload.css";

export default function CVUpload({ onCVParsed, onClose, uploadFunction }) {
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState("");

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const handleFile = async (file) => {
    // Validate file type
    const allowedExtensions = ['.pdf', '.txt', '.docx'];
    const fileExtension = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();

    if (!allowedExtensions.includes(fileExtension)) {
      setError("Please upload a PDF, TXT, or DOCX file");
      return;
    }

    // Validate file size (10MB max)
    if (file.size > 10 * 1024 * 1024) {
      setError("File size must be less than 10MB");
      return;
    }

    setError("");
    setUploading(true);

    try {
      // Use the upload function passed from parent
      const data = await uploadFunction(file);

      // Call parent callback with parsed data
      if (onCVParsed && data.parsedData) {
        await onCVParsed(data.parsedData);
      }

      // Close modal
      if (onClose) {
        onClose();
      }

    } catch (err) {
      console.error('Upload error:', err);
      setError(err.message || 'Failed to upload CV');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="cv-upload-container">
      <h3>Upload Your CV</h3>
      <p className="cv-upload-description">
        Upload your CV and we'll automatically extract your information. You can review and edit everything before saving.
      </p>

      <form
        className={`cv-upload-form ${dragActive ? 'drag-active' : ''}`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onSubmit={(e) => e.preventDefault()}
      >
        <input
          type="file"
          id="cv-file-input"
          accept=".pdf,.txt,.docx"
          onChange={handleChange}
          disabled={uploading}
          style={{ display: 'none' }}
        />

        <label htmlFor="cv-file-input" className="cv-upload-area">
          {uploading ? (
            <>
              <div className="upload-spinner"></div>
              <p>Uploading and analyzing your CV...</p>
            </>
          ) : (
            <>
              <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="17 8 12 3 7 8"></polyline>
                <line x1="12" y1="3" x2="12" y2="15"></line>
              </svg>
              <p className="upload-text">
                <strong>Click to upload</strong> or drag and drop
              </p>
              <p className="upload-formats">PDF, TXT, or DOCX (max 10MB)</p>
            </>
          )}
        </label>

        {error && (
          <div className="cv-upload-error">
            {error}
          </div>
        )}
      </form>

      <div className="cv-upload-tips">
        <h4>💡 Tips for best results:</h4>
        <ul>
          <li>Use a well-structured CV with clear sections</li>
          <li>TXT files work best for automatic extraction</li>
          <li>Include sections like: Experience, Education, Skills</li>
          <li>You can always edit the extracted information</li>
        </ul>
      </div>
    </div>
  );
}
