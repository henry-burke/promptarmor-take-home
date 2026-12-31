import { z } from "zod";
export const products = {
  PERSONAL_LOAN: "Personal Loan",
  CREDIT_CARD: "Credit Card",
  MORTGAGE: "Mortgage Prequalification",
};
export const channels = {
  EMAIL: "Email",
  PAID_SOCIAL: "Paid Social",
  AFFILIATE_LANDING_PAGE: "Affiliate Landing Page",
  DISPLAY_AD: "Display Ad",
};
export const limit = 5 * 1024 * 1024;
const link = z
  .string()
  .trim()
  .max(2048)
  .refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      return (
        /^https:\/\//i.test(s) &&
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !/\s|\\/u.test(s) &&
        !/\p{Cc}|\p{Bidi_Control}/u.test(s)
      );
    } catch {
      return false;
    }
  }, "Use a valid HTTPS link without credentials.");
export const intake = z.object({
  requestId: z.uuid(),
  title: z.string().trim().min(1, "Enter a campaign title.").max(140),
  productLine: z.enum(Object.keys(products) as (keyof typeof products)[]),
  channel: z.enum(Object.keys(channels) as (keyof typeof channels)[]),
  launchDate: z.iso
    .datetime()
    .transform((s) => new Date(s))
    .refine((d) => d.getTime() > Date.now(), "Choose a future launch time."),
  copyText: z.string().trim().min(1, "Provide campaign copy.").max(20000),
  sourceUrl: link.default(""),
  assetUrl: link.default(""),
  targetUrl: link.default(""),
});
export function fileType(bytes: Uint8Array) {
  const signatures = {
    "image/png": [137, 80, 78, 71, 13, 10, 26, 10],
    "image/jpeg": [255, 216, 255],
    "application/pdf": [37, 80, 68, 70, 45],
  };
  return Object.entries(signatures).find(([, sig]) =>
    sig.every((v, i) => bytes[i] === v),
  )?.[0];
}

export const revision = intake
  .pick({ copyText: true, assetUrl: true, targetUrl: true, sourceUrl: true })
  .extend({
    submissionId: z.guid(),
    previousVersionId: z.guid(),
    source: z.enum(["keep", "link", "upload"]),
  });
export type Revision = z.infer<typeof revision>;

export function synthetic(url: string) {
  return /^https:\/\/example\.com(?:\/(?:revised)?)?$/.test(url);
}
