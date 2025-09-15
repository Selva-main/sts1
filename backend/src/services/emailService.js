/**
 * Email Service for STS1 Platform
 * Handles email sending with templates and notifications
 */

const nodemailer = require('nodemailer');
const handlebars = require('handlebars');
const fs = require('fs').promises;
const path = require('path');
const logger = require('../utils/logger');

class EmailService {
  constructor() {
    this.transporter = null;
    this.templates = new Map();
    this.initializeTransporter();
  }

  /**
   * Initialize email transporter
   */
  initializeTransporter() {
    const emailConfig = {
      host: process.env.SMTP_HOST || 'localhost',
      port: parseInt(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    };

    // For development, use Ethereal Email or similar
    if (process.env.NODE_ENV === 'development' && !process.env.SMTP_HOST) {
      // Use console transport for development
      this.transporter = nodemailer.createTransporter({
        streamTransport: true,
        newline: 'unix',
        buffer: true
      });
    } else {
      this.transporter = nodemailer.createTransporter(emailConfig);
    }

    // Verify connection
    this.transporter.verify((error, success) => {
      if (error) {
        logger.error('Email transporter verification failed:', error);
      } else {
        logger.info('Email transporter is ready');
      }
    });
  }

  /**
   * Load email template
   */
  async loadTemplate(templateName) {
    if (this.templates.has(templateName)) {
      return this.templates.get(templateName);
    }

    try {
      const templatePath = path.join(__dirname, '../templates/emails', `${templateName}.hbs`);
      const templateContent = await fs.readFile(templatePath, 'utf8');
      const compiledTemplate = handlebars.compile(templateContent);
      
      this.templates.set(templateName, compiledTemplate);
      return compiledTemplate;
    } catch (error) {
      logger.error(`Failed to load email template ${templateName}:`, error);
      
      // Return a basic template as fallback
      return handlebars.compile(`
        <html>
          <body>
            <h2>{{subject}}</h2>
            <p>{{message}}</p>
          </body>
        </html>
      `);
    }
  }

  /**
   * Send email with template
   */
  async sendEmail({ to, subject, template, data = {}, attachments = [] }) {
    try {
      let htmlContent;
      
      if (template) {
        const compiledTemplate = await this.loadTemplate(template);
        htmlContent = compiledTemplate({ ...data, subject });
      } else {
        htmlContent = data.html || data.message || '';
      }

      const mailOptions = {
        from: `${process.env.EMAIL_FROM_NAME || 'STS1 Platform'} <${process.env.EMAIL_FROM || 'noreply@sts1.com'}>`,
        to,
        subject,
        html: htmlContent,
        attachments
      };

      // For development, log email instead of sending
      if (process.env.NODE_ENV === 'development' && !process.env.SMTP_HOST) {
        logger.info('Email would be sent:', {
          to: mailOptions.to,
          subject: mailOptions.subject,
          html: mailOptions.html
        });
        return { messageId: 'dev-' + Date.now() };
      }

      const result = await this.transporter.sendMail(mailOptions);
      
      logger.info('Email sent successfully:', {
        to,
        subject,
        messageId: result.messageId
      });

      return result;
    } catch (error) {
      logger.error('Failed to send email:', error);
      throw error;
    }
  }

  /**
   * Send verification email
   */
  async sendVerificationEmail(user, verificationToken) {
    const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${verificationToken}`;
    
    return this.sendEmail({
      to: user.email,
      subject: 'Verify your STS1 Platform account',
      template: 'email-verification',
      data: {
        firstName: user.first_name,
        lastName: user.last_name,
        verificationUrl,
        platformName: 'STS1 Platform'
      }
    });
  }

  /**
   * Send password reset email
   */
  async sendPasswordResetEmail(user, resetToken) {
    const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;
    
    return this.sendEmail({
      to: user.email,
      subject: 'Reset your STS1 Platform password',
      template: 'password-reset',
      data: {
        firstName: user.first_name,
        lastName: user.last_name,
        resetUrl,
        platformName: 'STS1 Platform',
        expiryTime: '1 hour'
      }
    });
  }

  /**
   * Send welcome email
   */
  async sendWelcomeEmail(user) {
    return this.sendEmail({
      to: user.email,
      subject: 'Welcome to STS1 Platform',
      template: 'welcome',
      data: {
        firstName: user.first_name,
        lastName: user.last_name,
        platformName: 'STS1 Platform',
        dashboardUrl: `${process.env.FRONTEND_URL}/dashboard`
      }
    });
  }

  /**
   * Send document signing notification
   */
  async sendDocumentSigningNotification({ to, signerName, documentTitle, signingUrl, senderName, message, deadline }) {
    return this.sendEmail({
      to,
      subject: `Document signature required: ${documentTitle}`,
      template: 'document-signing',
      data: {
        signerName,
        documentTitle,
        signingUrl,
        senderName,
        message,
        deadline: deadline ? new Date(deadline).toLocaleDateString() : null,
        platformName: 'STS1 Platform'
      }
    });
  }

  /**
   * Send document completion notification
   */
  async sendDocumentCompletionNotification({ to, documentTitle, completedAt, downloadUrl }) {
    return this.sendEmail({
      to,
      subject: `Document completed: ${documentTitle}`,
      template: 'document-completed',
      data: {
        documentTitle,
        completedAt: new Date(completedAt).toLocaleDateString(),
        downloadUrl,
        platformName: 'STS1 Platform'
      }
    });
  }

  /**
   * Send document reminder
   */
  async sendDocumentReminder({ to, signerName, documentTitle, signingUrl, senderName, daysRemaining }) {
    return this.sendEmail({
      to,
      subject: `Reminder: Document signature required - ${documentTitle}`,
      template: 'document-reminder',
      data: {
        signerName,
        documentTitle,
        signingUrl,
        senderName,
        daysRemaining,
        platformName: 'STS1 Platform'
      }
    });
  }

  /**
   * Send bulk email notifications
   */
  async sendBulkEmails(emails) {
    const results = [];
    
    for (const emailData of emails) {
      try {
        const result = await this.sendEmail(emailData);
        results.push({ success: true, messageId: result.messageId, to: emailData.to });
      } catch (error) {
        logger.error(`Failed to send bulk email to ${emailData.to}:`, error);
        results.push({ success: false, error: error.message, to: emailData.to });
      }
    }

    return results;
  }

  /**
   * Send SMS notification (placeholder for SMS service integration)
   */
  async sendSMS({ to, message }) {
    // This would integrate with SMS services like Twilio, AWS SNS, etc.
    logger.info('SMS would be sent:', { to, message });
    
    // For now, just log the SMS
    return { success: true, messageId: 'sms-' + Date.now() };
  }

  /**
   * Send document signing SMS
   */
  async sendDocumentSigningSMS({ to, signerName, documentTitle, signingUrl, senderName }) {
    const message = `Hi ${signerName}, ${senderName} has requested your signature on "${documentTitle}". Sign here: ${signingUrl}`;
    
    return this.sendSMS({ to, message });
  }

  /**
   * Send OTP via SMS for Aadhaar eSign
   */
  async sendAadhaarOTPSMS({ to, otp, documentTitle }) {
    const message = `Your OTP for signing "${documentTitle}" is: ${otp}. Valid for 10 minutes. Do not share this OTP.`;
    
    return this.sendSMS({ to, message });
  }
}

// Export singleton instance
module.exports = new EmailService();

// Export the class for testing
module.exports.EmailService = EmailService;