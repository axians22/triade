import { z } from 'zod';

/**
 * Size/range constraints some providers' JSON modes reject. They are removed from the schema sent to the model;
 * the zod schema still enforces them on our side when the answer is parsed.
 */
const UNSUPPORTED_KEYWORDS = new Set([
  'maxItems', 'minItems', 'maxLength', 'minLength', 'maximum', 'minimum', 'exclusiveMaximum', 'exclusiveMinimum',
  'multipleOf', 'pattern', 'format', 'uniqueItems', 'maxProperties', 'minProperties',
]);

function stripUnsupported(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripUnsupported);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (UNSUPPORTED_KEYWORDS.has(k)) continue;
    // Property names are keys of "properties": never strip a field just because it is named "format".
    out[k] = k === 'properties' && v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([name, sub]) => [name, stripUnsupported(sub)]))
      : stripUnsupported(v);
  }
  return out;
}

/** JSON Schema of a zod schema, for the instructions sent to the model. */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { target: 'draft-2020-12' }) as Record<string, unknown>;
  return stripUnsupported(rest) as Record<string, unknown>;
}
