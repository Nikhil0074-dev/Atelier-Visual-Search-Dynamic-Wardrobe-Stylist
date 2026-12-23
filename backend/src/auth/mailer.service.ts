import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class MailerService {
  private log = new Logger('mailer');
  async send(to: string, subject: string, text: string): Promise<void> {
    if (!process.env.SMTP_URL) {
      // Never print message bodies in production: they contain single-use links.
      if (process.env.NODE_ENV === 'production') this.log.warn(`SMTP_URL not set; email "${subject}" was not sent`);
      else this.log.warn(`[dev, no SMTP] to=${to} subject="${subject}"\n${text}`);
      return;
    }
    const nodemailer = await import('nodemailer');
    await nodemailer.createTransport(process.env.SMTP_URL).sendMail({ from: process.env.MAIL_FROM ?? 'Atelier <no-reply@localhost>', to, subject, text });
  }
}
