const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 200_000;
const MAX_TAGS = 50;
const MAX_TAG_LENGTH = 64;

const ISO_DATE_TIME = /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?(?:Z|[+-]\\d{2}:\\d{2})$/;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidDateTime(value) {
  return typeof value === "string"
    && ISO_DATE_TIME.test(value)
    && Number.isFinite(Date.parse(value));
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
  } else {
    if (input.tags.length > MAX_TAGS) issues.push(issue("tags", `At most ${MAX_TAGS} tags are allowed.`));
    input.tags.forEach((tag, index) => {
      if (typeof tag !== "string" || tag.trim().length === 0 || tag.length > MAX_TAG_LENGTH) {
        issues.push(issue(`tags[${index}]`, `Tag must be a non-empty string of at most ${MAX_TAG_LENGTH} characters.`));
      }
    });
  }

  if (!Array.isArray(input.attachmentIds)) {
    issues.push(issue("attachmentIds", "Attachment IDs must be an array."));
  } else {
    input.attachmentIds.forEach((id, index) => {
      if (!isNonEmptyString(id)) issues.push(issue(`attachmentIds[${index}]`, "Attachment ID must be a non-empty string."));
    });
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
