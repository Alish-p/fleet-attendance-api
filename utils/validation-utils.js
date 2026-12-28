import { z } from 'zod';

const optionalDate = z.preprocess(
  (val) => (val === '' ? null : val),
  z.coerce.date().nullable().optional()
);

const optionalNonNegativeNumber = (message = 'Value must be at least 0') =>
  z.preprocess(
    (val) => (val === '' ? null : val),
    z.coerce.number().min(0, message).nullable().optional()
  );

const bankDetailsSchema = z
  .object({
    name: z.string().trim().optional(),
    branch: z.string().trim().optional(),
    ifsc: z.string().trim().optional(),
    place: z.string().trim().optional(),
    accNo: z.string().trim().optional(),
  })
  .optional();

export { optionalDate, bankDetailsSchema, optionalNonNegativeNumber };
