import { validationError } from '../utils/ApiError.js';

const toDetails = (issues, prefix) =>
  issues.map((i) => ({
    field: [prefix === 'body' ? null : prefix, ...i.path].filter((p) => p !== null && p !== undefined).join('.') || prefix,
    message: i.message,
  }));

/**
 * Validates params/query/body with Zod before the controller runs. Parsed values are placed on
 * req.validated (Express 5's req.query is read-only). Raw input values are never echoed back.
 * @param {{ params?: import('zod').ZodType, query?: import('zod').ZodType, body?: import('zod').ZodType }} schemas
 */
export function validate(schemas) {
  const handler = (req, _res, next) => {
    const validated = {};
    const details = [];
    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;
      const input = part === 'body' ? (req.body ?? {}) : { ...req[part] };
      const result = schema.safeParse(input);
      if (result.success) validated[part] = result.data;
      else details.push(...toDetails(result.error.issues, part));
    }
    if (details.length) return next(validationError(details));
    req.validated = validated;
    return next();
  };
  handler.isValidator = true; // used by the route-registry test
  return handler;
}
