const PAGE_FORMAT = /^(?:Alpha|Intensity|LuminanceAlpha|RGB565|RGBA4444|RGB888|RGBA8888)$/i;
const TEXTURE_FILTER = /^(?:Nearest|Linear|MipMap(?:NearestNearest|LinearNearest|NearestLinear|LinearLinear)?)$/i;
const PAGE_FIELDS = new Set(["format", "filter", "repeat", "pma"]);
const REGION_ONLY_FIELDS = new Set([
  "rotate", "xy", "bounds", "orig", "offset", "offsets", "index", "split", "pad",
]);

/**
 * In:   A field key and its trimmed value.
 * Out:  Whether this field distinguishes a page from a region's numeric metadata.
 * Why:  A region can reuse a page field's key for a custom numeric value.
 */
function isPageProperty(field, value) {
  if (field === "format") return PAGE_FORMAT.test(value);
  if (field === "filter") {
    const filters = value.split(",");
    return filters.length === 2 && filters.every((filter) => TEXTURE_FILTER.test(filter.trim()));
  }
  if (field === "repeat") return /^(?:none|x|y|xy)$/.test(value);
  return field === "pma" && /^(?:true|false)$/.test(value);
}

/**
 * In:   Spine atlas text (CRLF, LF, or CR; optional leading 4.x header fields).
 * Out:  Page names in source order, preserving duplicates and spelling after Spine's line trim.
 *       Names are not decoded, resolved, or checked against any path policy.
 *       Returns [] for empty or ambiguous input; never returns a partial list.
 * Why:  Identify texture dependencies from atlas structure, not extensions or sibling files.
 */
export function atlasPageNames(text) {
  if (typeof text !== "string") return [];

  const pages = [];
  let inPreamble = true;
  let hasPreambleFields = false;
  let pageName = null;
  let hasPageField = false;
  let inRegions = false;

  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) {
      if (pageName !== null && !hasPageField) return [];
      if (hasPreambleFields) inPreamble = false;
      pageName = null;
      continue;
    }

    const colon = line.indexOf(":");
    const field = colon < 0 ? null : line.slice(0, colon).trim();
    const pageField = PAGE_FIELDS.has(field);
    const regionOnly = REGION_ONLY_FIELDS.has(field);

    // Only the initial preamble may precede a page without belonging to it.
    // Atlas fields reserved for pages or regions here could mean a missing name.
    if (inPreamble && field !== null) {
      if (!field || pageField || regionOnly || field === "size") return [];
      hasPreambleFields = true;
      continue;
    }

    if (pageName === null) {
      if (pageField || regionOnly || field === "size") return [];
      inPreamble = false;
      pageName = line;
      hasPageField = false;
      inRegions = false;
    } else if (field === null) {
      if (!hasPageField) return [];
      inRegions = true;
    } else if (!field || (!inRegions && regionOnly)) {
      return [];
    } else if (pageField) {
      const hasPageValue = isPageProperty(field, line.slice(colon + 1).trim());
      // A page property after a region may mean a missing blank separator.
      if (inRegions ? hasPageValue : !hasPageValue) return [];
      if (inRegions) continue;
      if (!hasPageField) pages.push(pageName);
      hasPageField = true;
    }
  }

  // Modern readers allow omitted page fields, but a bare or size-only section
  // could also be an orphan region. Require a page-only field in every section.
  return pageName !== null && !hasPageField ? [] : pages;
}
