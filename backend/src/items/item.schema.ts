import { z } from 'zod';

export const CATEGORIES = ['top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory'] as const;
export const PATTERNS = ['solid', 'striped', 'floral', 'plaid', 'polka', 'graphic', 'checkered', 'other'] as const;
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const ExtractionSchema = z.object({
  name: z.string().min(1).max(80),
  category: z.enum(CATEGORIES),
  subcategory: z.string().max(60),
  color: z.object({ primary: z.string().max(40), secondary: z.array(z.string().max(40)).max(3), hex }),
  pattern: z.enum(PATTERNS),
  material: z.array(z.string().max(40)).max(4),
  fit: z.string().max(40),
  style: z.array(z.string().max(30)).max(4),
  season: z.array(z.enum(['spring', 'summer', 'autumn', 'winter'])).min(1),
  formality: z.number().int().min(1).max(10),
  warmth: z.number().int().min(1).max(10),
  confidence: z.number().min(0).max(1),
  brand: z.string().max(60).nullable(),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

// An area of the photo, as fractions of its width and height.
export const CropSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0.1).max(1), h: z.number().min(0.1).max(1) })
  .refine((c) => c.x + c.w <= 1.0001 && c.y + c.h <= 1.0001, { message: 'The area must stay inside the photo' });

// Fields a user may correct by hand.
export const UpdateSchema = z.object({
  name: z.string().min(1).max(80), category: z.enum(CATEGORIES), subcategory: z.string().max(60),
  colorPrimary: z.string().max(40), colorHex: hex, pattern: z.enum(PATTERNS),
  material: z.array(z.string().max(40)).max(4), fit: z.string().max(40), style: z.array(z.string().max(30)).max(4),
  season: z.array(z.enum(['spring', 'summer', 'autumn', 'winter'])), formality: z.number().int().min(1).max(10),
  warmth: z.number().int().min(1).max(10), brand: z.string().max(60).nullable(),
  price: z.number().min(0).nullable(), condition: z.string().max(40),
}).partial().strict();
