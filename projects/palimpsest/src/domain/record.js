const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 200_000;
const MAX_TAGS = 50;
const MAX_TAG_LENGTH = 64;

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function isRecordId(value) {
  return isNonEmptyString(value) && value === value.trim();
}

const EDITABLE_FIELDS = new Set([
  "type", "title", "body", "occurredAt", "createdAt", "updatedAt", "tags", "attachmentIds"
]);

// Validate the edit command separately from the merged record and any future file importer.
export function validateChanges(changes) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
    return { ok: false, error: { code: "INVALID_COMMAND", message: "Changes must be an object." } };
  }
  if ("id" in changes) {
    return { ok: false, error: { code: "IMMUTABLE_ID", message: "Record IDs cannot be changed." } };
  }
  const keys = Object.keys(changes);
  if (!keys.length || keys.some(key => !EDITABLE_FIELDS.has(key))) {
    return { ok: false, error: { code: "INVALID_COMMAND", message: "Provide only recognized record fields to edit." } };
  }
  const value = { ...changes };
  for (const field of ["tags", "attachmentIds"]) {
    if (Array.isArray(value[field])) value[field] = value[field].slice();
  }
  return { ok: true, value };
}

function isValidDateTime(value) {
  if (typeof value !== "string" || !ISO_DATE_TIME.test(value)) return false;
  // Date.parse can normalize February 30. Check the written date before applying the offset.
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= days[month - 1] && Number.isFinite(Date.parse(value));
}

function issue(path, message) {
  return { path, message };
}

/**
 * Validate an untrusted record without mutating it.
 * Returns a normalized copy when valid, or a list of field issues.
 */
export function validateRecord(input) {
  const issues = [];

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, issues: [issue("$", "Record must be an object.")] };
  }

  if (!isNonEmptyString(input.id)) issues.push(issue("id", "ID must be a non-empty string."));
  if (!isNonEmptyString(input.type)) issues.push(issue("type", "Type must be a non-empty string."));
  if (typeof input.title !== "string" || input.title.trim().length === 0) {
    issues.push(issue("title", "Title must be a non-empty string."));
  } else if (input.title.length > MAX_TITLE_LENGTH) {
    issues.push(issue("title", `Title must be at most ${MAX_TITLE_LENGTH} characters.`));
  }

  if (typeof input.body !== "string") {
    issues.push(issue("body", "Body must be a string."));
  } else if (input.body.length > MAX_BODY_LENGTH) {
    issues.push(issue("body", `Body must be at most ${MAX_BODY_LENGTH} characters.`));
  }

  for (const field of ["occurredAt", "createdAt", "updatedAt"]) {
    if (!isValidDateTime(input[field])) {
      issues.push(issue(field, "Must be a valid ISO 8601 date-time with a timezone."));
    }
  }

  if (!Array.isArray(input.tags)) {
    issues.push(issue("tags", "Tags must be an array."));
  } else if (input.tags.length > MAX_TAGS) {
    issues.push(issue("tags", `At most ${MAX_TAGS} tags are allowed.`));
  } else {
    for (const [index, tag] of input.tags.entries()) {
      if (typeof tag !== "string" || tag.trim().length === 0 || tag.length > MAX_TAG_LENGTH) {
        issues.push(issue(`tags[${index}]`, `Tag must be a non-empty string of at most ${MAX_TAG_LENGTH} characters.`));
      }
    }
  }

  if (!Array.isArray(input.attachmentIds)) {
    issues.push(issue("attachmentIds", "Attachment IDs must be an array."));
  } else {
    for (const [index, id] of input.attachmentIds.entries()) {
      if (!isNonEmptyString(id)) {
        issues.push(issue(`attachmentIds[${index}]`, "Attachment ID must be a non-empty string."));
        break;
      }
    }
  }

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    value: {
      id: input.id.trim(),
      type: input.type.trim(),
      title: input.title.trim(),
      body: input.body,
      occurredAt: input.occurredAt,
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
      tags: [...new Set(input.tags.map((tag) => tag.trim()))],
      attachmentIds: [...new Set(input.attachmentIds.map((id) => id.trim()))]
    }
  };
}
