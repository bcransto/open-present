/**
 * The shape of what the server is given, said once for two uses: as JSON
 * Schema, which tells a client what each tool takes, and as the check made
 * of what it is sent, before anything is asked of the engine. What does not
 * fit is refused in plain words, which say where and what was wanted.
 *
 * Only the part of JSON Schema that the server's shapes use is understood
 * here. A shape that uses any other word is refused when it is made, so that
 * nothing can be written down that is not checked.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */

/** A shape, as JSON Schema. */
export interface Shape {
  type?: 'string' | 'number' | 'integer' | 'boolean' | 'null' | 'array' | 'object';
  /** What it is for, which the server's own words and the reference of steps show. */
  description?: string;
  const?: string | number | boolean;
  enum?: Array<string | number>;
  anyOf?: Shape[];
  minimum?: number;
  maximum?: number;
  /** For text: the most letters it may have. */
  minLength?: number;
  maxLength?: number;
  items?: Shape;
  /** A list of a set length, each place its own shape: a point, `[x, y]`. */
  prefixItems?: Shape[];
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  properties?: Record<string, Shape>;
  required?: string[];
  additionalProperties?: false;
  /** The names that the places of a list of a set length are called by, said in its description and in refusals. */
  'x-names'?: string[];
}

const UNDERSTOOD = new Set<string>([
  'type',
  'description',
  'const',
  'enum',
  'anyOf',
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'uniqueItems',
  'properties',
  'required',
  'additionalProperties',
  'x-names',
]);

/** Refuses a shape that says anything this file would not check. */
export function understood(shape: Shape): Shape {
  for (const word of Object.keys(shape)) if (!UNDERSTOOD.has(word)) throw new Error(`A shape says "${word}", which is not checked.`);
  if (shape.additionalProperties !== undefined && shape.additionalProperties !== false) throw new Error('A shape allows other fields: it must say false or nothing.');
  for (const each of [...(shape.anyOf ?? []), ...(shape.prefixItems ?? []), ...Object.values(shape.properties ?? {}), ...(shape.items ? [shape.items] : [])]) understood(each);
  return shape;
}

/**
 * What a shape wants, written as TypeScript writes a type, which Claude
 * reads at a glance: `number`, `"prep" | "teach"`, `[x: number, y: number]`,
 * `{ id: string; hidden?: boolean }`. Limits are said after, in words.
 */
export function wanted(shape: Shape): string {
  if (shape.const !== undefined) return JSON.stringify(shape.const);
  if (shape.enum) return shape.enum.map((value) => JSON.stringify(value)).join(' | ');
  if (shape.anyOf) return shape.anyOf.map(wanted).join(' | ');
  switch (shape.type) {
    case 'string':
      if (shape.minLength !== undefined && shape.maxLength !== undefined) return `string (${shape.minLength} to ${shape.maxLength} letters)`;
      if (shape.minLength !== undefined) return `string (at least ${shape.minLength} letters)`;
      return shape.maxLength === undefined ? 'string' : `string (at most ${shape.maxLength} letters)`;
    case 'number':
    case 'integer': {
      const what = shape.type === 'integer' ? 'whole number' : 'number';
      if (shape.minimum !== undefined && shape.maximum !== undefined) return `${what} (${shape.minimum} to ${shape.maximum})`;
      if (shape.minimum !== undefined) return `${what} (${shape.minimum} or more)`;
      if (shape.maximum !== undefined) return `${what} (${shape.maximum} or less)`;
      return what;
    }
    case 'boolean':
    case 'null':
      return shape.type;
    case 'array': {
      if (shape.prefixItems) {
        const names = shape['x-names'];
        const needed = shape.minItems ?? shape.prefixItems.length;
        const places = shape.prefixItems.map((place, index) => `${names?.[index] ?? `${index + 1}`}${index < needed ? '' : '?'}: ${wanted(place)}`);
        return `[${places.join(', ')}]`;
      }
      const each = shape.items ? wanted(shape.items) : 'unknown';
      // One thing or another, unbracketed, would read as one thing or a list of the other; and words with
      // brackets of their own read more plainly in another pair. A tuple or an object is bracketed already.
      const either = shape.items !== undefined && (shape.items.anyOf !== undefined || (shape.items.enum?.length ?? 0) > 1);
      const worded = each.includes('(') && !each.startsWith('{') && !each.startsWith('[');
      const list = either || worded ? `(${each})[]` : `${each}[]`;
      const most = shape.maxItems === undefined ? '' : ` (at most ${shape.maxItems})`;
      return `${list}${most}`;
    }
    case 'object': {
      const fields = Object.entries(shape.properties ?? {}).map(([name, field]) => `${name}${shape.required?.includes(name) ? '' : '?'}: ${wanted(field)}`);
      return fields.length === 0 ? '{}' : `{ ${fields.join('; ')} }`;
    }
    default:
      return 'unknown';
  }
}

/** A value as it was given, short enough to quote in a refusal. */
function quoted(value: unknown): string {
  const text = value === undefined ? 'nothing' : JSON.stringify(value);
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

/**
 * What is wrong with a value, in plain words, or `null` if it fits the shape.
 *
 * @param where what the value is called in what was sent, such as `at` or `style.fontSize`, or `''` for the whole of it
 */
export function misfit(shape: Shape, value: unknown, where: string): string | null {
  const refused = `${where === '' ? 'It' : where} must be ${wanted(shape)}, not ${quoted(value)}.`;
  if (shape.anyOf) return shape.anyOf.some((each) => misfit(each, value, where) === null) ? null : refused;
  if (shape.const !== undefined) return value === shape.const ? null : refused;
  if (shape.enum) return shape.enum.includes(value as string | number) ? null : refused;
  switch (shape.type) {
    case 'string':
      if (typeof value !== 'string') return refused;
      if (shape.minLength !== undefined && value.length < shape.minLength) return refused;
      return shape.maxLength !== undefined && value.length > shape.maxLength ? refused : null;
    case 'number':
    case 'integer':
      if (typeof value !== 'number' || !Number.isFinite(value) || (shape.type === 'integer' && !Number.isInteger(value))) return refused;
      if ((shape.minimum !== undefined && value < shape.minimum) || (shape.maximum !== undefined && value > shape.maximum)) return refused;
      return null;
    case 'boolean':
      return typeof value === 'boolean' ? null : refused;
    case 'null':
      return value === null ? null : refused;
    case 'array': {
      if (!Array.isArray(value)) return refused;
      if (shape.prefixItems) {
        if (value.length > shape.prefixItems.length || value.length < (shape.minItems ?? shape.prefixItems.length)) return refused;
        for (const [index, place] of value.entries()) if (misfit(shape.prefixItems[index]!, place, where) !== null) return refused;
        return null;
      }
      if (shape.minItems !== undefined && value.length < shape.minItems) return `${where} must have at least ${shape.minItems} in it.`;
      if (shape.maxItems !== undefined && value.length > shape.maxItems) return `${where} can have at most ${shape.maxItems} in it, not ${value.length}.`;
      if (shape.uniqueItems && new Set(value).size !== value.length) return `${where} names one more than once.`;
      if (shape.items) {
        for (const [index, each] of value.entries()) {
          const wrong = misfit(shape.items, each, `${where}[${index}]`);
          if (wrong !== null) return wrong;
        }
      }
      return null;
    }
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return refused;
      const fields = shape.properties ?? {};
      const given = value as Record<string, unknown>;
      const inside = (name: string): string => (where === '' ? name : `${where}.${name}`);
      // Its own fields alone, as `in` would find `constructor` and the like in what every object is made from.
      const has = (of: object, name: string): boolean => Object.hasOwn(of, name);
      if (shape.additionalProperties === false) {
        const other = Object.keys(given).find((name) => !has(fields, name));
        const takes = Object.keys(fields).map((name) => `"${name}"`);
        if (other !== undefined) return `There is no "${inside(other)}": ${where === '' ? 'the fields are' : `${where} takes`} ${takes.length === 0 ? 'none' : takes.join(', ')}.`;
      }
      const missing = (shape.required ?? []).find((name) => !has(given, name));
      if (missing !== undefined) return `"${inside(missing)}" is needed.`;
      for (const [name, field] of Object.entries(fields)) {
        if (!has(given, name)) continue;
        const wrong = misfit(field, given[name], inside(name));
        if (wrong !== null) return wrong;
      }
      return null;
    }
    default:
      return null;
  }
}
