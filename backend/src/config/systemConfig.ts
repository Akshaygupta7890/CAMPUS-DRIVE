/** Single source of truth for the fixed hackathon parameters. */
export const systemConfig = {
  tenantQuotaBytes: 15 * 1024 * 1024,
  shareLinkTtlSeconds: 10 * 60,
  versionsRetained: 3,
  allowedTypes: {
    'application/pdf': ['pdf'],
    'image/png': ['png'],
    'image/jpeg': ['jpg', 'jpeg'],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  } as Record<string, string[]>,
  signedUrlTtlSeconds: 60,
  inviteTtlSeconds: 7 * 24 * 3600,
  bucket: 'campusdrive-files',
};
