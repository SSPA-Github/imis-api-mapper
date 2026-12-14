export {
	formatDate,
	formatExactTime,
	formatPreciseTime,
	formatRelative,
} from "./localTime";

export const formatDuration = (value) => {
	if (value === null || value === undefined) return "—";
	if (value < 1000) return `${value} ms`;
	return `${(value / 1000).toFixed(2)} s`;
};

export const WEEKDAY_OPTIONS = [
	{ value: 0, short: "Sun", label: "Sunday" },
	{ value: 1, short: "Mon", label: "Monday" },
	{ value: 2, short: "Tue", label: "Tuesday" },
	{ value: 3, short: "Wed", label: "Wednesday" },
	{ value: 4, short: "Thu", label: "Thursday" },
	{ value: 5, short: "Fri", label: "Friday" },
	{ value: 6, short: "Sat", label: "Saturday" },
];

export const INTERVAL_UNITS = [
	{ value: "seconds", label: "Seconds", multiplier: 1 },
	{ value: "minutes", label: "Minutes", multiplier: 60 },
	{ value: "hours", label: "Hours", multiplier: 3600 },
];

const pad2 = (value) => String(value).padStart(2, "0");

export const formatTime12h = (hour, minute) => {
	const h = Number(hour);
	const m = Number(minute);
	if (Number.isNaN(h) || Number.isNaN(m)) return "";
	const suffix = h >= 12 ? "PM" : "AM";
	const displayHour = h % 12 === 0 ? 12 : h % 12;
	return `${pad2(displayHour)}:${pad2(m)} ${suffix}`;
};

const parseTimeParts = (timeStr = "00:00") => {
	const [rawH, rawM] = String(timeStr || "00:00").split(":");
	const hour = Math.min(23, Math.max(0, Number.parseInt(rawH, 10) || 0));
	const minute = Math.min(59, Math.max(0, Number.parseInt(rawM, 10) || 0));
	return { hour, minute };
};

const parseWeekdayTokens = (expr) => {
	const days = new Set();
	for (const part of String(expr || "").split(",")) {
		const token = part.trim();
		if (!token) return null;
		const rangeMatch = token.match(/^([0-7])-([0-7])$/);
		if (rangeMatch) {
			const start = Number(rangeMatch[1]);
			const end = Number(rangeMatch[2]);
			if (start > end) return null;
			for (let d = start; d <= end; d += 1) days.add(d === 7 ? 0 : d);
		} else if (/^[0-7]$/.test(token)) {
			const d = Number(token);
			days.add(d === 7 ? 0 : d);
		} else {
			return null;
		}
	}
	return days.size ? [...days].sort((a, b) => a - b) : null;
};

const formatWeekdaySummary = (days) => {
	const key = days.join(",");
	if (key === "0,6") return "Weekends";
	if (key === "1,2,3,4,5") return "Weekdays";
	if (key === "0,1,2,3,4,5,6") return "Daily";
	return `Every ${days.map((d) => WEEKDAY_OPTIONS[d]?.short || d).join(", ")}`;
};

export const buildCronFromSchedule = (form) => {
	const type = form?.scheduleType || "interval";
	if (type === "hourly") {
		const minute = Math.min(59, Math.max(0, Number.parseInt(form.scheduleMinute, 10) || 0));
		return `${minute} * * * *`;
	}
	if (type === "daily") {
		const { hour, minute } = parseTimeParts(form.scheduleTime);
		return `${minute} ${hour} * * *`;
	}
	if (type === "weekly") {
		const { hour, minute } = parseTimeParts(form.scheduleTime);
		const days = [...new Set((form.scheduleWeekdays || []).map(Number))].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
		const dow = days.length === 0 ? "*" : days.join(",") === "1,2,3,4,5" ? "1-5" : days.join(",");
		return `${minute} ${hour} * * ${dow}`;
	}
	if (type === "monthly") {
		const { hour, minute } = parseTimeParts(form.scheduleTime);
		const day = Math.min(31, Math.max(1, Number.parseInt(form.scheduleMonthDay, 10) || 1));
		return `${minute} ${hour} ${day} * *`;
	}
	return String(form?.cron || "").trim();
};

export const buildIntervalSeconds = (value, unit = "seconds") => {
	const num = Number.parseInt(value, 10);
	if (!Number.isFinite(num) || num <= 0) return NaN;
	const mult = INTERVAL_UNITS.find((item) => item.value === unit)?.multiplier || 1;
	return num * mult;
};

export const describeCron = (cron) => {
	const text = String(cron || "").trim();
	if (!text) return null;
	const parts = text.split(/\s+/);
	if (parts.length !== 5) return null;
	const [min, hour, dom, mon, dow] = parts;

	if (/^\d{1,2}$/.test(min) && hour === "*" && dom === "*" && mon === "*" && dow === "*") {
		const m = Number(min);
		if (m >= 0 && m <= 59) return `Hourly at :${pad2(m)}`;
	}
	if (/^\d{1,2}$/.test(min) && /^\d{1,2}$/.test(hour) && mon === "*") {
		const m = Number(min);
		const h = Number(hour);
		if (m < 0 || m > 59 || h < 0 || h > 23) return null;
		const timeLabel = formatTime12h(h, m);
		if (dom === "*" && dow === "*") return `Daily at ${timeLabel}`;
		if (dom === "*" && dow !== "*") {
			const days = parseWeekdayTokens(dow);
			if (days) return `${formatWeekdaySummary(days)} at ${timeLabel}`;
		}
		if (/^\d{1,2}$/.test(dom) && dow === "*") {
			const d = Number(dom);
			if (d >= 1 && d <= 31) return `Monthly (day ${d}) at ${timeLabel}`;
		}
	}
	return null;
};

export const parseScheduleToFormFields = (job) => {
	const defaults = {
		scheduleType: "interval",
		intervalValue: "60",
		intervalUnit: "seconds",
		scheduleTime: "00:00",
		scheduleWeekdays: [0, 6],
		scheduleMonthDay: "1",
		scheduleMinute: "0",
		cron: job?.cron || "*/5 * * * *",
	};
	if (!job) return defaults;
	if (!job.cron && job.interval_seconds) {
		const secs = Number(job.interval_seconds);
		if (secs >= 3600 && secs % 3600 === 0) {
			return { ...defaults, scheduleType: "interval", intervalValue: String(secs / 3600), intervalUnit: "hours" };
		}
		if (secs >= 60 && secs % 60 === 0) {
			return { ...defaults, scheduleType: "interval", intervalValue: String(secs / 60), intervalUnit: "minutes" };
		}
		return { ...defaults, scheduleType: "interval", intervalValue: String(secs), intervalUnit: "seconds" };
	}
	const text = String(job.cron || "").trim();
	const parts = text.split(/\s+/);
	if (parts.length === 5) {
		const [min, hour, dom, mon, dow] = parts;
		if (/^\d{1,2}$/.test(min) && hour === "*" && dom === "*" && mon === "*" && dow === "*") {
			return { ...defaults, scheduleType: "hourly", scheduleMinute: String(Number(min)), cron: text };
		}
		if (/^\d{1,2}$/.test(min) && /^\d{1,2}$/.test(hour) && mon === "*") {
			const time = `${pad2(Number(hour))}:${pad2(Number(min))}`;
			if (dom === "*" && dow === "*") {
				return { ...defaults, scheduleType: "daily", scheduleTime: time, cron: text };
			}
			if (dom === "*" && dow !== "*") {
				const days = parseWeekdayTokens(dow);
				if (days) {
					return { ...defaults, scheduleType: "weekly", scheduleTime: time, scheduleWeekdays: days, cron: text };
				}
			}
			if (/^\d{1,2}$/.test(dom) && dow === "*") {
				return { ...defaults, scheduleType: "monthly", scheduleTime: time, scheduleMonthDay: String(Number(dom)), cron: text };
			}
		}
	}
	return { ...defaults, scheduleType: "cron", cron: text || "*/5 * * * *" };
};

export const scheduleLabel = (job) => {
	if (!job) return "—";
	if (job.cron) return describeCron(job.cron) || `Cron · ${job.cron}`;
	if (job.interval_seconds) return `Every ${formatDuration(job.interval_seconds * 1000)}`;
	return "—";
};

export const extractHumanMessage = (value) => {
	if (!value) return null;
	if (typeof value === "string") {
		const trimmed = value.trim();
		if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
			try {
				const parsed = JSON.parse(trimmed);
				const extracted = extractHumanMessage(parsed);
				if (extracted) return extracted;
			} catch {}
		}
		return trimmed;
	}
	if (typeof value === "object") {
		if (Array.isArray(value)) {
			const items = value.map(extractHumanMessage).filter(Boolean);
			if (items.length) return items.join("; ");
		}
		if (typeof value.message === "string" && value.message.trim()) {
			return extractHumanMessage(value.message);
		}
		if (typeof value.msg === "string" && value.msg.trim()) {
			return extractHumanMessage(value.msg);
		}
		if (typeof value.error === "string" && value.error.trim()) {
			return extractHumanMessage(value.error);
		}
		if (value.detail !== undefined) {
			const nested = extractHumanMessage(value.detail);
			if (nested) return nested;
		}
	}
	return null;
};

export const getErrorMessage = (error, fallback = "Something went wrong.") => {
	const data = error?.response?.data;
	const extracted =
		extractHumanMessage(data?.detail) ||
		extractHumanMessage(data?.message) ||
		extractHumanMessage(data) ||
		extractHumanMessage(error?.message);

	return extracted || fallback;
};

export const METHODS = [
	"GET",
	"POST",
	"PUT",
	"PATCH",
	"DELETE",
	"HEAD",
	"OPTIONS",
];

/** Methods the backend accepts a body for. */
export const METHODS_WITH_BODY = ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

export const supportsBody = (method) => METHODS_WITH_BODY.includes(method);

export const formatBytes = (value) => {
	if (value === null || value === undefined) return "—";
	if (value < 1024) return `${value} B`;
	if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
	return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};

/** Turn `{ "A": "b" }` into the `[{ name, value }]` rows the form edits. */
export const headersToRows = (headers) =>
	Object.entries(headers || {}).map(([name, value]) => ({ name, value }));

/** Turn form rows back into an object, dropping blank names. */
export const rowsToHeaders = (rows) => {
	const headers = {};
	(rows || []).forEach((row) => {
		const name = (row.name || "").trim();
		if (name) headers[name] = (row.value || "").trim();
	});
	return headers;
};

/** Pretty-print a body when it parses as JSON, otherwise show it verbatim. */
export const formatBody = (body) => {
	if (body === null || body === undefined || body === "") return "";
	try {
		return JSON.stringify(JSON.parse(body), null, 2);
	} catch {
		return body;
	}
};

/* ------------------------------------------------------------------ *
 * API mapping helpers (read-only view of `api_endpoint` +
 * `api_endpoint_parameter_mapping`).
 *
 * Direction follows the gateway runtime, the same convention the endpoints
 * page shows with its outbound/inbound icons:
 *   source_api_url  -> the EXTERNAL API, the upstream actually dialled
 *   target_api_url  -> the INTERNAL API, the route that receives the payload
 * A mapping-backed job always calls the external API first and forwards its
 * response verbatim to the internal API.
 * ------------------------------------------------------------------ */

/** Marks a run body written as the two-leg mapping envelope. */
export const MAPPING_RUN_KIND = "api-mapping-cron-run";

/** How a mapped parameter travels on the target request. */
export const PARAM_LOCATIONS = ["BODY", "HEADER", "QUERY"];

/** Legacy rows spell the query location "QUERYSTRING" (or "QUERY_STRING"). */
const PARAM_LOCATION_ALIASES = {
	QUERYSTRING: "QUERY",
	QUERY_STRING: "QUERY",
};

/** Normalise the mapping's `method` to one the scheduler accepts. */
export const MAPPING_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

export const normalizeMappingMethod = (method, fallback = "POST") => {
	const normalized = String(method || "").trim().toUpperCase();
	return MAPPING_METHODS.includes(normalized) ? normalized : fallback;
};

/** The external (upstream) API of a mapping — the one always called first. */
export const mappingExternalUrl = (mapping) =>
	String(mapping?.source_api_url || "").trim();

/** The internal API of a mapping — the one that receives the external payload. */
export const mappingInternalUrl = (mapping) =>
	String(mapping?.target_api_url || "").trim();

/** An internal URL must be absolute for the payload to be delivered to it. */
export const isAbsoluteHttpUrl = (url) =>
	/^https?:\/\//i.test(String(url || "").trim());

/** Split a mapping's parameter rows into their BODY/HEADER/QUERY buckets. */
export const groupParametersByLocation = (parameters) => {
	const groups = { BODY: [], HEADER: [], QUERY: [] };
	(parameters || []).forEach((parameter) => {
		if (parameter?.is_active === false) return;
		const raw = String(parameter?.parameter_type || "BODY").trim().toUpperCase();
		const normalized = PARAM_LOCATION_ALIASES[raw] || raw;
		const location = PARAM_LOCATIONS.includes(normalized) ? normalized : "BODY";
		groups[location].push(parameter);
	});
	return groups;
};

/**
 * The name the cron job's own request carries for a parameter. The gateway
 * reads inbound values by `target_parameter` and renames them to
 * `source_parameter` on the way out to the external API.
 */
export const parameterInternalName = (parameter) =>
	String(parameter?.target_parameter || "").trim();

/** The name the same parameter takes on the external API. */
export const parameterExternalName = (parameter) =>
	String(parameter?.source_parameter || "").trim();

/** `{ name, value }` rows seeded from a bucket of mapped parameters. */
export const parametersToRows = (parameters) =>
	(parameters || [])
		.map((parameter) => ({ name: parameterInternalName(parameter), value: "" }))
		.filter((row) => row.name);

/** A JSON body skeleton keyed by the internal field names. */
export const buildBodySkeleton = (parameters) => {
	const names = (parameters || []).map(parameterInternalName).filter(Boolean);
	if (!names.length) return "";
	return `${JSON.stringify(
		Object.fromEntries(names.map((name) => [name, ""])),
		null,
		2,
	)}\n`;
};

/** Merge freshly mapped rows into the rows already on the form. */
export const mergeRows = (existing, incoming) => {
	const merged = [...(existing || [])];
	(incoming || []).forEach((row) => {
		const name = (row?.name || "").trim();
		if (!name) return;
		const position = merged.findIndex(
			(item) => (item.name || "").trim().toLowerCase() === name.toLowerCase(),
		);
		if (position === -1) merged.push({ ...row });
	});
	return merged;
};

/**
 * The two-leg envelope a mapping run stores, or `null` for a plain run whose
 * body is just the upstream response.
 */
export const parseMappingRun = (run) => {
	if (!run?.response_body) return null;
	try {
		const parsed = JSON.parse(run.response_body);
		if (parsed && parsed.kind === MAPPING_RUN_KIND) return parsed;
	} catch {
		/* A plain body that is not JSON is not a mapping run. */
	}
	return null;
};

/** Pretty-print one leg's captured body for the run detail view. */
export const formatLegBody = (leg) => {
	const body = leg?.body;
	if (body === null || body === undefined || body === "") return "";
	if (typeof body === "string") return formatBody(body);
	return JSON.stringify(body, null, 2);
};

export const initialJobForm = {
	job_id: "",
	name: "",
	url: "",
	method: "GET",
	scheduleType: "interval",
	intervalValue: "60",
	intervalUnit: "seconds",
	scheduleTime: "00:00",
	scheduleWeekdays: [0, 6],
	scheduleMonthDay: "1",
	scheduleMinute: "0",
	cron: "*/5 * * * *",
	headers: [],
	body: "",
	/** "manual" keeps the free-text URL box; "mapping" registers from a mapping. */
	sourceMode: "manual",
	/** Id of the selected API mapping, when registering from one. */
	mappingId: null,
};
