// server/zod.js
// Production-ready, zero-dependency Zod-compatible schema validation engine

export class ZodError extends Error {
  constructor(issues) {
    super(issues.map(i => `${i.path.join('.') || 'root'}: ${i.message}`).join(', '));
    this.name = 'ZodError';
    this.issues = issues;
  }
}

class BaseSchema {
  constructor() {
    this._optional = false;
    this._nullable = false;
    this._default = undefined;
    this._refinements = [];
  }

  optional() {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._optional = true;
    return s;
  }

  nullable() {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._nullable = true;
    return s;
  }

  default(val) {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._default = val;
    return s;
  }

  refine(fn, msg = 'Invalid value') {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._refinements = [...this._refinements, { fn, msg }];
    return s;
  }

  safeParse(val) {
    const issues = [];
    let value = val;

    if (value === undefined && this._default !== undefined) {
      value = typeof this._default === 'function' ? this._default() : this._default;
    }

    if (value === undefined) {
      if (this._optional) return { success: true, data: undefined };
      return { success: false, error: new ZodError([{ path: [], message: 'Field is required' }]) };
    }

    if (value === null) {
      if (this._nullable || this._optional) return { success: true, data: null };
      return { success: false, error: new ZodError([{ path: [], message: 'Field cannot be null' }]) };
    }

    const validated = this._validate(value, [], issues);
    if (issues.length > 0) {
      return { success: false, error: new ZodError(issues) };
    }

    for (const r of this._refinements) {
      try {
        if (!r.fn(validated)) {
          return { success: false, error: new ZodError([{ path: [], message: r.msg }]) };
        }
      } catch (err) {
        return { success: false, error: new ZodError([{ path: [], message: r.msg || err.message }]) };
      }
    }

    return { success: true, data: validated };
  }

  parse(val) {
    const res = this.safeParse(val);
    if (!res.success) throw res.error;
    return res.data;
  }
}

class StringSchema extends BaseSchema {
  constructor() {
    super();
    this._min = null;
    this._max = null;
    this._isEmail = false;
    this._regex = null;
  }

  min(n, msg) {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._min = { n, msg: msg || `Must contain at least ${n} character(s)` };
    return s;
  }

  max(n, msg) {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._max = { n, msg: msg || `Must contain at most ${n} character(s)` };
    return s;
  }

  email(msg) {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._isEmail = msg || 'Invalid email address format';
    return s;
  }

  regex(pattern, msg) {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._regex = { pattern, msg: msg || 'Invalid format' };
    return s;
  }

  _validate(val, path, issues) {
    if (typeof val !== 'string') {
      issues.push({ path, message: `Expected string, received ${typeof val}` });
      return val;
    }
    if (this._min && val.length < this._min.n) {
      issues.push({ path, message: this._min.msg });
    }
    if (this._max && val.length > this._max.n) {
      issues.push({ path, message: this._max.msg });
    }
    if (this._isEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      issues.push({ path, message: typeof this._isEmail === 'string' ? this._isEmail : 'Invalid email format' });
    }
    if (this._regex && !this._regex.pattern.test(val)) {
      issues.push({ path, message: this._regex.msg });
    }
    return val;
  }
}

class NumberSchema extends BaseSchema {
  constructor() {
    super();
    this._min = null;
    this._max = null;
    this._int = false;
  }

  min(n, msg) {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._min = { n, msg: msg || `Must be greater than or equal to ${n}` };
    return s;
  }

  max(n, msg) {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._max = { n, msg: msg || `Must be less than or equal to ${n}` };
    return s;
  }

  int(msg) {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._int = msg || 'Must be an integer';
    return s;
  }

  positive(msg) {
    return this.min(1, msg || 'Must be positive');
  }

  nonnegative(msg) {
    return this.min(0, msg || 'Must be non-negative');
  }

  _validate(val, path, issues) {
    const num = Number(val);
    if (isNaN(num)) {
      issues.push({ path, message: `Expected number, received ${typeof val}` });
      return val;
    }
    if (this._int && !Number.isInteger(num)) {
      issues.push({ path, message: this._int });
    }
    if (this._min && num < this._min.n) {
      issues.push({ path, message: this._min.msg });
    }
    if (this._max && num > this._max.n) {
      issues.push({ path, message: this._max.msg });
    }
    return num;
  }
}

class BooleanSchema extends BaseSchema {
  _validate(val, path, issues) {
    if (typeof val === 'boolean') return val;
    if (val === 1 || val === '1' || val === 'true') return true;
    if (val === 0 || val === '0' || val === 'false') return false;
    issues.push({ path, message: `Expected boolean, received ${typeof val}` });
    return val;
  }
}

class EnumSchema extends BaseSchema {
  constructor(values, msg) {
    super();
    this.values = values;
    this.msg = msg;
  }

  _validate(val, path, issues) {
    if (!this.values.includes(val)) {
      issues.push({
        path,
        message: this.msg || `Invalid enum value. Expected one of: ${this.values.join(', ')}`
      });
    }
    return val;
  }
}

class ArraySchema extends BaseSchema {
  constructor(elementSchema) {
    super();
    this.elementSchema = elementSchema;
    this._min = null;
  }

  min(n, msg) {
    const s = Object.create(Object.getPrototypeOf(this));
    Object.assign(s, this);
    s._min = { n, msg: msg || `Must contain at least ${n} items` };
    return s;
  }

  _validate(val, path, issues) {
    if (!Array.isArray(val)) {
      issues.push({ path, message: `Expected array, received ${typeof val}` });
      return val;
    }
    if (this._min && val.length < this._min.n) {
      issues.push({ path, message: this._min.msg });
    }
    const result = [];
    val.forEach((item, idx) => {
      const res = this.elementSchema.safeParse(item);
      if (!res.success) {
        for (const iss of res.error.issues) {
          issues.push({ path: [...path, idx, ...iss.path], message: iss.message });
        }
      } else {
        result.push(res.data);
      }
    });
    return result;
  }
}

class ObjectSchema extends BaseSchema {
  constructor(shape) {
    super();
    this.shape = shape;
  }

  partial() {
    const newShape = {};
    for (const [k, v] of Object.entries(this.shape)) {
      newShape[k] = v.optional();
    }
    return new ObjectSchema(newShape);
  }

  extend(moreShape) {
    return new ObjectSchema({ ...this.shape, ...moreShape });
  }

  _validate(val, path, issues) {
    if (typeof val !== 'object' || val === null || Array.isArray(val)) {
      issues.push({ path, message: `Expected object, received ${typeof val}` });
      return val;
    }
    const result = { ...val };
    for (const [key, schema] of Object.entries(this.shape)) {
      const childRes = schema.safeParse(val[key]);
      if (!childRes.success) {
        for (const iss of childRes.error.issues) {
          issues.push({ path: [...path, key, ...iss.path], message: iss.message });
        }
      } else {
        result[key] = childRes.data;
      }
    }
    return result;
  }
}

export const z = {
  string: () => new StringSchema(),
  number: () => new NumberSchema(),
  boolean: () => new BooleanSchema(),
  enum: (vals, msg) => new EnumSchema(vals, msg),
  array: (schema) => new ArraySchema(schema),
  object: (shape) => new ObjectSchema(shape),
};

export default z;
