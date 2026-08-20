// Minimal HealthOS API — node:http, zero dependencies (06 §10: UI is not the scoring target).
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createBootstrap } from "../bootstrap.js";
import { HealthOSError } from "../../domain/errors.js";
import { loadSyntheticPatients, repoRootOf } from "../../providers/fixtures/synthetic-fixtures.js";
// Render/Railway-style hosts inject PORT; local dev defaults to 4173 (HEALTHOS_PORT wins first).
const PORT = Number(process.env.HEALTHOS_PORT ?? process.env.PORT ?? 4173);
const repoRoot = repoRootOf(import.meta.url);
const runtime = await createBootstrap({ dataDir: process.env.HEALTHOS_DATA_DIR });
console.log(`[healthos] runtime ready: evidence=${await runtime.knowledge.evidenceCount()}, domains=${(await runtime.registry.list()).map((d) => d.manifest.id).join(",")}`);
function send(res, status, body) {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body, null, 2));
}
function readBody(req) {
    return new Promise((resolve, reject) => {
        let data = "";
        req.on("data", (c) => (data += c));
        req.on("end", () => {
            try {
                resolve(data ? JSON.parse(data) : {});
            }
            catch {
                reject(new HealthOSError("VALIDATION_ERROR", "malformed JSON body"));
            }
        });
        req.on("error", reject);
    });
}
const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    const parts = url.pathname.split("/").filter(Boolean);
    try {
        // static UI
        if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
            const html = readFileSync(path.join(repoRoot, "src", "apps", "web", "index.html"), "utf8");
            res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
            res.end(html);
            return;
        }
        if (!parts[0].startsWith("api")) {
            send(res, 404, { error: "NOT_FOUND", message: `no route ${url.pathname}` });
            return;
        }
        // GET /api/health
        if (parts[1] === "health" && req.method === "GET") {
            send(res, 200, { ok: true, domains: (await runtime.registry.list()).map((d) => d.manifest.id) });
            return;
        }
        // GET /api/patients
        if (parts[1] === "patients" && parts.length === 2 && req.method === "GET") {
            send(res, 200, { patients: loadSyntheticPatients().map((p) => ({ id: p.id, label: p.label, purpose: p.purpose })) });
            return;
        }
        // GET /api/patients/:id/facts
        if (parts[1] === "patients" && parts.length === 4 && parts[3] === "facts" && req.method === "GET") {
            const page = await runtime.healthData.queryFacts({ subjectId: parts[2] });
            send(res, 200, { subjectId: parts[2], facts: page.items, total: page.total });
            return;
        }
        // POST /api/patients/:id/analyze
        if (parts[1] === "patients" && parts.length === 4 && parts[3] === "analyze" && req.method === "POST") {
            const body = await readBody(req);
            const outcome = await runtime.analyze.run({ subjectId: parts[2], purpose: body.purpose ?? "recommendation-draft" });
            send(res, 200, {
                traceId: outcome.traceId,
                domains: outcome.domains,
                evidence: outcome.evidence.items.map((i) => ({ id: i.evidence.id, score: i.score, sourceId: i.evidence.sourceId })),
                reasoningProvider: outcome.reasoning.provider.provider,
                safety: outcome.safetyDecisions.map((d) => ({ id: d.id, decision: d.decision, reasons: d.reasons })),
                recommendations: outcome.recommendations.map((r) => ({
                    id: r.id,
                    status: r.status,
                    title: r.title,
                    actions: r.actions,
                    evidenceRefs: r.evidenceRefs,
                    safetyDecisionRef: r.safetyDecisionRef,
                })),
                trace: outcome.trace,
            });
            return;
        }
        // POST /api/recommendations/:id/plan
        if (parts[1] === "recommendations" && parts.length === 4 && parts[3] === "plan" && req.method === "POST") {
            const body = await readBody(req);
            const subjectId = body.subjectId ?? "syn-001";
            const { plan } = await runtime.interventionFlow.createPlanFromRecommendation({ subjectId, recommendationId: parts[2] });
            send(res, 200, { plan });
            return;
        }
        // POST /api/plans/:id/start
        if (parts[1] === "plans" && parts.length === 4 && parts[3] === "start" && req.method === "POST") {
            const body = await readBody(req);
            const started = await runtime.interventionFlow.startPlan({ subjectId: body.subjectId ?? "syn-001", planId: parts[2] });
            send(res, 200, { plan: started.plan, events: started.events });
            return;
        }
        // POST /api/plans/:id/executions
        if (parts[1] === "plans" && parts.length === 4 && parts[3] === "executions" && req.method === "POST") {
            const body = await readBody(req);
            const rec = await runtime.interventionFlow.recordExecution({
                subjectId: body.subjectId ?? "syn-001",
                planId: parts[2],
                actionId: body.actionId,
                status: body.status ?? "done",
            });
            send(res, 200, { execution: rec });
            return;
        }
        // POST /api/plans/:id/outcomes
        if (parts[1] === "plans" && parts.length === 4 && parts[3] === "outcomes" && req.method === "POST") {
            const body = await readBody(req);
            const result = await runtime.interventionFlow.recordOutcomeWithObservations({
                subjectId: body.subjectId ?? "syn-001",
                planId: parts[2],
                observations: body.observations,
                summary: body.summary,
            });
            send(res, 200, { outcome: result.outcome, observationRefs: result.observationRefs, reevaluated: true });
            return;
        }
        // GET /api/traces/:traceId
        if (parts[1] === "traces" && parts.length === 3 && req.method === "GET") {
            const trace = await runtime.traces.get(parts[2]);
            if (!trace) {
                send(res, 404, { error: "NOT_FOUND", message: `trace ${parts[2]} not found` });
                return;
            }
            send(res, 200, { trace });
            return;
        }
        send(res, 404, { error: "NOT_FOUND", message: `no route ${req.method} ${url.pathname}` });
    }
    catch (e) {
        if (e instanceof HealthOSError) {
            send(res, e.code === "NOT_FOUND" ? 404 : 400, { error: e.code, message: e.message, details: e.details });
        }
        else {
            send(res, 500, { error: "INTERNAL_ERROR", message: e.message });
        }
    }
});
server.listen(PORT, () => {
    console.log(`[healthos] minimal UI/API listening on http://127.0.0.1:${PORT}`);
});
//# sourceMappingURL=server.js.map