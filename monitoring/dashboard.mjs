export const DATA_STREAM = "logs-web1.monitoring-default";
export const DASHBOARD_ID = "web1-app-monitoring";

const timeFilter = "@timestamp >= ?_tstart AND @timestamp <= ?_tend";
const timeBucket = "time_bucket = BUCKET(@timestamp, 45, ?_tstart, ?_tend)";
const count = { type: "number", decimals: 0 };
const decimal = { type: "number", decimals: 1 };

const apiOperations = [
  ["DELETE", "/api/posts/:id", "#12 Delete post"],
  ["GET", "/api/feed", "#13 Personal feed"],
  ["PUT", "/api/posts/:id/like", "#14 Like or unlike post"],
  ["GET", "/api/conversations", "#15 Conversation list"],
  ["GET", "/api/conversations/:id/messages", "#16 Message history"],
  ["GET", "/api/notifications", "#17 Notifications"],
].map(([method, route, label]) => ({
  condition: `(method == "${method}" AND route == "${route}")`,
  label,
}));
const apiFilter = apiOperations.map(({ condition }) => condition).join(" OR ");
const apiLabels = apiOperations.map(({ condition, label }) => `${condition}, "${label}"`).join(", ");

function source(type, ...commands) {
  return {
    type: "esql",
    query: [
      `FROM ${DATA_STREAM}`,
      `WHERE ${timeFilter} AND event_type == "${type}"`,
      ...commands,
    ].join("\n| "),
  };
}

function apiSource(...commands) {
  return source("http", `WHERE ${apiFilter}`, `EVAL api = CASE(${apiLabels})`, ...commands);
}

function panel(title, [x, y, w, h], config) {
  return { type: "vis", grid: { x, y, w, h }, config: { title, ...config } };
}

function metric(title, x, dataSource, column, format) {
  return panel(title, [x, 0, 12, 5], {
    type: "metric",
    data_source: dataSource,
    metrics: [{ type: "primary", column, label: title, format }],
  });
}

function line(title, x, y, dataSource, series) {
  return panel(title, [x, y, 24, 11], {
    type: "xy",
    layers: [{
      type: "line",
      data_source: dataSource,
      x: { column: "time_bucket" },
      y: series.map(([column, label]) => ({ column, label })),
    }],
    axis: { x: { title: { visible: false } }, y: { title: { visible: false } } },
    legend: { visibility: "visible", position: "bottom" },
  });
}

function table(title, y, dataSource, rows, metrics = []) {
  return panel(title, [0, y, 48, 13], {
    type: "data_table",
    data_source: dataSource,
    rows: rows.map(([column, label]) => ({ column, label })),
    metrics: metrics.length > 0
      ? metrics.map(([column, label, format]) => ({ column, label, format }))
      : undefined,
  });
}

export const dashboard = {
  title: "WEB1 Social Media Monitoring",
  description: "Traffic, latency, and responses for APIs #12–#17, with app-wide Prisma and Node.js metrics.",
  time_range: { from: "now-1h", to: "now" },
  refresh_interval: { pause: false, value: 15_000 },
  panels: [
    metric("API requests", 0, apiSource("STATS requests = COUNT(*)"), "requests", count),
    metric("API 5xx rate", 12, apiSource(
      'WHERE outcome != "aborted"',
      'STATS responses = COUNT(*), errors = COUNT(*) WHERE outcome == "server_error"',
      "EVAL error_rate = CASE(responses > 0, TO_DOUBLE(errors) / responses, 0.0)",
    ), "error_rate", { type: "percent", decimals: 2 }),
    metric("p95 API latency (ms)", 24, apiSource(
      'WHERE outcome != "aborted"',
      "STATS p95 = PERCENTILE(duration_ms, 95)",
    ), "p95", decimal),
    metric("App-wide Prisma errors", 36, source("database",
      'WHERE action == "query_error"',
      "STATS errors = COUNT(*)",
    ), "errors", count),
    line("API requests by outcome", 0, 5, apiSource(
      `STATS completed = COUNT(*) WHERE outcome == "completed",
        errors_4xx = COUNT(*) WHERE outcome == "client_error",
        errors_5xx = COUNT(*) WHERE outcome == "server_error",
        aborted = COUNT(*) WHERE outcome == "aborted" BY ${timeBucket}`,
    ), [["completed", "1xx–3xx"], ["errors_4xx", "4xx"], ["errors_5xx", "5xx"], ["aborted", "Aborted"]]),
    line("API response latency (ms)", 24, 5, apiSource(
      'WHERE outcome != "aborted"',
      `STATS p50 = PERCENTILE(duration_ms, 50), p95 = PERCENTILE(duration_ms, 95) BY ${timeBucket}`,
    ), [["p50", "p50"], ["p95", "p95"]]),
    table("API performance", 16, apiSource(
      `STATS requests = COUNT(*),
        client_errors = COUNT(*) WHERE outcome == "client_error",
        server_errors = COUNT(*) WHERE outcome == "server_error",
        p95 = PERCENTILE(duration_ms, 95) WHERE outcome != "aborted" BY api`,
      "SORT api ASC",
    ), [["api", "API"]], [
      ["requests", "Requests", count], ["client_errors", "4xx", count],
      ["server_errors", "5xx", count], ["p95", "p95 (ms)", decimal],
    ]),
    table("Recent API requests", 29, apiSource(
      "KEEP @timestamp, api, outcome, status_code, duration_ms, request_id",
      "SORT @timestamp DESC",
      "LIMIT 30",
    ), [
      ["@timestamp", "Time"], ["api", "API"], ["outcome", "Outcome"], ["request_id", "Request ID"],
    ], [["status_code", "HTTP status", count], ["duration_ms", "Duration (ms)", decimal]]),
    table("HTTP responses by status", 42, apiSource(
      'WHERE outcome != "aborted" AND status_code IS NOT NULL',
      "STATS responses = COUNT(*) BY api, status_code",
      "SORT api ASC, status_code ASC",
    ), [["api", "API"], ["status_code", "HTTP status"]], [["responses", "Responses", count]]),
    line("Prisma query latency (ms)", 0, 55, source("database",
      'WHERE action == "query"',
      `STATS p50 = PERCENTILE(duration_ms, 50), p95 = PERCENTILE(duration_ms, 95) BY ${timeBucket}`,
    ), [["p50", "p50"], ["p95", "p95"]]),
    line("Node.js memory (MiB)", 24, 55, source("process",
      `STATS rss = MAX(rss_mib), heap = MAX(heap_used_mib) BY ${timeBucket}`,
    ), [["rss", "Peak RSS"], ["heap", "Peak heap used"]]),
    line("Node.js CPU (%)", 0, 66, source("process",
      `STATS peak_cpu = MAX(cpu_percent) BY ${timeBucket}`,
    ), [["peak_cpu", "Peak process CPU"]]),
    line("Node.js event-loop delay (ms)", 24, 66, source("process",
      `STATS peak_delay = MAX(event_loop_p95_ms) BY ${timeBucket}`,
    ), [["peak_delay", "Max sampled p95"]]),
  ],
};
